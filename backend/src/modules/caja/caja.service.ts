import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser, esAdmin } from '../../common/auth/scopes';
import { ACCIONES, BitacoraService } from '../../common/db/bitacora.service';
import { DbService, genId } from '../../common/db/db.service';
import { esErrorPg } from '../../common/filters/problem-details.filter';
import { horaEc, hoyEc } from '../../common/utils/fechas';
import { sinAcentos } from '../../common/utils/transform';
import { RealtimeService } from '../realtime/realtime.service';
import { calcularCierre, esGastoDeHoy, fechaHoraGasto, MET_EFECTIVO, MET_TRANSFERENCIA, rangoGastos } from './caja.reglas';
import { CerrarCajaDto, CrearCategoriaGastoDto, CrearGastoDto } from './dto/caja.dto';

/**
 * Facturas del día $1 en Ecuador (fact_fecha es timestamptz). Como rango sobre la columna (y no
 * convirtiendo cada fila a fecha) para que use el índice ix_facturas_fecha.
 */
const FACT_DEL_DIA = `f.fact_fecha >= ($1::date)::timestamp AT TIME ZONE 'America/Guayaquil'
  AND f.fact_fecha < ($1::date + 1)::timestamp AT TIME ZONE 'America/Guayaquil'`;

const SELECT_GASTO = `
  SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora, g.gast_metodo_pago,
         g.usu_id, g.gast_categoria_id, c.catgast_nombre,
         -- Quién lo registró (nombre del personal; el color sale de /employees/personal por usu_id)
         NULLIF(trim(concat_ws(' ', u.usu_nombre, u.usu_apellido)), '') AS registrado_por_nombre,
         u.usu_usuario AS registrado_por_usuario
  FROM gastos g LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id
  LEFT JOIN usuarios u ON u.usu_id = g.usu_id`;

/**
 * Ventas del día SIN doble conteo (17.2): el total y el número de facturas salen de `facturas`
 * sola; el desglose por método sale de `pagos` (un pago mixto aporta a cada método su parte).
 */
const SQL_VENTAS_DIA = `
  SELECT (SELECT count(*)::int FROM facturas f WHERE ${FACT_DEL_DIA}) AS num_facturas,
         (SELECT COALESCE(sum(f.fact_total), 0) FROM facturas f WHERE ${FACT_DEL_DIA}) AS total,
         COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = $2), 0) AS efectivo_neto,
         COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id = $3), 0) AS transferencia
  FROM pagos pg JOIN facturas f ON f.fact_id = pg.fact_id
  WHERE ${FACT_DEL_DIA}`;

const SQL_GASTOS_DIA = `
  SELECT COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'efectivo'), 0) AS efectivo,
         COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'transferencia'), 0) AS transferencia,
         COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago = 'externo'), 0) AS externo,
         COALESCE(sum(gast_monto), 0) AS total
  FROM gastos WHERE gast_fecha = $1`;

const SELECT_CIERRE = `
  SELECT cc.*, NULLIF(trim(concat_ws(' ', u.usu_nombre, u.usu_apellido)), '') AS cerrado_por_nombre
  FROM cierres_caja cc LEFT JOIN usuarios u ON u.usu_id = cc.cierre_usu_id
  WHERE cc.cierre_fecha = $1`;

@Injectable()
export class CajaService {
  constructor(
    private readonly db: DbService,
    private readonly rt: RealtimeService,
    private readonly bitacora: BitacoraService,
  ) {}

  // ── Gastos ──────────────────────────────────────────────────────────────────

  listarGastos(desde?: string, hasta?: string) {
    const r = rangoGastos(hoyEc(), desde, hasta);
    return this.db.query(
      `${SELECT_GASTO}
       WHERE g.gast_fecha BETWEEN $1 AND $2
       ORDER BY g.gast_fecha DESC, g.gast_hora DESC`,
      [r.desde, r.hasta],
    );
  }

  async registrarGasto(u: AuthUser, dto: CrearGastoDto) {
    // Caja registra solo en el día de hoy (con la hora actual); el administrador puede indicar otra fecha
    const { fecha, hora } = esAdmin(u) ? fechaHoraGasto(hoyEc(), horaEc(), dto.fecha, dto.hora) : fechaHoraGasto(hoyEc(), horaEc());
    let gastId: string;
    try {
      gastId = await this.db.tx(async (tx) => {
        const id = await genId(tx, 'seq_gast', 'gast');
        await tx.exec(
          `INSERT INTO gastos (gast_id, usu_id, gast_descripcion, gast_monto, gast_fecha, gast_hora, gast_categoria_id, gast_metodo_pago)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, u.sub, dto.descripcion, dto.monto, fecha, hora, dto.categoriaId ?? null, dto.metodoPago ?? 'efectivo'],
        );
        return id;
      });
    } catch (e) {
      if (esErrorPg(e) && e.code === '23503' && /categoria/i.test(e.constraint ?? e.message)) {
        throw new BadRequestException('La categoría de gasto no existe.');
      }
      throw e;
    }
    const creado = await this.db.one(`${SELECT_GASTO} WHERE g.gast_id = $1`, [gastId]);
    this.rt.difundir('expenses:changed', { gastId, tipo: 'creado' });
    return creado;
  }

  /** Solo se borran gastos de hoy (17.2). El DELETE lleva la condición para que sea atómico. */
  async eliminarGasto(gastId: string): Promise<void> {
    const hoy = hoyEc();
    const n = await this.db.exec('DELETE FROM gastos WHERE gast_id = $1 AND gast_fecha = $2', [gastId, hoy]);
    if (n === 0) {
      const g = await this.db.one<{ gast_fecha: string }>('SELECT gast_fecha FROM gastos WHERE gast_id = $1', [gastId]);
      if (!g) throw new NotFoundException('Gasto no encontrado.');
      if (!esGastoDeHoy(g.gast_fecha, hoy)) throw new ConflictException('Solo se pueden eliminar gastos de hoy.');
      throw new ConflictException('No se pudo eliminar el gasto. Intenta de nuevo.');
    }
    this.rt.difundir('expenses:changed', { gastId, tipo: 'eliminado' });
  }

  categoriasGasto() {
    return this.db.query('SELECT catgast_id, catgast_nombre FROM categorias_gasto ORDER BY catgast_nombre');
  }

  /** La columna es UNIQUE sensible a mayúsculas: además se evita "Gas" vs "gas" vs "Gás". */
  async crearCategoriaGasto(dto: CrearCategoriaGastoDto) {
    const nombre = dto.nombre.replace(/\s+/g, ' ');
    const existentes = await this.db.query<{ catgast_nombre: string }>('SELECT catgast_nombre FROM categorias_gasto');
    if (existentes.some((c) => sinAcentos(c.catgast_nombre.trim()) === sinAcentos(nombre))) {
      throw new ConflictException('Esa categoría ya existe.');
    }
    try {
      return await this.db.one(
        'INSERT INTO categorias_gasto (catgast_nombre) VALUES ($1) RETURNING catgast_id, catgast_nombre',
        [nombre],
      );
    } catch (e) {
      if (esErrorPg(e) && e.code === '23505') throw new ConflictException('Esa categoría ya existe.');
      throw e;
    }
  }

  // ── Resumen y cierre ────────────────────────────────────────────────────────

  async resumenDia(fecha: string = hoyEc()) {
    const [ventas, gastos] = await Promise.all([
      this.db.one(SQL_VENTAS_DIA, [fecha, MET_EFECTIVO, MET_TRANSFERENCIA]),
      this.db.one(SQL_GASTOS_DIA, [fecha]),
    ]);
    return { fecha, ventas, gastos };
  }

  /** Cierre del día con el nombre de quien lo hizo, o `null` si aún no se cerró. */
  obtenerCierre(fecha: string = hoyEc()) {
    return this.db.one(SELECT_CIERRE, [fecha]);
  }

  /**
   * Cierre de caja (03 §6): esperado = fondo + efectivo neto de ventas − gastos en efectivo.
   * Upsert por fecha (editar cierre = volver a cerrar). Cálculo y escritura en la misma tx.
   */
  async cerrarCaja(u: AuthUser, dto: CerrarCajaDto, ip?: string) {
    if (dto.fecha > hoyEc()) throw new BadRequestException('fecha no puede ser posterior a hoy');
    // El cajero cierra solo la caja de hoy: los cierres de días pasados son historial y solo el administrador los corrige
    if (!esAdmin(u) && dto.fecha !== hoyEc()) throw new ForbiddenException('Solo puedes cerrar la caja de hoy. Para corregir un día anterior, pídeselo al administrador.');

    const fila = await this.db.tx(async (tx) => {
      const v = await tx.one<{ v: string }>(
        `SELECT COALESCE(sum(pg.pago_monto - pg.pago_cambio), 0) AS v
         FROM pagos pg JOIN facturas f ON f.fact_id = pg.fact_id
         WHERE pg.metodo_id = $2 AND ${FACT_DEL_DIA}`,
        [dto.fecha, MET_EFECTIVO],
      );
      const g = await tx.one<{ g: string }>(
        `SELECT COALESCE(sum(gast_monto), 0) AS g FROM gastos WHERE gast_fecha = $1 AND gast_metodo_pago = 'efectivo'`,
        [dto.fecha],
      );
      const c = calcularCierre({
        fondoInicial: dto.fondoInicial,
        efectivoVentas: v?.v,
        gastosCaja: g?.g,
        efectivoContado: dto.efectivoContado,
      });
      await tx.exec(
        `INSERT INTO cierres_caja (cierre_fecha, cierre_fondo_inicial, cierre_efectivo_ventas, cierre_gastos_caja,
           cierre_efectivo_esperado, cierre_efectivo_contado, cierre_diferencia, cierre_notas, cierre_usu_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (cierre_fecha) DO UPDATE SET
           cierre_fondo_inicial = EXCLUDED.cierre_fondo_inicial, cierre_efectivo_ventas = EXCLUDED.cierre_efectivo_ventas,
           cierre_gastos_caja = EXCLUDED.cierre_gastos_caja, cierre_efectivo_esperado = EXCLUDED.cierre_efectivo_esperado,
           cierre_efectivo_contado = EXCLUDED.cierre_efectivo_contado, cierre_diferencia = EXCLUDED.cierre_diferencia,
           cierre_notas = EXCLUDED.cierre_notas, cierre_usu_id = EXCLUDED.cierre_usu_id`,
        [dto.fecha, dto.fondoInicial, c.efectivoVentas, c.gastosCaja, c.esperado, dto.efectivoContado, c.diferencia, dto.notas ?? null, u.sub],
      );
      return tx.one<Record<string, unknown>>(SELECT_CIERRE, [dto.fecha]);
    });

    await this.bitacora.registrar(
      u.sub,
      ACCIONES.CIERRE_CAJA,
      'cierres_caja',
      (fila?.cierre_id as string | undefined) ?? null,
      {
        fecha: dto.fecha,
        fondoInicial: dto.fondoInicial,
        efectivoContado: dto.efectivoContado,
        esperado: fila?.cierre_efectivo_esperado,
        diferencia: fila?.cierre_diferencia,
      },
      ip,
    );
    return fila;
  }
}

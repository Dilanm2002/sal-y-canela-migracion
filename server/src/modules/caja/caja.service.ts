import type { FastifyInstance } from 'fastify';
import { exec, many, one } from '../../db/pool.js';
import { difundir } from '../../realtime/hub.js';
import type { AuthUser } from '../auth/scopes.js';

interface Gasto {
  descripcion: string;
  monto: number;
  fecha?: string;
  hora?: string;
  categoriaId?: string;
  metodoPago?: 'efectivo' | 'transferencia' | 'externo';
}

export class CajaService {
  constructor(private readonly app: FastifyInstance) {}

  /** Espejo de registrar_gasto. */
  async registrarGasto(user: AuthUser, g: Gasto) {
    if (!g.descripcion?.trim() || !(g.monto > 0)) {
      throw this.app.httpErrors.badRequest('Descripción y monto son obligatorios.');
    }
    const row = await one<{ gen_prefijo: string }>(`SELECT gen_prefijo('seq_gast','gast')`, []);
    const gastId = row!.gen_prefijo;
    await exec(
      `INSERT INTO gastos (gast_id, usu_id, gast_descripcion, gast_monto, gast_fecha, gast_hora, gast_categoria_id, gast_metodo_pago)
       VALUES ($1,$2,$3,$4, COALESCE($5, CURRENT_DATE), COALESCE($6, LOCALTIME), $7, COALESCE($8,'efectivo'))`,
      [gastId, user.sub, g.descripcion, g.monto, g.fecha ?? null, g.hora ?? null, g.categoriaId ?? null, g.metodoPago ?? null],
    );
    const creado = await this.unGasto(gastId);
    difundir('expenses:changed', { gastId, tipo: 'creado' });
    return creado;
  }

  async eliminarGasto(gastId: string) {
    await exec('DELETE FROM gastos WHERE gast_id = $1', [gastId]);
    difundir('expenses:changed', { gastId, tipo: 'eliminado' });
  }

  categoriasGasto() {
    return many('SELECT catgast_id, catgast_nombre FROM categorias_gasto ORDER BY catgast_nombre');
  }

  async listarGastos(desde?: string, hasta?: string) {
    return many(
      `SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora, g.gast_metodo_pago,
              g.usu_id, c.catgast_nombre
       FROM gastos g LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id
       WHERE g.gast_fecha BETWEEN COALESCE($1, CURRENT_DATE - 30) AND COALESCE($2, CURRENT_DATE)
       ORDER BY g.gast_fecha DESC, g.gast_hora DESC`,
      [desde ?? null, hasta ?? null],
    );
  }

  private async unGasto(gastId: string) {
    return one(
      `SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora, g.gast_metodo_pago, c.catgast_nombre
       FROM gastos g LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id WHERE g.gast_id = $1`,
      [gastId],
    );
  }

  /** Resumen del día: ventas (efectivo neto por método) + gastos, misma base que las vistas v_ventas_diarias/v_gastos_diarios. */
  async resumenDia(fecha: string) {
    const ventas = await one(
      `SELECT count(DISTINCT f.fact_id)::int AS num_facturas, COALESCE(sum(f.fact_total),0) AS total,
              COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id='met001'),0) AS efectivo_neto,
              COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id='met004'),0) AS transferencia
       FROM facturas f LEFT JOIN pagos pg ON pg.fact_id = f.fact_id
       WHERE (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date = $1`,
      [fecha],
    );
    const gastos = await one(
      `SELECT COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='efectivo'),0) AS efectivo,
              COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='transferencia'),0) AS transferencia,
              COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='externo'),0) AS externo,
              COALESCE(sum(gast_monto),0) AS total
       FROM gastos WHERE gast_fecha = $1`,
      [fecha],
    );
    return { fecha, ventas, gastos };
  }

  /**
   * Cierre de caja — espejo exacto de cerrar_caja: esperado = fondo inicial +
   * efectivo neto de ventas del día − gastos en efectivo del día. Upsert por
   * fecha (ON CONFLICT), igual que el original.
   */
  async cerrarCaja(user: AuthUser, fecha: string, fondoInicial: number, efectivoContado: number, notas?: string) {
    const ventas = await one<{ v: string }>(
      `SELECT COALESCE(sum(pg.pago_monto - pg.pago_cambio),0) AS v
       FROM pagos pg JOIN facturas f ON f.fact_id = pg.fact_id
       WHERE pg.metodo_id = 'met001' AND (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date = $1`,
      [fecha],
    );
    const gastos = await one<{ g: string }>(
      `SELECT COALESCE(sum(gast_monto),0) AS g FROM gastos WHERE gast_fecha = $1 AND gast_metodo_pago = 'efectivo'`,
      [fecha],
    );
    const v = Number(ventas!.v);
    const g = Number(gastos!.g);
    const esperado = fondoInicial + v - g;
    const diferencia = efectivoContado - esperado;

    await exec(
      `INSERT INTO cierres_caja (cierre_id, cierre_fecha, cierre_fondo_inicial, cierre_efectivo_ventas,
         cierre_gastos_caja, cierre_efectivo_esperado, cierre_efectivo_contado, cierre_diferencia, cierre_notas, cierre_usu_id)
       VALUES (gen_random_uuid(), $1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (cierre_fecha) DO UPDATE SET
         cierre_fondo_inicial=EXCLUDED.cierre_fondo_inicial, cierre_efectivo_ventas=EXCLUDED.cierre_efectivo_ventas,
         cierre_gastos_caja=EXCLUDED.cierre_gastos_caja, cierre_efectivo_esperado=EXCLUDED.cierre_efectivo_esperado,
         cierre_efectivo_contado=EXCLUDED.cierre_efectivo_contado, cierre_diferencia=EXCLUDED.cierre_diferencia,
         cierre_notas=EXCLUDED.cierre_notas, cierre_usu_id=EXCLUDED.cierre_usu_id`,
      [fecha, fondoInicial, v, g, esperado, efectivoContado, diferencia, notas ?? null, user.sub],
    );
    return one(`SELECT * FROM cierres_caja WHERE cierre_fecha = $1`, [fecha]);
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService, HOY_EC, Params, Sql, genId, num } from '../../common/db/db.service';
import { horaEc, hoyEc } from '../../common/utils/fechas';
import { MultasMenuService } from '../catalogo/multas-menu.service';
import { RealtimeService } from '../realtime/realtime.service';
import { DescuentoDto, MovimientoDto, PagoNominaDto } from './dto/rrhh.dto';
import {
  MOTIVO_PAGO_PARCIAL, MSG_EMPLEADO_NO_EXISTE, MSG_RANGO_FECHAS, accionAsistencia, calcularPago, calcularPreview,
  errorPagoNomina, generaSaldoPendiente, rangoValido, repartir, round2,
} from './reglas/reglas-empleado';

export interface MarcaAsistencia {
  entrada: Date | string | null;
  salida: Date | string | null;
}

const RET_MARCA = 'RETURNING asis_entrada AS entrada, asis_salida AS salida';

/**
 * Asistencia, adelantos, saldos pendientes, descuentos y nómina (03 §8.6–§8.8 y §17.9).
 * La fecha de hoy SIEMPRE es la de Ecuador (`HOY_EC`, D10): las columnas `*_fecha` tienen
 * DEFAULT CURRENT_DATE, que en Neon (UTC) marcaría el día siguiente después de las 19:00.
 */
/** Categoría del gasto que genera cada pago de nómina (existe en el modelo; se crea si falta). */
export const CATEGORIA_PAGO_EMPLEADOS = 'Pago empleados';
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** «Pago empleado Moises Peña (13/10 al 17/10)» — un solo día: «(17/10)». */
export const descripcionGastoPago = (nombre: string, desde: string, hasta: string) =>
  `Pago empleado ${nombre || 'sin nombre'} (${desde === hasta ? ddmm(desde) : `${ddmm(desde)} al ${ddmm(hasta)}`})`;

@Injectable()
export class RrhhService {
  constructor(
    private readonly db: DbService,
    private readonly rt: RealtimeService,
    private readonly multasMenu: MultasMenuService,
  ) {}

  private validarRango(desde: string, hasta: string) {
    if (!rangoValido(desde, hasta)) throw new BadRequestException(MSG_RANGO_FECHAS);
  }

  /**
   * GET /attendance/mine: lo que el propio empleado puede ver de su trabajo en un período: días con
   * entrada y salida, multas y descuentos con su motivo, y montos a favor (los pendientes de cualquier
   * fecha y los del período). Nunca su pago por día ni cuánto gana: eso es solo del administrador.
   */
  async miResumen(usuId: string, desde: string, hasta: string) {
    this.validarRango(desde, hasta);
    await this.multasMenu.alDia();
    const [asistencias, descuentos, aFavor, semana, ultimoPago] = await Promise.all([
      this.db.query(
        `SELECT asis_fecha AS fecha, asis_entrada AS entrada, asis_salida AS salida, asis_pagado AS pagado FROM asistencias
          WHERE usu_id = $1 AND asis_fecha BETWEEN $2 AND $3 AND asis_entrada IS NOT NULL ORDER BY asis_fecha DESC`,
        [usuId, desde, hasta],
      ),
      this.db.query(
        `SELECT desc_id AS id, desc_fecha AS fecha, desc_motivo AS motivo, desc_monto AS monto, desc_aplicado AS descontado
           FROM descuentos_empleado WHERE usu_id = $1 AND desc_fecha BETWEEN $2 AND $3 ORDER BY desc_fecha DESC, created_at DESC`,
        [usuId, desde, hasta],
      ),
      this.db.query(
        `SELECT sp_id AS id, sp_fecha AS fecha, sp_motivo AS motivo, sp_monto AS monto, (sp_monto - sp_pagado) AS pendiente
           FROM saldos_pendientes_empleado
          WHERE usu_id = $1 AND (sp_monto > sp_pagado OR sp_fecha BETWEEN $2 AND $3) ORDER BY sp_fecha DESC, created_at DESC`,
        [usuId, desde, hasta],
      ),
      // Semana en curso: los días trabajados que todavía no se pagan (al pagar la nómina vuelve a cero)
      this.db.one<{ dias: number; desde: string | null }>(
        `SELECT count(*)::int AS dias, to_char(min(asis_fecha), 'YYYY-MM-DD') AS desde FROM asistencias
          WHERE usu_id = $1 AND asis_entrada IS NOT NULL AND NOT asis_pagado`,
        [usuId],
      ),
      // Último pago: solo los días que cubrió (el primero y el último trabajados) y cuándo, nunca el monto
      this.db.one<{ desde: string; hasta: string; fecha: string }>(
        `SELECT to_char(coalesce(x.d, p.pago_desde), 'YYYY-MM-DD') AS desde, to_char(coalesce(x.h, p.pago_hasta), 'YYYY-MM-DD') AS hasta, p.created_at AS fecha
           FROM (SELECT * FROM pagos_empleado WHERE usu_id = $1 ORDER BY created_at DESC LIMIT 1) p
           LEFT JOIN LATERAL (SELECT min(a.asis_fecha) AS d, max(a.asis_fecha) AS h FROM asistencias a
                               WHERE a.usu_id = p.usu_id AND a.asis_pagado AND a.asis_fecha BETWEEN p.pago_desde AND p.pago_hasta) x ON true`,
        [usuId],
      ),
    ]);
    return { desde, hasta, asistencias, descuentos, aFavor, semana: semana ?? { dias: 0, desde: null }, ultimoPago: ultimoPago ?? null };
  }

  /** 404 si el usuario no tiene ficha de empleado. */
  private async exigirEmpleado(usuId: string, sql: Sql = this.db) {
    const e = await sql.one('SELECT 1 FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id WHERE u.usu_id = $1', [usuId]);
    if (!e) throw new NotFoundException(MSG_EMPLEADO_NO_EXISTE);
  }

  // ── Asistencia ────────────────────────────────────────────────────────

  /** GET /attendance/today → `{ entrada, salida }` o null. */
  hoy(usuId: string) {
    return this.db.one<MarcaAsistencia>(
      `SELECT asis_entrada AS entrada, asis_salida AS salida FROM asistencias WHERE usu_id = $1 AND asis_fecha = ${HOY_EC}
        ORDER BY created_at LIMIT 1`,
      [usuId],
    );
  }

  /**
   * POST /attendance: entrada → salida → completa (idempotente). En tx con un candado por usuario
   * (`pg_advisory_xact_lock`): la tabla no tiene UNIQUE (usu_id, asis_fecha) y dos clics
   * simultáneos podrían crear dos filas del mismo día.
   */
  async marcar(usuId: string): Promise<MarcaAsistencia & { tipo: 'entrada' | 'salida' | 'completa' }> {
    const r = await this.marcarEnTx(usuId);
    // Su «Mi trabajo» abierto en otro dispositivo se actualiza al instante
    if (r.tipo !== 'completa') this.rt.aUsuario(usuId, 'attendance:mine', { tipo: r.tipo });
    return r;
  }

  private marcarEnTx(usuId: string): Promise<MarcaAsistencia & { tipo: 'entrada' | 'salida' | 'completa' }> {
    return this.db.tx(async (tx) => {
      await tx.exec(`SELECT pg_advisory_xact_lock(hashtext('asistencia:' || $1))`, [usuId]);
      const fila = await tx.one<{ asis_id: string; asis_entrada: Date | null; asis_salida: Date | null }>(
        `SELECT asis_id, asis_entrada, asis_salida FROM asistencias
          WHERE usu_id = $1 AND asis_fecha = ${HOY_EC} ORDER BY created_at LIMIT 1 FOR UPDATE`,
        [usuId],
      );
      switch (accionAsistencia(fila)) {
        case 'insertar': {
          const r = await tx.one<MarcaAsistencia>(
            `INSERT INTO asistencias (usu_id, asis_fecha, asis_entrada) VALUES ($1, ${HOY_EC}, now()) ${RET_MARCA}`,
            [usuId],
          );
          return { tipo: 'entrada' as const, ...r! };
        }
        case 'entrada': {
          const r = await tx.one<MarcaAsistencia>(`UPDATE asistencias SET asis_entrada = now() WHERE asis_id = $1 ${RET_MARCA}`, [fila!.asis_id]);
          return { tipo: 'entrada' as const, ...r! };
        }
        case 'salida': {
          const r = await tx.one<MarcaAsistencia>(`UPDATE asistencias SET asis_salida = now() WHERE asis_id = $1 ${RET_MARCA}`, [fila!.asis_id]);
          return { tipo: 'salida' as const, ...r! };
        }
        default:
          return { tipo: 'completa' as const, entrada: fila!.asis_entrada, salida: fila!.asis_salida };
      }
    });
  }

  /** GET /attendance?desde&hasta */
  asistencias(desde: string, hasta: string) {
    this.validarRango(desde, hasta);
    return this.db.query(
      `SELECT asis_id, usu_id, asis_fecha, asis_entrada, asis_salida, asis_pagado
         FROM asistencias WHERE asis_fecha BETWEEN $1 AND $2 ORDER BY asis_fecha, asis_entrada`,
      [desde, hasta],
    );
  }

  // ── Adelantos / saldos pendientes / descuentos ────────────────────────

  adelantos() {
    return this.db.query('SELECT adel_id, usu_id, adel_fecha, adel_monto, adel_aplicado, adel_motivo FROM adelantos_empleado ORDER BY adel_fecha DESC, created_at DESC');
  }

  async registrarAdelanto(usuId: string, dto: MovimientoDto, registradoPor: string) {
    await this.exigirEmpleado(usuId);
    return this.db.one(
      `INSERT INTO adelantos_empleado (usu_id, adel_monto, adel_motivo, adel_registrado_por, adel_fecha)
       VALUES ($1, $2, $3, $4, ${HOY_EC}) RETURNING *`,
      [usuId, dto.monto, dto.motivo ?? null, registradoPor],
    );
  }

  saldosPendientes() {
    return this.db.query('SELECT sp_id, usu_id, sp_fecha, sp_monto, sp_pagado, sp_motivo FROM saldos_pendientes_empleado ORDER BY sp_fecha DESC, created_at DESC');
  }

  async registrarSaldoPendiente(usuId: string, dto: MovimientoDto, registradoPor: string) {
    await this.exigirEmpleado(usuId);
    return this.db.one(
      `INSERT INTO saldos_pendientes_empleado (usu_id, sp_monto, sp_motivo, sp_registrado_por, sp_fecha)
       VALUES ($1, $2, $3, $4, ${HOY_EC}) RETURNING *`,
      [usuId, dto.monto, dto.motivo ?? null, registradoPor],
    );
  }

  /** GET /employees/discounts?desde&hasta[&usuId] (y el alias /employees/:id/discounts). */
  async descuentos(desde: string, hasta: string, usuId?: string) {
    this.validarRango(desde, hasta);
    await this.multasMenu.alDia();
    const p = new Params();
    const where = [`desc_fecha BETWEEN ${p.add(desde)} AND ${p.add(hasta)}`];
    if (usuId) where.push(`usu_id = ${p.add(usuId)}`);
    return this.db.query(
      `SELECT desc_id, usu_id, desc_fecha, desc_monto, desc_motivo, desc_aplicado
         FROM descuentos_empleado WHERE ${where.join(' AND ')} ORDER BY desc_fecha DESC, created_at DESC`,
      p.values,
    );
  }

  /** POST /employees/:usuId/discounts (estático `registrar_descuento_empleado`). */
  async registrarDescuento(usuId: string, dto: DescuentoDto, registradoPor: string) {
    await this.exigirEmpleado(usuId);
    return this.db.one(
      `INSERT INTO descuentos_empleado (usu_id, desc_monto, desc_motivo, desc_registrado_por, desc_fecha)
       VALUES ($1, $2, $3, $4, ${HOY_EC}) RETURNING *`,
      [usuId, dto.monto, dto.motivo, registradoPor],
    );
  }

  /**
   * DELETE /employees/discounts/:id: quita un descuento aún no aplicado (p. ej. una multa automática
   * equivocada). Uno ya pagado en nómina no se puede quitar: ese dinero ya se descontó.
   */
  async eliminarDescuento(id: string): Promise<void> {
    const r = await this.db.one<{ desc_aplicado: boolean }>('SELECT desc_aplicado FROM descuentos_empleado WHERE desc_id = $1', [id]);
    if (!r) throw new NotFoundException('Descuento no encontrado.');
    if (r.desc_aplicado) throw new ConflictException('Ese descuento ya se aplicó en una nómina pagada.');
    await this.db.exec('DELETE FROM descuentos_empleado WHERE desc_id = $1 AND NOT desc_aplicado', [id]);
  }

  // ── Nómina (03 §17.9) ─────────────────────────────────────────────────

  /** GET /employees/:usuId/payroll-preview?desde&hasta */
  async previewNomina(usuId: string, desde: string, hasta: string) {
    this.validarRango(desde, hasta);
    await this.multasMenu.alDia();
    const r = await this.db.one<{ dias: number; pago_dia: string | null; descuentos: string; adelanto_pendiente: string; saldo_anterior: string }>(
      `SELECT (SELECT count(*)::int FROM asistencias a
                WHERE a.usu_id = e.usu_id AND a.asis_fecha BETWEEN $2 AND $3
                  AND a.asis_entrada IS NOT NULL AND NOT a.asis_pagado) AS dias,
              e.emp_pago_dia AS pago_dia,
              (SELECT COALESCE(sum(d.desc_monto), 0) FROM descuentos_empleado d
                WHERE d.usu_id = e.usu_id AND NOT d.desc_aplicado AND d.desc_fecha BETWEEN $2 AND $3) AS descuentos,
              (SELECT COALESCE(sum(ad.adel_monto - ad.adel_aplicado), 0) FROM adelantos_empleado ad
                WHERE ad.usu_id = e.usu_id AND ad.adel_monto > ad.adel_aplicado) AS adelanto_pendiente,
              (SELECT COALESCE(sum(sp.sp_monto - sp.sp_pagado), 0) FROM saldos_pendientes_empleado sp
                WHERE sp.usu_id = e.usu_id AND sp.sp_monto > sp.sp_pagado) AS saldo_anterior
         FROM empleados e WHERE e.usu_id = $1`,
      [usuId, desde, hasta],
    );
    if (!r) throw new NotFoundException(MSG_EMPLEADO_NO_EXISTE);
    return {
      usuId,
      desde,
      hasta,
      ...calcularPreview({
        dias: r.dias,
        pagoDia: num(r.pago_dia),
        descuentos: num(r.descuentos),
        adelantoPendiente: num(r.adelanto_pendiente),
        saldoAnterior: num(r.saldo_anterior),
      }),
    };
  }

  /**
   * POST /employees/:usuId/payroll — todo en una tx, en el orden de 03 §17.9:
   * asistencias pagadas → descuentos aplicados → adelantos → saldos pendientes (fila por fila,
   * sin `pagar_saldo_pendiente_empleado`, que no filtra por sp_id) → pago → saldo por pago parcial.
   * Con el empleado bloqueado se RECALCULA lo mismo que el preview y se rechaza (409) si el
   * cliente manda días/subtotal/descuentos distintos (período ya pagado o datos nuevos) o un
   * adelanto/saldo mayor a lo pendiente. Solo se marcan las filas que se contaron.
   */
  async pagarNomina(usuId: string, dto: PagoNominaDto, registradoPor: string) {
    this.validarRango(dto.desde, dto.hasta);
    const r = await this.db.tx(async (tx) => {
      // Candado del empleado: dos pagos simultáneos no reparten los mismos adelantos/saldos
      const emp = await tx.one<{ pago_dia: string | null; nombre: string }>(
        `SELECT e.emp_pago_dia AS pago_dia, trim(concat_ws(' ', u.usu_nombre, u.usu_apellido)) AS nombre
           FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id WHERE u.usu_id = $1 FOR UPDATE OF e`,
        [usuId],
      );
      if (!emp) throw new NotFoundException(MSG_EMPLEADO_NO_EXISTE);

      const asis = await tx.query<{ id: string }>(
        `SELECT asis_id AS id FROM asistencias
          WHERE usu_id = $1 AND asis_fecha BETWEEN $2 AND $3 AND asis_entrada IS NOT NULL AND NOT asis_pagado FOR UPDATE`,
        [usuId, dto.desde, dto.hasta],
      );
      const descs = await tx.query<{ id: string; monto: string }>(
        `SELECT desc_id AS id, desc_monto AS monto FROM descuentos_empleado
          WHERE usu_id = $1 AND desc_fecha BETWEEN $2 AND $3 AND NOT desc_aplicado FOR UPDATE`,
        [usuId, dto.desde, dto.hasta],
      );
      const adelantos = await tx.query<{ id: string; falta: string }>(
        `SELECT adel_id AS id, adel_monto - adel_aplicado AS falta FROM adelantos_empleado
          WHERE usu_id = $1 AND adel_monto > adel_aplicado ORDER BY adel_fecha, created_at FOR UPDATE`,
        [usuId],
      );
      const saldos = await tx.query<{ id: string; falta: string }>(
        `SELECT sp_id AS id, sp_monto - sp_pagado AS falta FROM saldos_pendientes_empleado
          WHERE usu_id = $1 AND sp_monto > sp_pagado ORDER BY sp_fecha, created_at FOR UPDATE`,
        [usuId],
      );
      const suma = (filas: { falta?: string; monto?: string }[]) => round2(filas.reduce((t, f) => t + num(f.falta ?? f.monto), 0));
      const error = errorPagoNomina(dto, {
        dias: asis.length,
        pagoDia: num(emp.pago_dia),
        descuentos: suma(descs),
        adelantoPendiente: suma(adelantos),
        saldoPendiente: suma(saldos),
      });
      if (error) throw new ConflictException(error);

      const { total, diferencia } = calcularPago(dto);

      if (asis.length) {
        await tx.exec('UPDATE asistencias SET asis_pagado = true WHERE asis_id = ANY($1::uuid[]) AND NOT asis_pagado', [asis.map((a) => a.id)]);
      }
      if (descs.length) {
        await tx.exec('UPDATE descuentos_empleado SET desc_aplicado = true WHERE desc_id = ANY($1::uuid[]) AND NOT desc_aplicado', [descs.map((d) => d.id)]);
      }
      let adelantoAplicado = 0;
      for (const a of repartir(dto.adelanto, adelantos)) {
        await tx.exec('UPDATE adelantos_empleado SET adel_aplicado = adel_aplicado + $1 WHERE adel_id = $2', [a.aplicar, a.id]);
        adelantoAplicado += a.aplicar;
      }
      for (const s of repartir(dto.saldoAnterior, saldos)) {
        await tx.exec('UPDATE saldos_pendientes_empleado SET sp_pagado = sp_pagado + $1 WHERE sp_id = $2', [s.aplicar, s.id]);
      }

      const pago = await tx.one(
        `INSERT INTO pagos_empleado (usu_id, pago_desde, pago_hasta, pago_dias, pago_subtotal, pago_descuentos,
           pago_adelanto, pago_saldo_anterior, pago_total_calculado, pago_monto_entregado, pago_diferencia, pago_registrado_por)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
        [usuId, dto.desde, dto.hasta, dto.dias, dto.subtotal, dto.descuentos, round2(adelantoAplicado), dto.saldoAnterior, total, dto.montoEntregado, diferencia, registradoPor],
      );

      if (generaSaldoPendiente(diferencia)) {
        await tx.exec(
          `INSERT INTO saldos_pendientes_empleado (usu_id, sp_monto, sp_motivo, sp_registrado_por, sp_fecha)
           VALUES ($1, $2, $3, $4, ${HOY_EC})`,
          [usuId, diferencia, MOTIVO_PAGO_PARCIAL, registradoPor],
        );
      }

      // El pago entregado sale del negocio: se registra como gasto «Pago empleados» con el método
      // elegido (efectivo descuenta de la caja del día; transferencia no). Misma tx: o ambos o ninguno.
      let gastId: string | null = null;
      if (num(dto.montoEntregado) > 0) {
        await tx.exec(`INSERT INTO categorias_gasto (catgast_nombre) VALUES ($1) ON CONFLICT DO NOTHING`, [CATEGORIA_PAGO_EMPLEADOS]);
        const cat = await tx.one<{ id: string }>(
          'SELECT catgast_id AS id FROM categorias_gasto WHERE lower(catgast_nombre) = lower($1) LIMIT 1',
          [CATEGORIA_PAGO_EMPLEADOS],
        );
        gastId = await genId(tx, 'seq_gast', 'gast');
        await tx.exec(
          `INSERT INTO gastos (gast_id, usu_id, gast_descripcion, gast_monto, gast_fecha, gast_hora, gast_categoria_id, gast_metodo_pago)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [gastId, registradoPor, descripcionGastoPago(emp.nombre, dto.desde, dto.hasta), dto.montoEntregado, hoyEc(), horaEc(), cat?.id ?? null, dto.metodoPago ?? 'efectivo'],
        );
      }
      return { pago: pago!, gastId };
    });
    if (r.gastId) this.rt.difundir('expenses:changed', { gastId: r.gastId, tipo: 'creado' });
    await this.avisarSemanaPagada(usuId, dto.desde, dto.hasta);
    return r.pago;
  }

  /** Notificación en la campanita del empleado: su semana quedó pagada (sin montos). Si falla, el pago sigue. */
  private async avisarSemanaPagada(usuId: string, desde: string, hasta: string) {
    const dm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`;
    try {
      await this.db.exec(
        `INSERT INTO notificaciones (usu_id, notif_titulo, notif_mensaje, notif_tipo) VALUES ($1, $2, $3, 'info')`,
        [usuId, 'Semana pagada', `Se registró el pago de tu semana del ${dm(desde)} al ${dm(hasta)}/${hasta.slice(0, 4)}. Tus próximos días cuentan para la nueva semana; míralo en tu perfil (Mi trabajo).`],
      );
      this.rt.aUsuario(usuId, 'notifications:new', { tipo: 'pago' });
    } catch {
      /* sin tabla de avisos: el pago ya quedó registrado */
    }
  }

  /** GET /employees/payroll?desde&hasta: historial de pagos. */
  historialNomina(desde: string, hasta: string) {
    this.validarRango(desde, hasta);
    return this.db.query(
      `SELECT pe.*, u.usu_nombre, u.usu_apellido
         FROM pagos_empleado pe JOIN usuarios u ON u.usu_id = pe.usu_id
        WHERE pe.pago_hasta BETWEEN $1 AND $2
        ORDER BY pe.pago_hasta DESC, pe.created_at DESC`,
      [desde, hasta],
    );
  }
}

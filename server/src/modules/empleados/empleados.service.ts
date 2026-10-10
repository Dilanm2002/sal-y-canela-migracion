import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { exec, many, one, tx } from '../../db/pool.js';
import { sesionRevocada } from '../../realtime/hub.js';
import { revocarSesionesDeUsuario } from '../auth/session.service.js';

const BCRYPT_ROUNDS = 10;

export class EmpleadosService {
  constructor(private readonly app: FastifyInstance) {}

  /** Espejo de listar_empleados — administradores excluidos (mismo criterio que hoy). */
  listar() {
    return many(
      `SELECT e.emp_id, e.usu_id, e.emp_cargo, e.emp_fecha_ingreso, e.emp_activo, e.emp_observaciones, e.emp_pago_dia,
              u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_usuario, u.usu_telefono, u.usu_activo,
              COALESCE((SELECT array_agg(r.rol_nombre) FROM usuario_rol ur JOIN roles r ON r.rol_id=ur.rol_id WHERE ur.usu_id=u.usu_id), ARRAY[]::text[]) AS roles
       FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id
       WHERE NOT EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id=ur.rol_id WHERE ur.usu_id=u.usu_id AND r.rol_nombre='administrador')
       ORDER BY u.usu_nombre, u.usu_apellido`,
    );
  }

  async crear(dto: {
    usuario: string; password: string; nombre: string; apellido?: string; email?: string; telefono?: string;
    roles: string[]; cargo?: string; fechaIngreso?: string; observaciones?: string; pagoDia?: number;
  }) {
    if (dto.password.length < 4) throw this.app.httpErrors.badRequest('La contraseña debe tener al menos 4 caracteres.');
    if (await one('SELECT 1 FROM usuarios WHERE usu_usuario=$1', [dto.usuario])) throw this.app.httpErrors.conflict('El nombre de usuario ya existe.');
    if (dto.email && (await one('SELECT 1 FROM usuarios WHERE lower(usu_email)=lower($1)', [dto.email]))) throw this.app.httpErrors.conflict('El correo ya está registrado.');

    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    return tx(async (c) => {
      const { rows } = await c.query<{ usu_id: string }>(
        `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING usu_id`,
        [dto.usuario, dto.nombre, dto.apellido ?? '', dto.email ?? null, dto.telefono ?? null, hash],
      );
      const usuId = rows[0].usu_id;
      for (const rol of dto.roles.length ? dto.roles : ['cajero']) {
        await c.query(
          `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text||$1),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2 ON CONFLICT DO NOTHING`,
          [usuId, rol],
        );
      }
      const empRow = await c.query<{ gen_prefijo: string }>(`SELECT gen_prefijo('seq_emp','emp')`);
      const empId = empRow.rows[0].gen_prefijo;
      await c.query(
        `INSERT INTO empleados (emp_id, usu_id, emp_cargo, emp_fecha_ingreso, emp_observaciones, emp_pago_dia)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [empId, usuId, dto.cargo ?? '', dto.fechaIngreso ?? null, dto.observaciones ?? '', dto.pagoDia ?? null],
      );
      return { empId, usuId };
    });
  }

  async actualizar(empId: string, dto: Partial<{ cargo: string; observaciones: string; pagoDia: number; nombre: string; apellido: string; roles: string[]; activo: boolean }>) {
    const row = await one<{ usu_id: string }>('SELECT usu_id FROM empleados WHERE emp_id = $1', [empId]);
    if (!row) throw this.app.httpErrors.notFound('Empleado no encontrado.');
    const usuId = row.usu_id;

    const empSets: string[] = []; const empVals: any[] = [];
    const push = (arr: string[], vals: any[], col: string, v: any) => { vals.push(v); arr.push(`${col} = $${vals.length}`); };
    if (dto.cargo !== undefined) push(empSets, empVals, 'emp_cargo', dto.cargo);
    if (dto.observaciones !== undefined) push(empSets, empVals, 'emp_observaciones', dto.observaciones);
    if (dto.pagoDia !== undefined) push(empSets, empVals, 'emp_pago_dia', dto.pagoDia);
    if (empSets.length) { empVals.push(empId); await exec(`UPDATE empleados SET ${empSets.join(', ')} WHERE emp_id = $${empVals.length}`, empVals); }

    const usuSets: string[] = []; const usuVals: any[] = [];
    if (dto.nombre !== undefined) push(usuSets, usuVals, 'usu_nombre', dto.nombre);
    if (dto.apellido !== undefined) push(usuSets, usuVals, 'usu_apellido', dto.apellido);
    if (dto.activo !== undefined) push(usuSets, usuVals, 'usu_activo', dto.activo);
    if (usuSets.length) { usuVals.push(usuId); await exec(`UPDATE usuarios SET ${usuSets.join(', ')} WHERE usu_id = $${usuVals.length}`, usuVals); }

    if (dto.roles) {
      await exec('DELETE FROM usuario_rol WHERE usu_id = $1', [usuId]);
      for (const rol of dto.roles) {
        await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text||$1),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [usuId, rol]);
      }
    }
    if (dto.activo === false) {
      await revocarSesionesDeUsuario(usuId); // cierre forzado
      sesionRevocada(usuId); // avisa en vivo por WS — sustituye el polling de 5s actual
    }
    return this.listar().then((r) => r.find((e: any) => e.emp_id === empId));
  }

  async eliminar(empId: string) {
    const row = await one<{ usu_id: string }>('SELECT usu_id FROM empleados WHERE emp_id = $1', [empId]);
    if (!row) return;
    await exec('DELETE FROM empleados WHERE emp_id = $1', [empId]);
    const referenciado = await one(
      'SELECT 1 FROM pedidos WHERE usu_id=$1 UNION ALL SELECT 1 FROM gastos WHERE usu_id=$1 UNION ALL SELECT 1 FROM pagos_empleado WHERE usu_id=$1 LIMIT 1',
      [row.usu_id],
    );
    if (referenciado) {
      await exec('UPDATE usuarios SET usu_activo = false WHERE usu_id = $1', [row.usu_id]);
      await revocarSesionesDeUsuario(row.usu_id);
    } else {
      await exec('DELETE FROM usuarios WHERE usu_id = $1', [row.usu_id]);
    }
  }

  /** Clientes registrados (rol 'usuario', sin cuenta de staff) con su historial de pedidos. */
  listarClientes() {
    return many(
      `SELECT u.usu_id, u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_telefono, u.usu_activo, u.usu_created_at,
              COUNT(p.ped_id) AS pedidos_total, COALESCE(SUM(p.ped_total) FILTER (WHERE p.ped_estado = 'cobrado'), 0) AS gastado_total
       FROM usuarios u
       JOIN usuario_rol ur ON ur.usu_id = u.usu_id
       JOIN roles r ON r.rol_id = ur.rol_id AND r.rol_nombre = 'usuario'
       LEFT JOIN pedidos p ON p.usu_id = u.usu_id
       WHERE NOT EXISTS (
         SELECT 1 FROM usuario_rol ur2 JOIN roles r2 ON r2.rol_id = ur2.rol_id
         WHERE ur2.usu_id = u.usu_id AND r2.rol_nombre <> 'usuario'
       )
       GROUP BY u.usu_id, u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_telefono, u.usu_activo, u.usu_created_at
       ORDER BY u.usu_created_at DESC`,
    );
  }

  // ── Asistencia ──────────────────────────────────────────────────────────
  async estadoAsistenciaHoy(usuId: string) {
    return one('SELECT asis_entrada AS entrada, asis_salida AS salida FROM asistencias WHERE usu_id=$1 AND asis_fecha=CURRENT_DATE', [usuId]);
  }

  /** Marca entrada o salida (la que falte) — espejo de marcar_asistencia. */
  async marcarAsistencia(usuId: string) {
    const existente = await one<{ asis_id: string; asis_entrada: string | null; asis_salida: string | null }>(
      'SELECT asis_id, asis_entrada, asis_salida FROM asistencias WHERE usu_id=$1 AND asis_fecha=CURRENT_DATE FOR UPDATE',
      [usuId],
    );
    if (!existente) {
      return one('INSERT INTO asistencias (usu_id, asis_fecha, asis_entrada) VALUES ($1, CURRENT_DATE, now()) RETURNING asis_entrada AS entrada, asis_salida AS salida', [usuId]);
    }
    if (!existente.asis_entrada) {
      return one('UPDATE asistencias SET asis_entrada=now() WHERE asis_id=$1 RETURNING asis_entrada AS entrada, asis_salida AS salida', [existente.asis_id]);
    }
    if (!existente.asis_salida) {
      return one('UPDATE asistencias SET asis_salida=now() WHERE asis_id=$1 RETURNING asis_entrada AS entrada, asis_salida AS salida', [existente.asis_id]);
    }
    return { entrada: existente.asis_entrada, salida: existente.asis_salida };
  }

  listarAsistencias(desde: string, hasta: string) {
    return many('SELECT asis_id, usu_id, asis_fecha, asis_entrada, asis_salida, asis_pagado FROM asistencias WHERE asis_fecha BETWEEN $1 AND $2 ORDER BY asis_fecha', [desde, hasta]);
  }

  // ── Adelantos / saldos pendientes / descuentos ─────────────────────────
  listarAdelantos() {
    return many('SELECT adel_id, usu_id, adel_fecha, adel_monto, adel_aplicado, adel_motivo FROM adelantos_empleado ORDER BY adel_fecha DESC');
  }
  async registrarAdelanto(usuId: string, monto: number, motivo: string | undefined, registradoPor: string) {
    return one('INSERT INTO adelantos_empleado (usu_id, adel_monto, adel_motivo, adel_registrado_por) VALUES ($1,$2,$3,$4) RETURNING *', [usuId, monto, motivo ?? null, registradoPor]);
  }

  listarSaldosPendientes() {
    return many('SELECT sp_id, usu_id, sp_fecha, sp_monto, sp_pagado, sp_motivo FROM saldos_pendientes_empleado ORDER BY sp_fecha DESC');
  }
  async registrarSaldoPendiente(usuId: string, monto: number, motivo: string | undefined, registradoPor: string) {
    return one('INSERT INTO saldos_pendientes_empleado (usu_id, sp_monto, sp_motivo, sp_registrado_por) VALUES ($1,$2,$3,$4) RETURNING *', [usuId, monto, motivo ?? null, registradoPor]);
  }

  listarDescuentos(desde: string, hasta: string) {
    return many('SELECT desc_id, usu_id, desc_fecha, desc_monto, desc_motivo, desc_aplicado FROM descuentos_empleado WHERE desc_fecha BETWEEN $1 AND $2 ORDER BY desc_fecha DESC', [desde, hasta]);
  }

  /**
   * Registro de pago de nómina — espejo de api_registrar_pago_empleado:
   * calcula el total, aplica automáticamente asistencias pagadas, descuentos
   * y adelantos del período, todo en una transacción.
   */
  async registrarPago(usuId: string, body: {
    desde: string; hasta: string; dias: number; subtotal: number; descuentos: number;
    adelanto: number; saldoAnterior: number; montoEntregado: number; registradoPor: string;
  }) {
    const totalCalc = body.subtotal + body.saldoAnterior - body.descuentos - body.adelanto;
    const diferencia = body.montoEntregado - totalCalc;
    return tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO pagos_empleado (usu_id, pago_desde, pago_hasta, pago_dias, pago_subtotal, pago_descuentos,
           pago_adelanto, pago_saldo_anterior, pago_total_calculado, pago_monto_entregado, pago_diferencia, pago_registrado_por)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [usuId, body.desde, body.hasta, body.dias, body.subtotal, body.descuentos, body.adelanto, body.saldoAnterior, totalCalc, body.montoEntregado, diferencia, body.registradoPor],
      );
      await c.query(`UPDATE asistencias SET asis_pagado = true WHERE usu_id=$1 AND asis_fecha BETWEEN $2 AND $3`, [usuId, body.desde, body.hasta]);
      await c.query(`UPDATE descuentos_empleado SET desc_aplicado = true WHERE usu_id=$1 AND desc_fecha BETWEEN $2 AND $3`, [usuId, body.desde, body.hasta]);
      if (body.adelanto > 0) {
        let restante = body.adelanto;
        const pendientes = await c.query(`SELECT adel_id, adel_monto - adel_aplicado AS falta FROM adelantos_empleado WHERE usu_id=$1 AND adel_monto > adel_aplicado ORDER BY adel_fecha FOR UPDATE`, [usuId]);
        for (const p of pendientes.rows) {
          if (restante <= 0) break;
          const aplicar = Math.min(Number(p.falta), restante);
          await c.query('UPDATE adelantos_empleado SET adel_aplicado = adel_aplicado + $1 WHERE adel_id = $2', [aplicar, p.adel_id]);
          restante -= aplicar;
        }
      }
      return rows[0];
    });
  }
}

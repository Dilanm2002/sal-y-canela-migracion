import { tipoError } from '../../common/errors/problem-types';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthUser, Rol } from '../../common/auth/scopes';
import { marcarCambioPassword } from '../../common/auth/cambio-password';
import { SessionService } from '../../common/auth/session.service';
import { DbService, Params, Sql, genId } from '../../common/db/db.service';
import { esErrorPg } from '../../common/filters/problem-details.filter';
import { RealtimeService } from '../realtime/realtime.service';
import { ActualizarEmpleadoDto, CrearEmpleadoDto } from './dto/empleado.dto';
import { ACCIONES, BitacoraService } from '../../common/db/bitacora.service';
import { errorRoles, normalizarRoles, usuRolLegado } from './reglas/reglas-empleado';

/** Mismo costo que gen_salt('bf') de producción. */
const BCRYPT_ROUNDS = 10;

/** Columnas de un empleado (03 §8.1). `roles` como text[] de nombres. */
const SELECT_EMPLEADO = `
  SELECT e.emp_id, e.usu_id, e.emp_cargo, e.emp_fecha_ingreso, e.emp_activo, e.emp_observaciones, e.emp_pago_dia,
         u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_usuario, u.usu_telefono, u.usu_activo,
         COALESCE((SELECT array_agg(r.rol_nombre ORDER BY r.rol_id) FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                    WHERE ur.usu_id = u.usu_id), ARRAY[]::text[]) AS roles
    FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id`;

/**
 * ¿La cuenta dejó rastro que hay que conservar? Toda tabla que referencia `usuarios`:
 * - sin ON DELETE (el DELETE fallaría con 23503): pedidos cobrados/anulados por él, historial_pedido
 *   (el trigger lo llena en cada cobro o anulación) y los `*_registrado_por` de RRHH;
 * - con ON DELETE CASCADE que borraría dinero adeudado o pagado: asistencias, adelantos, saldos
 *   pendientes, descuentos, bonificaciones y pagos;
 * - con ON DELETE SET NULL pero que conviene conservar con autor: pedidos, facturas, gastos y cierres.
 * Si hay cualquiera, solo se desactiva la cuenta.
 */
const SQL_USUARIO_REFERENCIADO = `
  SELECT EXISTS (SELECT 1 FROM pedidos WHERE usu_id = $1 OR ped_cobrado_por = $1 OR ped_anulado_por = $1)
      OR EXISTS (SELECT 1 FROM historial_pedido WHERE hist_usuario = $1)
      OR EXISTS (SELECT 1 FROM facturas WHERE usu_id = $1)
      OR EXISTS (SELECT 1 FROM gastos WHERE usu_id = $1)
      OR EXISTS (SELECT 1 FROM cierres_caja WHERE cierre_usu_id = $1)
      OR EXISTS (SELECT 1 FROM asistencias WHERE usu_id = $1)
      OR EXISTS (SELECT 1 FROM adelantos_empleado WHERE usu_id = $1 OR adel_registrado_por = $1)
      OR EXISTS (SELECT 1 FROM saldos_pendientes_empleado WHERE usu_id = $1 OR sp_registrado_por = $1)
      OR EXISTS (SELECT 1 FROM descuentos_empleado WHERE usu_id = $1 OR desc_registrado_por = $1)
      OR EXISTS (SELECT 1 FROM bonificaciones_empleado WHERE usu_id = $1 OR bonif_registrado_por = $1)
      OR EXISTS (SELECT 1 FROM pagos_empleado WHERE usu_id = $1 OR pago_registrado_por = $1)
      OR EXISTS (SELECT 1 FROM inventario_movimientos WHERE usu_id = $1)
      OR EXISTS (SELECT 1 FROM reservas WHERE reserva_cancelado_por = $1) AS referenciado`;

/** Administradores excluidos del listado (mismo criterio que listar_empleados). */
const SIN_ADMINISTRADORES = `
  NOT EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
               WHERE ur.usu_id = u.usu_id AND r.rol_nombre = 'administrador')`;

const SQL_ASIGNAR_ROL = `
  INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
  SELECT 'usrol' || substr(md5(random()::text || $1), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = $2
  ON CONFLICT DO NOTHING`;

/** Clientes: rol 'usuario' y ningún rol de staff (03 §8.5, LITERAL). */
const SQL_CLIENTES = `
  SELECT u.usu_id, u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_telefono, u.usu_activo, u.usu_created_at,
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
   ORDER BY u.usu_created_at DESC`;

export interface FilaEmpleado {
  emp_id: string;
  usu_id: string;
  emp_cargo: string | null;
  emp_fecha_ingreso: string | null;
  emp_activo: boolean;
  emp_observaciones: string | null;
  emp_pago_dia: string | null;
  usu_nombre: string;
  usu_apellido: string | null;
  usu_email: string | null;
  usu_usuario: string;
  usu_telefono: string | null;
  usu_activo: boolean;
  roles: string[];
}

@Injectable()
export class EmpleadosService {
  constructor(
    private readonly db: DbService,
    private readonly sesiones: SessionService,
    private readonly rt: RealtimeService,
    private readonly bitacora: BitacoraService,
  ) {}

  /** GET /employees: espejo de listar_empleados (sin administradores). */
  listar() {
    return this.db.query<FilaEmpleado>(`${SELECT_EMPLEADO} WHERE ${SIN_ADMINISTRADORES} ORDER BY u.usu_nombre, u.usu_apellido`);
  }

  /** Un empleado por emp_id (incluye administradores: así PATCH nunca responde vacío). */
  private porId(empId: string, sql: Sql = this.db) {
    return sql.one<FilaEmpleado>(`${SELECT_EMPLEADO} WHERE e.emp_id = $1`, [empId]);
  }

  /** GET /employees/meseros: meseros activos para «Llamar mesero» (05 §7.6). */
  /** GET /employees/personal: solo ids, mismo conjunto y orden que la lista de Empleados. */
  personal() {
    return this.db.query<{ usu_id: string }>(
      `SELECT u.usu_id FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id WHERE ${SIN_ADMINISTRADORES} ORDER BY u.usu_id`,
    );
  }

  meseros() {
    return this.db.query<{ usu_id: string; usu_nombre: string; usu_apellido: string | null }>(
      `SELECT u.usu_id, u.usu_nombre, u.usu_apellido
         FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id
        WHERE e.emp_activo AND u.usu_activo
          AND EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                       WHERE ur.usu_id = u.usu_id AND r.rol_nombre = 'mesero')
        ORDER BY u.usu_nombre, u.usu_apellido`,
    );
  }

  private validarRoles(roles: string[]) {
    const error = errorRoles(roles);
    if (error) throw new BadRequestException(error);
  }

  /** Reemplaza los roles y actualiza la columna legada usu_rol (misma tx). */
  private async asignarRoles(tx: Sql, usuId: string, roles: string[], reemplazar: boolean) {
    if (reemplazar) await tx.exec('DELETE FROM usuario_rol WHERE usu_id = $1', [usuId]);
    for (const rol of roles) await tx.exec(SQL_ASIGNAR_ROL, [usuId, rol]);
    await tx.exec('UPDATE usuarios SET usu_rol = $1 WHERE usu_id = $2', [usuRolLegado(roles), usuId]);
  }

  private async emailOcupado(email: string, excepto: string | null, sql: Sql = this.db) {
    return !!(await sql.one('SELECT 1 FROM usuarios WHERE lower(usu_email) = lower($1) AND usu_id IS DISTINCT FROM $2', [email, excepto]));
  }

  /** POST /employees (03 §8.2): usuario + roles + empleado en una sola transacción. */
  async crear(dto: CrearEmpleadoDto): Promise<{ empId: string; usuId: string }> {
    const roles = normalizarRoles(dto.roles);
    this.validarRoles(roles);
    // Tampoco puede coincidir con el correo de otra cuenta: el login por correo quedaría ambiguo
    const existente = await this.db.one<{ usu_id: string; nombre: string; con_ficha: boolean; personal: boolean }>(
      `SELECT u.usu_id, trim(concat_ws(' ', u.usu_nombre, u.usu_apellido)) AS nombre,
              EXISTS (SELECT 1 FROM empleados e WHERE e.usu_id = u.usu_id) AS con_ficha,
              EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                       WHERE ur.usu_id = u.usu_id AND r.rol_nombre <> 'usuario') AS personal
         FROM usuarios u WHERE u.usu_usuario = $1 OR lower(u.usu_email) = lower($1) LIMIT 1`,
      [dto.usuario],
    );
    const hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    if (existente) {
      // Cuenta del personal que perdió su ficha (borrada con historial): se puede reactivar tal cual
      const reactivable = !existente.con_ficha && existente.personal;
      if (!reactivable) throw new ConflictException('El nombre de usuario ya existe.');
      if (!dto.reactivar) {
        throw new ConflictException({
          type: tipoError('cuenta-reactivable'),
          title: 'La cuenta ya existe',
          detail: `El usuario «${dto.usuario}» ya pertenece a ${existente.nombre || 'una cuenta del personal'}, que quedó inactiva con su historial. Puedes reactivarla como empleado: conserva sus pedidos y registros.`,
          code: 'CUENTA_REACTIVABLE',
        });
      }
      return this.reactivar(existente.usu_id, dto, roles, hash);
    }
    if (dto.email && (await this.emailOcupado(dto.email, null))) throw new ConflictException('El correo ya está registrado.');

    try {
      return await this.db.tx(async (tx) => {
        const u = await tx.one<{ usu_id: string }>(
          `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING usu_id`,
          [dto.usuario, dto.nombre, dto.apellido ?? '', dto.email ?? null, dto.telefono ?? null, hash],
        );
        const usuId = u!.usu_id;
        await this.asignarRoles(tx, usuId, roles, false);
        const empId = await genId(tx, 'seq_emp', 'emp');
        await tx.exec(
          `INSERT INTO empleados (emp_id, usu_id, emp_cargo, emp_fecha_ingreso, emp_observaciones, emp_pago_dia)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [empId, usuId, dto.cargo ?? '', dto.fechaIngreso ?? null, dto.observaciones ?? '', dto.pagoDia ?? null],
        );
        return { empId, usuId };
      });
    } catch (e) {
      // Carrera entre la verificación y el INSERT: mismo texto que la verificación previa
      if (esErrorPg(e) && e.code === '23505') {
        throw new ConflictException(/email/.test(e.constraint ?? '') ? 'El correo ya está registrado.' : 'El nombre de usuario ya existe.');
      }
      throw e;
    }
  }

  /** Reactiva una cuenta del personal sin ficha: datos y contraseña nuevos, roles, ficha nueva y activa. */
  private async reactivar(usuId: string, dto: CrearEmpleadoDto, roles: string[], hash: string): Promise<{ empId: string; usuId: string }> {
    if (dto.email && (await this.emailOcupado(dto.email, usuId))) throw new ConflictException('El correo ya está registrado.');
    return this.db.tx(async (tx) => {
      await tx.exec(
        `UPDATE usuarios SET usu_nombre = $2, usu_apellido = $3, usu_email = COALESCE($4, usu_email),
                usu_telefono = COALESCE($5, usu_telefono), usu_password = $6, usu_activo = true
          WHERE usu_id = $1`,
        [usuId, dto.nombre, dto.apellido ?? '', dto.email ?? null, dto.telefono ?? null, hash],
      );
      await this.asignarRoles(tx, usuId, roles, true);
      const empId = await genId(tx, 'seq_emp', 'emp');
      await tx.exec(
        `INSERT INTO empleados (emp_id, usu_id, emp_cargo, emp_fecha_ingreso, emp_observaciones, emp_pago_dia)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [empId, usuId, dto.cargo ?? '', dto.fechaIngreso ?? null, dto.observaciones ?? '', dto.pagoDia ?? null],
      );
      return { empId, usuId };
    });
  }

  /** PATCH /employees/:id (03 §8.3) en una transacción; desactivar revoca las sesiones. */
  async actualizar(empId: string, dto: ActualizarEmpleadoDto, actor: AuthUser): Promise<FilaEmpleado> {
    const roles = dto.roles ? normalizarRoles(dto.roles) : null;
    if (roles) this.validarRoles(roles);

    const usuId = await this.db.tx(async (tx) => {
      const row = await tx.one<{ usu_id: string }>('SELECT usu_id FROM empleados WHERE emp_id = $1 FOR UPDATE', [empId]);
      if (!row) throw new NotFoundException('Empleado no encontrado.');
      const id = row.usu_id;
      if (dto.activo === false && id === actor.sub) throw new BadRequestException('No puedes desactivar tu propia cuenta.');
      // Nunca queda el sistema sin administrador: nadie se quita su propio rol, ni se le quita al último
      if (roles && !roles.includes(Rol.ADMINISTRADOR)) {
        const adm = await tx.one<{ es: boolean; otros: number }>(
          `SELECT EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = $1 AND r.rol_nombre = 'administrador') AS es,
                  (SELECT count(*)::int FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id JOIN usuarios u ON u.usu_id = ur.usu_id
                    WHERE r.rol_nombre = 'administrador' AND u.usu_activo AND ur.usu_id <> $1) AS otros`,
          [id],
        );
        if (adm?.es && id === actor.sub) throw new BadRequestException('No puedes quitarte tu propio rol de administrador.');
        if (adm?.es && !adm.otros) throw new BadRequestException('Es el único administrador activo: asigna el rol a otra persona antes de quitárselo.');
      }
      if (dto.email && (await this.emailOcupado(dto.email, id, tx))) throw new ConflictException('El correo ya está registrado.');
      // Nuevo usuario de acceso: único, y tampoco igual al correo de otra cuenta (el login acepta los dos)
      if (dto.usuario !== undefined) {
        const otro = await tx.one<{ x: number }>(
          'SELECT 1 AS x FROM usuarios WHERE usu_id <> $2 AND (usu_usuario = $1 OR lower(usu_email) = lower($1)) LIMIT 1',
          [dto.usuario, id],
        );
        if (otro) throw new ConflictException('El nombre de usuario ya existe.');
      }

      const pe = new Params();
      const setsEmp: string[] = [];
      if (dto.cargo !== undefined) setsEmp.push(`emp_cargo = ${pe.add(dto.cargo)}`);
      if (dto.observaciones !== undefined) setsEmp.push(`emp_observaciones = ${pe.add(dto.observaciones)}`);
      if (dto.pagoDia !== undefined) setsEmp.push(`emp_pago_dia = ${pe.add(dto.pagoDia)}`);
      if (dto.fechaIngreso !== undefined) setsEmp.push(`emp_fecha_ingreso = ${pe.add(dto.fechaIngreso)}`);
      // Habilitar/inhabilitar cambia la ficha y la cuenta: la lista considera activo solo si ambas lo están
      // (empleados inactivados en el estático tienen emp_activo = false y no volvían a mostrarse activos)
      if (dto.activo !== undefined) setsEmp.push(`emp_activo = ${pe.add(dto.activo)}`);
      if (setsEmp.length) await tx.exec(`UPDATE empleados SET ${setsEmp.join(', ')} WHERE emp_id = ${pe.add(empId)}`, pe.values);

      const pu = new Params();
      const setsUsu: string[] = [];
      if (dto.nombre !== undefined) setsUsu.push(`usu_nombre = ${pu.add(dto.nombre)}`);
      if (dto.usuario !== undefined) setsUsu.push(`usu_usuario = ${pu.add(dto.usuario)}`);
      if (dto.apellido !== undefined) setsUsu.push(`usu_apellido = ${pu.add(dto.apellido ?? '')}`);
      if (dto.email !== undefined) setsUsu.push(`usu_email = ${pu.add(dto.email ?? null)}`);
      if (dto.telefono !== undefined) setsUsu.push(`usu_telefono = ${pu.add(dto.telefono ?? null)}`);
      if (dto.activo !== undefined) setsUsu.push(`usu_activo = ${pu.add(dto.activo)}`);
      if (setsUsu.length) await tx.exec(`UPDATE usuarios SET ${setsUsu.join(', ')} WHERE usu_id = ${pu.add(id)}`, pu.values);

      if (roles) await this.asignarRoles(tx, id, roles, true);
      if (dto.activo === false) await this.sesiones.revocarTodas(id, undefined, tx);
      return id;
    });

    if (dto.activo === false) this.avisarRevocada(usuId);
    return (await this.porId(empId))!;
  }

  /**
   * POST /employees/:id/password: el administrador le pone una contraseña nueva a un empleado que la
   * olvidó. Se cierran todas sus sesiones abiertas (tendrá que entrar con la nueva) y queda en la
   * bitácora quién la cambió (nunca la contraseña). La propia se cambia con «Cambiar contraseña».
   */
  async restablecerPassword(empId: string, password: string, actor: AuthUser, ip?: string): Promise<void> {
    const row = await this.db.one<{ usu_id: string }>('SELECT usu_id FROM empleados WHERE emp_id = $1', [empId]);
    if (!row) throw new NotFoundException('Empleado no encontrado.');
    if (row.usu_id === actor.sub) throw new BadRequestException('Tu propia contraseña se cambia desde «Cambiar contraseña» (pide la actual).');
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await this.db.tx(async (tx) => {
      await tx.exec('UPDATE usuarios SET usu_password = $1 WHERE usu_id = $2', [hash, row.usu_id]);
      // Es temporal: al entrar tendrá que crear una propia
      await marcarCambioPassword(tx, row.usu_id, true);
      await this.sesiones.revocarTodas(row.usu_id, undefined, tx);
    });
    this.avisarRevocada(row.usu_id);
    await this.bitacora.registrar(actor.sub, ACCIONES.CAMBIO_PASSWORD, 'usuarios', row.usu_id, { restablecidaPor: actor.sub }, ip);
  }

  /**
   * DELETE /employees/:id (03 §8.4). Primero se revisa el historial: si la persona dejó cualquier
   * rastro (pedidos, cobros, gastos, asistencia, nómina… SQL_USUARIO_REFERENCIADO) NO se borra nada:
   * la ficha y la cuenta quedan inactivas, para conservar quién hizo cada registro. Solo una cuenta
   * sin ningún historial se borra del todo. Si aun así el DELETE
   * choca con una FK que no se previó (23503), se vuelve al SAVEPOINT y se desactiva igual.
   * No existe → 204 igual.
   */
  async eliminar(empId: string, actor: AuthUser): Promise<void> {
    const usuId = await this.db.tx(async (tx) => {
      const row = await tx.one<{ usu_id: string }>('SELECT usu_id FROM empleados WHERE emp_id = $1 FOR UPDATE', [empId]);
      if (!row) return null;
      if (row.usu_id === actor.sub) throw new BadRequestException('No puedes eliminar tu propia cuenta.');
      const ref = await tx.one<{ referenciado: boolean }>(SQL_USUARIO_REFERENCIADO, [row.usu_id]);
      let borrado = false;
      if (!ref?.referenciado) {
        await tx.exec('SAVEPOINT borrar_usuario');
        try {
          await tx.exec('DELETE FROM empleados WHERE emp_id = $1', [empId]);
          await tx.exec('DELETE FROM usuarios WHERE usu_id = $1', [row.usu_id]);
          await tx.exec('RELEASE SAVEPOINT borrar_usuario');
          borrado = true;
        } catch (e) {
          if (!(esErrorPg(e) && e.code === '23503')) throw e;
          await tx.exec('ROLLBACK TO SAVEPOINT borrar_usuario');
        }
      }
      if (!borrado) {
        // Con historial: se conserva la ficha (cargo, pago/día, ingreso) y queda inactiva
        await tx.exec('UPDATE empleados SET emp_activo = false WHERE emp_id = $1', [empId]);
        await tx.exec('UPDATE usuarios SET usu_activo = false WHERE usu_id = $1', [row.usu_id]);
        await this.sesiones.revocarTodas(row.usu_id, undefined, tx);
      }
      return row.usu_id;
    });
    if (usuId) this.avisarRevocada(usuId);
  }

  /** GET /customers */
  clientes() {
    return this.db.query(SQL_CLIENTES);
  }

  /** PATCH /customers/:usuId/estado (estático `cambiar_estado_usuario`). */
  async estadoCliente(usuId: string, activo: boolean, actor: AuthUser): Promise<{ usuId: string; activo: boolean }> {
    if (!activo && usuId === actor.sub) throw new BadRequestException('No puedes desactivar tu propia cuenta.');
    await this.db.tx(async (tx) => {
      const n = await tx.exec('UPDATE usuarios SET usu_activo = $1 WHERE usu_id = $2', [activo, usuId]);
      if (!n) throw new NotFoundException('Usuario no encontrado.');
      if (!activo) await this.sesiones.revocarTodas(usuId, undefined, tx);
    });
    if (!activo) this.avisarRevocada(usuId);
    return { usuId, activo };
  }

  /** Después del COMMIT: avisa `session:revoked` y corta los sockets del usuario. */
  private avisarRevocada(usuId: string) {
    this.rt.sesionRevocada(usuId);
    this.rt.cerrarSesionesDe(usuId);
  }
}

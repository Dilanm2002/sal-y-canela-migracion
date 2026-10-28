import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'crypto';
import { DbService, Sql } from '../db/db.service';
import { SQL_DEBE_CAMBIAR } from './cambio-password';
import { AuthUser, esRolValido, Rol, rolPrincipal, scopesDe } from './scopes';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Estado de la sesión y del usuario en UNA consulta (01 B.3). */
const SQL_ESTADO_SESION = `
  SELECT u.usu_activo AS activo, (NOT s.revocada AND s.expira_en > now()) AS vigente, ${SQL_DEBE_CAMBIAR} AS debe_cambiar,
         COALESCE((SELECT array_agg(r.rol_nombre ORDER BY r.rol_id) FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                    WHERE ur.usu_id = u.usu_id), '{}') AS roles
    FROM usuarios u JOIN sesion_jwt s ON s.usu_id = u.usu_id AND s.ses_id = $2
   WHERE u.usu_id = $1`;

export interface ContextoSesion {
  ip?: string | null;
  userAgent?: string | null;
}

export interface TokenEmitido {
  token: string;
  expiraEn: Date;
  user: AuthUser;
}

/**
 * Sesiones JWT con revocación inmediata sobre la tabla `sesion_jwt` (jti = ses_id, se guarda
 * sha256 del token). Sin caché en memoria a propósito: revocar surte efecto en la siguiente
 * petición en todas las instancias.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger('Sesiones');

  constructor(private readonly db: DbService, private readonly jwt: JwtService) {}

  /**
   * Revalida el token contra la base en CADA petición. Roles recalculados desde la base;
   * el rol activo es el del token si sigue asignado (D2), si no, el principal.
   */
  async resolver(payload: AuthUser): Promise<AuthUser | null> {
    if (typeof payload?.sub !== 'string' || !payload.sub || typeof payload.jti !== 'string' || !payload.jti) return null;
    const e = await this.db.one<{ activo: boolean; vigente: boolean; debe_cambiar: boolean; roles: string[] }>(SQL_ESTADO_SESION, [payload.sub, payload.jti]);
    if (!e?.activo || !e.vigente || !e.roles?.length) return null;
    const roles = e.roles.filter(esRolValido);
    if (!roles.length) return null;
    const rolActivo = payload.rolActivo && roles.includes(payload.rolActivo) ? payload.rolActivo : rolPrincipal(roles);
    return { ...payload, roles, rolActivo, scope: scopesDe(rolActivo), ...(e.debe_cambiar ? { debeCambiarPassword: true } : {}) };
  }

  /** Roles asignados a un usuario (solo los válidos). */
  async rolesDe(usuId: string, sql: Sql = this.db): Promise<Rol[]> {
    const rows = await sql.query<{ rol_nombre: string }>(
      'SELECT r.rol_nombre FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = $1 ORDER BY r.rol_id',
      [usuId],
    );
    return rows.map((r) => r.rol_nombre).filter(esRolValido);
  }

  /**
   * Firma un JWT `{ sub, nombre, email, roles, rolActivo, scope, jti }` y crea su fila en
   * `sesion_jwt`. `rolActivo` debe estar entre los roles del usuario (si no, el principal).
   * Lo usan AuthService (login/register/google/switch-role) y los helpers e2e.
   */
  async emitir(usuId: string, opciones: ContextoSesion & { rolActivo?: Rol } = {}): Promise<TokenEmitido> {
    const u = await this.db.one<{ usu_nombre: string; usu_email: string | null }>(
      'SELECT usu_nombre, usu_email FROM usuarios WHERE usu_id = $1',
      [usuId],
    );
    if (!u) throw new UnauthorizedException('Tu sesión ya no es válida.');
    const roles = await this.rolesDe(usuId);
    const rolActivo = opciones.rolActivo && roles.includes(opciones.rolActivo) ? opciones.rolActivo : rolPrincipal(roles);
    const jti = randomUUID();
    const user: AuthUser = { sub: usuId, nombre: u.usu_nombre, email: u.usu_email, roles, rolActivo, scope: scopesDe(rolActivo), jti };
    const token = await this.jwt.signAsync({ ...user });
    const { exp } = this.jwt.decode<{ exp: number }>(token);
    const expiraEn = new Date(exp * 1000);
    await this.crear(jti, usuId, token, expiraEn, opciones.ip, opciones.userAgent);
    return { token, expiraEn, user };
  }

  async crear(sesId: string, usuId: string, token: string, expiraEn: Date, ip?: string | null, userAgent?: string | null) {
    await this.db.exec(
      `INSERT INTO sesion_jwt (ses_id, usu_id, token_hash, ip, user_agent, expira_en)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [sesId, usuId, hashToken(token), ip?.slice(0, 45) ?? null, userAgent?.slice(0, 255) ?? null, expiraEn],
    );
    this.purgarVencidas();
  }

  async revocar(sesId: string | undefined) {
    if (!sesId) return;
    await this.db.exec('UPDATE sesion_jwt SET revocada = true WHERE ses_id = $1', [sesId]);
  }

  /** Cambio de contraseña o cuenta desactivada: cierra sus sesiones (menos `excepto`). */
  async revocarTodas(usuId: string, excepto?: string, sql: Sql = this.db) {
    await sql.exec('UPDATE sesion_jwt SET revocada = true WHERE usu_id = $1 AND ses_id IS DISTINCT FROM $2', [usuId, excepto ?? null]);
  }

  /** Compatibilidad con DescubreEC: no hay caché que invalidar. */
  invalidar() {
    /* sin caché, a propósito */
  }

  /** En ~5 % de los inicios de sesión borra las sesiones vencidas hace más de 7 días. */
  private purgarVencidas() {
    if (Math.random() > 0.05) return;
    this.db
      .exec(`DELETE FROM sesion_jwt WHERE expira_en < now() - interval '7 days'`)
      .catch((e: Error) => this.logger.warn(`No se pudieron purgar sesiones vencidas: ${e.message}`));
  }
}

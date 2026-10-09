import { createHash } from 'crypto';
import { exec, many, one } from '../../db/pool.js';
import { rolPrincipal, scopesDe, type AuthUser, type Rol } from './scopes.js';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const DURACION_SESION_MS = 12 * 60 * 60 * 1000; // 12h — igual que sesiones_staff hoy
export const duracionSesionMs = () => DURACION_SESION_MS;

interface FilaEstado {
  revocada: boolean;
  expira_en: string;
  usu_activo: boolean;
}

/**
 * Cada JWT corresponde a una fila de sesion_jwt (jti = ses_id). En cada
 * request se valida que no esté revocada/vencida y que el usuario siga
 * activo; los roles se recalculan desde usuario_rol, nunca se confía en lo
 * que diga un JWT viejo si el rol cambió después de emitido (igual que
 * session.service.ts de DescubreEC).
 */
export async function crearSesion(
  sesId: string,
  usuId: string,
  token: string,
  expiraEn: Date,
  ip?: string,
  userAgent?: string,
) {
  await exec(
    `INSERT INTO sesion_jwt (ses_id, usu_id, token_hash, ip, user_agent, expira_en)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sesId, usuId, hashToken(token), ip ?? null, userAgent?.slice(0, 255) ?? null, expiraEn],
  );
}

export async function revocarSesion(sesId: string) {
  await exec('UPDATE sesion_jwt SET revocada = true WHERE ses_id = $1', [sesId]);
}

/** Cambiar contraseña o inhabilitar cuenta: cierra sus demás sesiones. */
export async function revocarSesionesDeUsuario(usuId: string, excepto?: string) {
  await exec('UPDATE sesion_jwt SET revocada = true WHERE usu_id = $1 AND ses_id IS DISTINCT FROM $2', [
    usuId,
    excepto ?? null,
  ]);
}

/**
 * Confirma que el JWT sigue siendo válido (sesión vigente + usuario activo)
 * y devuelve el AuthUser con roles/scope recalculados desde la base — no del
 * payload del token, que puede estar desactualizado.
 */
export async function resolverSesion(payload: AuthUser): Promise<AuthUser | null> {
  if (!payload.jti || !payload.sub) return null;

  const estado = await one<FilaEstado>(
    `SELECT s.revocada, s.expira_en, u.usu_activo
       FROM sesion_jwt s JOIN usuarios u ON u.usu_id = s.usu_id
      WHERE s.ses_id = $1 AND s.usu_id = $2`,
    [payload.jti, payload.sub],
  );
  if (!estado || estado.revocada || new Date(estado.expira_en) <= new Date() || !estado.usu_activo) {
    return null;
  }

  const roles = await rolesDe(payload.sub);
  if (!roles.length) return null;

  const activo = rolPrincipal(roles);
  return { ...payload, roles, rolActivo: activo, scope: scopesDe(activo) };
}

export async function rolesDe(usuId: string): Promise<Rol[]> {
  const rows = await many<{ rol_nombre: string }>(
    `SELECT r.rol_nombre FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = $1`,
    [usuId],
  );
  return rows.map((r) => r.rol_nombre as Rol);
}

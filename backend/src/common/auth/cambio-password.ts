import { Sql } from '../db/db.service';

/**
 * Contraseña temporal: cuando el administrador le restablece la contraseña a un empleado, la cuenta
 * queda marcada y, al entrar, el empleado tiene que crear una nueva antes de usar el sistema
 * (JwtAuthGuard solo deja pasar /auth/me, /auth/change-password y /auth/logout). Solo esa cuenta: el
 * resto de usuarios no se ve afectado. La marca se borra al cambiar la contraseña.
 *
 * Columna `usuarios.usu_debe_cambiar_password` (migración 002). Se lee con to_jsonb para que la API
 * funcione igual en una base que todavía no tiene la columna (ahí nunca hay cuentas marcadas).
 */
export const SQL_DEBE_CAMBIAR = `COALESCE((to_jsonb(u) ->> 'usu_debe_cambiar_password')::boolean, false)`;

let hayColumna = false; // solo se recuerda el «sí»: tras aplicar la migración se detecta sin reiniciar

/** Marca o desmarca la cuenta. Devuelve false si la base aún no tiene la columna (migración pendiente). */
export async function marcarCambioPassword(sql: Sql, usuId: string, debeCambiar: boolean): Promise<boolean> {
  if (!hayColumna) {
    hayColumna = !!(await sql.one(
      `SELECT 1 AS x FROM information_schema.columns WHERE table_name = 'usuarios' AND column_name = 'usu_debe_cambiar_password'`,
    ));
    if (!hayColumna) return false;
  }
  await sql.exec('UPDATE usuarios SET usu_debe_cambiar_password = $2 WHERE usu_id = $1', [usuId, debeCambiar]);
  return true;
}

import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { buildApp } from '../src/app.js';
import { exec, one } from '../src/db/pool.js';

export function nombreUnico(prefijo = 'qa') {
  return `${prefijo}_${Date.now()}_${randomUUID().slice(0, 6)}`;
}

export async function createTestApp() {
  const app = buildApp();
  await app.ready();
  return app;
}

/** Crea un usuario directo en la base (sin pasar por /auth/register) con contraseña y roles conocidos — para pruebas que necesitan controlar ambos. */
export async function crearUsuarioDePrueba(opts: {
  password: string;
  roles?: string[]; // nombres de rol, ej. ['cajero','mesero']
  activo?: boolean;
}) {
  const usuario = nombreUnico('testusr');
  const hash = await bcrypt.hash(opts.password, 10);
  const row = await one<{ usu_id: string }>(
    `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password, usu_activo)
     VALUES ($1, 'Usuario De Prueba', $2, $3) RETURNING usu_id`,
    [usuario, hash, opts.activo ?? true],
  );
  const usuId = row!.usu_id;
  const roles = opts.roles ?? ['usuario'];
  for (const rol of roles) {
    await exec(
      `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
       SELECT 'usrol' || substr(md5(random()::text || $1), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = $2`,
      [usuId, rol],
    );
  }
  return { usuId, usuario };
}

export async function eliminarUsuarioDePrueba(usuId: string) {
  await exec('DELETE FROM sesion_jwt WHERE usu_id = $1', [usuId]);
  await exec('DELETE FROM usuario_rol WHERE usu_id = $1', [usuId]);
  await exec('DELETE FROM usuarios WHERE usu_id = $1', [usuId]);
}

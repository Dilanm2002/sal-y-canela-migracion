/**
 * API completa sobre un PostgreSQL en memoria (PGlite) para las pruebas en el navegador del frontend
 * (frontend/e2e). No toca Neon ni ninguna base real: al terminar no queda nada.
 * Aplica el esquema, crea una cuenta de prueba por rol (contraseña E2E_PASSWORD) y arranca la API
 * compilada (dist/main.js; hay que hacer `npm run build` antes) en E2E_API_PORT.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO_DB = Number(process.env.PGLITE_PORT ?? 5434);
const PUERTO_API = Number(process.env.E2E_API_PORT ?? 3101);
const PASSWORD = process.env.E2E_PASSWORD;
if (!PASSWORD) {
  console.error('Falta E2E_PASSWORD (la genera frontend/playwright.config.js en cada ejecución).');
  process.exit(1);
}
const url = `postgresql://postgres:postgres@127.0.0.1:${PUERTO_DB}/postgres`;

const db = await PGlite.create({ extensions: { pgcrypto } });
const server = new PGLiteSocketServer({ db, port: PUERTO_DB, host: '127.0.0.1', maxConnections: 10 });
await server.start();

const env = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: String(PUERTO_API),
  DATABASE_URL: url,
  DB_SSL: 'false',
  DB_POOL_MAX: '1', // PGlite tiene una sola sesión
  JWT_SECRET: randomBytes(32).toString('hex'),
  FRONTEND_URL: process.env.E2E_FRONTEND_URL ?? 'http://localhost:4174',
  SEED_ON_START: 'false',
  DB_MIGRATIONS_RUN: 'false',
  ENABLE_DOCS: 'false',
  PEDIDOS_SIN_HORARIO: 'true', // las pruebas corren a cualquier hora
  MULTAS_MENU_AUTO: 'false', // la fecha real no debe multar a las cuentas de prueba
  KEEPALIVE: 'false',
  TRUST_PROXY: '1', // las pruebas simulan IPs distintas con X-Forwarded-For (límite de logins por IP)
};
const correr = (cmd, args) =>
  new Promise((ok) => spawn(cmd, args, { cwd: raiz, stdio: 'inherit', env, shell: process.platform === 'win32' }).on('exit', (c) => ok(c ?? 1)));

if ((await correr('node', ['dist/database/run-migrations.js'])) !== 0) process.exit(1);

// Una cuenta por rol: e2e_administrador, e2e_cajero, e2e_mesero, e2e_cocinero, e2e_usuario
const cli = new pg.Client({ connectionString: url });
await cli.connect();
const hash = await bcrypt.hash(PASSWORD, 10);
for (const rol of ['administrador', 'cajero', 'mesero', 'cocinero', 'usuario']) {
  const { rows } = await cli.query(
    `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_password, usu_rol)
     VALUES ($1, $2, 'E2E', $3, $4, $5) RETURNING usu_id`,
    [`e2e_${rol}`, rol[0].toUpperCase() + rol.slice(1), `e2e_${rol}@prueba.salycanela.lat`, hash, rol],
  );
  await cli.query(
    `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol' || substr(md5(random()::text), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = $2`,
    [rows[0].usu_id, rol],
  );
  if (rol !== 'usuario') await cli.query(`INSERT INTO empleados (usu_id, emp_cargo) VALUES ($1, 'E2E')`, [rows[0].usu_id]);
}
await cli.end();

const api = spawn('node', ['dist/main.js'], { cwd: raiz, stdio: 'inherit', env });
const salir = async (codigo = 0) => {
  api.kill();
  await server.stop();
  await db.close();
  process.exit(codigo);
};
api.on('exit', (c) => salir(c ?? 1));
process.on('SIGINT', () => salir(0));
process.on('SIGTERM', () => salir(0));

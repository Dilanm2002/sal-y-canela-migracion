/**
 * `npm run test:e2e:local`: corre las pruebas e2e contra un PostgreSQL en memoria (PGlite), sin
 * tocar Neon ni ninguna base real. Levanta la base, aplica el esquema (dist/database/run-migrations.js,
 * hay que compilar antes), corre jest y apaga todo. Lo usa también GitHub Actions.
 * PGlite tiene una sola sesión: la API usa una conexión (DB_POOL_MAX=1) para no mezclar transacciones.
 */
import { spawn } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const PUERTO = Number(process.env.PGLITE_PORT ?? 5433);
const url = `postgresql://postgres:postgres@127.0.0.1:${PUERTO}/postgres`;
const db = await PGlite.create({ extensions: { pgcrypto } });
const server = new PGLiteSocketServer({ db, port: PUERTO, host: '127.0.0.1', maxConnections: 10 });
await server.start();

const env = { ...process.env, DATABASE_URL: url, TEST_DATABASE_URL: url, DB_SSL: 'false', DB_POOL_MAX: '1' };
// Asíncrono: la base vive en ESTE proceso y tiene que seguir atendiendo mientras corren los hijos
const correr = (cmd, args) =>
  new Promise((ok) => spawn(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' }).on('exit', (c) => ok(c ?? 1)));

let codigo = await correr('node', ['dist/database/run-migrations.js']);
if (codigo === 0) codigo = await correr('npx', ['jest', '--config', 'test/jest-e2e.json', '--runInBand', '--forceExit', ...process.argv.slice(2)]);
await server.stop();
await db.close();
process.exit(codigo);

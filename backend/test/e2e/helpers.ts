import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import request = require('supertest'); // eslint-disable-line @typescript-eslint/no-require-imports -- supertest usa export =
import { Rol } from '../../src/common/auth/scopes';
import { SessionService } from '../../src/common/auth/session.service';
import { DbService } from '../../src/common/db/db.service';

/**
 * Infraestructura de las pruebas E2E (patrón DescubreEC): levanta la API completa con
 * `createApp()` contra un PostgreSQL REAL que ya tiene el esquema de Sal y Canela.
 *
 *   TEST_DATABASE_URL=<url de staging Neon> npm run test:e2e
 *
 * - NUNCA apuntes a producción. Sin TEST_DATABASE_URL (ni DATABASE_URL) las suites se omiten.
 * - Las migraciones NO se ejecutan (DB_MIGRATIONS_RUN=false): la base de staging ya tiene el esquema.
 * - Todo lo que crea una suite lleva prefijo `qa_` (usuarios) o el nombre "QA" (pedidos, gastos…)
 *   y se borra en `afterAll` con `limpiarQa()`.
 */
export const DB_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
export const describeDb = DB_URL ? describe : describe.skip;

export const API = '/api/v1';

export async function createTestApp(): Promise<NestExpressApplication> {
  process.env.DATABASE_URL = DB_URL;
  process.env.JWT_SECRET ??= randomBytes(32).toString('hex'); // clave aleatoria por ejecución
  process.env.NODE_ENV = 'test';
  process.env.ENABLE_DOCS = 'false';
  process.env.SEED_ON_START = 'false';
  process.env.DB_MIGRATIONS_RUN = 'false';
  process.env.DB_POOL_MAX ??= '4'; // con una base de una sola sesión (PGlite) se corre con DB_POOL_MAX=1
  process.env.MULTAS_MENU_AUTO ??= 'false'; // las pruebas llaman a MultasMenuService.revisar(hoy) a mano
  process.env.PEDIDOS_SIN_HORARIO ??= 'true'; // las pruebas crean pedidos de clientes a cualquier hora
  // Las pruebas simulan un proxy (X-Forwarded-For distinto por petición) salvo que la suite lo desactive
  process.env.TRUST_PROXY ??= '1';
  // Importado aquí para que ConfigModule lea las variables anteriores
  Logger.overrideLogger(process.env.E2E_LOGS === 'true' ? ['error', 'warn'] : false);
  const { createApp } = await import('../../src/app.factory');
  const app = await createApp();
  await app.listen(0); // un solo servidor (puerto libre) para toda la suite; también sirve el WebSocket
  return app;
}

export const db = (app: NestExpressApplication) => app.get(DbService);

let ipSeq = 1;
/** IP distinta por petición: el límite de peticiones (por IP) no interfiere entre casos. */
export const freshIp = () => `10.0.${Math.floor(ipSeq / 250) % 250}.${(ipSeq++ % 250) + 1}`;

/** Cliente HTTP con el prefijo /api/v1 ya puesto. `raw()` para rutas sin prefijo (GET /health). */
export function http(app: NestExpressApplication) {
  const server = app.getHttpServer();
  const wrap = (t: request.Test) => t.set('X-Forwarded-For', freshIp());
  return {
    get: (url: string) => wrap(request(server).get(`${API}${url}`)),
    post: (url: string) => wrap(request(server).post(`${API}${url}`)),
    put: (url: string) => wrap(request(server).put(`${API}${url}`)),
    patch: (url: string) => wrap(request(server).patch(`${API}${url}`)),
    delete: (url: string) => wrap(request(server).delete(`${API}${url}`)),
    raw: () => request(server),
  };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const idem = (): Record<string, string> => ({ 'Idempotency-Key': randomUUID() });

export interface UsuarioQa {
  usuId: string;
  usuario: string;
  password: string;
  roles: Rol[];
}

const creados: string[] = [];

/**
 * Crea un usuario de prueba `qa_xxxxxxxx` con los roles indicados directamente en la base
 * (mismo INSERT que register/empleados de 03 §4.4 y §8.2). Si incluye un rol de personal,
 * crea también su fila en `empleados`. Se borra con `limpiarQa()`.
 */
export async function crearUsuarioQa(app: NestExpressApplication, roles: Rol[] = [Rol.USUARIO]): Promise<UsuarioQa> {
  const sql = db(app);
  const usuario = `qa_${randomBytes(4).toString('hex')}`;
  const password = `Qa-${randomBytes(6).toString('hex')}`;
  const hash = await bcrypt.hash(password, 10);
  const usuId = await sql.tx(async (tx) => {
    const u = await tx.one<{ usu_id: string }>(
      `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_password, usu_rol)
       VALUES ($1, 'QA', 'Prueba', $2, $3, $4) RETURNING usu_id`,
      [usuario, `${usuario}@prueba.salycanela.lat`, hash, roles[0] ?? Rol.USUARIO],
    );
    const id = u!.usu_id;
    for (const rol of roles) {
      await tx.exec(
        `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
         SELECT 'usrol' || substr(md5(random()::text || $1), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = $2
         ON CONFLICT DO NOTHING`,
        [id, rol],
      );
    }
    if (roles.some((r) => r !== Rol.USUARIO)) {
      await tx.exec(`INSERT INTO empleados (usu_id, emp_cargo, emp_observaciones) VALUES ($1, 'QA', 'Creado por la suite E2E')`, [id]);
    }
    return id;
  });
  creados.push(usuId);
  return { usuId, usuario, password, roles };
}

/**
 * Token válido SIN pasar por /auth/login (usa SessionService.emitir: firma el JWT y crea la
 * fila en `sesion_jwt`). Sirve para probar cualquier módulo aunque AuthModule no esté integrado.
 */
export async function tokenDe(app: NestExpressApplication, usuId: string, rolActivo?: Rol): Promise<string> {
  const { token } = await app.get(SessionService).emitir(usuId, { rolActivo, ip: '127.0.0.1', userAgent: 'e2e' });
  return token;
}

/** Atajo: crea el usuario QA y devuelve también su token. */
export async function usuarioConToken(app: NestExpressApplication, roles: Rol[] = [Rol.USUARIO], rolActivo?: Rol) {
  const u = await crearUsuarioQa(app, roles);
  return { ...u, token: await tokenDe(app, u.usuId, rolActivo) };
}

/** Login real por HTTP (requiere AuthModule): `{ usuario, password }` → `token`. */
export async function login(app: NestExpressApplication, who: { usuario: string; password: string }): Promise<string> {
  const res = await http(app).post('/auth/login').send({ usuario: who.usuario, password: who.password });
  if (res.status !== 200 && res.status !== 201) throw new Error(`login ${who.usuario} → ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

/** Registra un usuario QA creado por HTTP (register, POST /employees) para borrarlo en `limpiarQa`. */
export function registrarQa(usuId: string) {
  creados.push(usuId);
}

/**
 * Borra pedidos de prueba con todo lo que cuelga de ellos (facturas → pagos/detalle_facturas en
 * cascada; detalle_pedidos, exclusiones, opciones e historial en cascada desde pedidos).
 */
export async function borrarPedidos(app: NestExpressApplication, pedIds: string[]) {
  if (!pedIds.length) return;
  await db(app).tx(async (tx) => {
    await tx.exec('DELETE FROM facturas WHERE ped_id = ANY($1)', [pedIds]);
    await tx.exec('DELETE FROM pedidos WHERE ped_id = ANY($1)', [pedIds]);
  });
}

/**
 * Borra los usuarios QA creados en esta suite y TODO lo que referencian sin ON DELETE CASCADE
 * (pedidos que crearon, cobraron o anularon, gastos, cierres, movimientos de RRHH que registraron).
 * sesion_jwt, usuario_rol, empleados, asistencias y push_subscripciones caen por cascada.
 * Solo toca usuarios con prefijo `qa_`.
 */
export async function limpiarQa(app: NestExpressApplication) {
  if (!creados.length) return;
  const candidatos = creados.splice(0);
  const ids = (
    await db(app).query<{ usu_id: string }>(`SELECT usu_id FROM usuarios WHERE usu_id = ANY($1) AND usu_usuario LIKE 'qa\\_%'`, [candidatos])
  ).map((u) => u.usu_id);
  if (!ids.length) return;
  const pedidos = (
    await db(app).query<{ ped_id: string }>(
      'SELECT ped_id FROM pedidos WHERE usu_id = ANY($1) OR ped_cobrado_por = ANY($1) OR ped_anulado_por = ANY($1)',
      [ids],
    )
  ).map((p) => p.ped_id);
  await borrarPedidos(app, pedidos);
  await db(app).tx(async (tx) => {
    await tx.exec('DELETE FROM historial_pedido WHERE hist_usuario = ANY($1)', [ids]);
    await tx.exec('DELETE FROM gastos WHERE usu_id = ANY($1)', [ids]);
    await tx.exec('DELETE FROM cierres_caja WHERE cierre_usu_id = ANY($1)', [ids]);
    await tx.exec('DELETE FROM adelantos_empleado WHERE usu_id = ANY($1) OR adel_registrado_por = ANY($1)', [ids]);
    await tx.exec('DELETE FROM saldos_pendientes_empleado WHERE usu_id = ANY($1) OR sp_registrado_por = ANY($1)', [ids]);
    await tx.exec('DELETE FROM descuentos_empleado WHERE usu_id = ANY($1) OR desc_registrado_por = ANY($1)', [ids]);
    await tx.exec('DELETE FROM pagos_empleado WHERE usu_id = ANY($1) OR pago_registrado_por = ANY($1)', [ids]);
    await tx.exec('DELETE FROM usuarios WHERE usu_id = ANY($1)', [ids]);
  });
}

/** Fecha AAAA-MM-DD en hora de Ecuador, `dias` días desde hoy. */
export function fechaEc(dias = 0): string {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** URL ws://127.0.0.1:<puerto>/api/v1/ws?token=… del servidor de la suite. */
export function wsUrl(app: NestExpressApplication, token?: string): string {
  const addr = app.getHttpServer().address() as { port: number };
  return `ws://127.0.0.1:${addr.port}${API}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

export interface MensajeWs {
  canal: string;
  payload: Record<string, unknown>;
}

/**
 * Abre un WebSocket autenticado y acumula los mensajes. `esperar(pred)` resuelve con el primer
 * mensaje (ya recibido o futuro) que cumple el predicado, o falla a los `ms` milisegundos.
 */
export async function escucharWs(app: NestExpressApplication, token: string) {
  const { WebSocket } = await import('ws');
  const ws = new WebSocket(wsUrl(app, token));
  const mensajes: MensajeWs[] = [];
  const esperando: { pred: (m: MensajeWs) => boolean; ok: (m: MensajeWs) => void }[] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(String(raw)) as MensajeWs;
    mensajes.push(m);
    for (const e of [...esperando]) {
      if (e.pred(m)) {
        esperando.splice(esperando.indexOf(e), 1);
        e.ok(m);
      }
    }
  });
  const esperar = (pred: (m: MensajeWs) => boolean, ms = 5000) =>
    new Promise<MensajeWs>((ok, mal) => {
      const ya = mensajes.find(pred);
      if (ya) return ok(ya);
      const t = setTimeout(() => mal(new Error(`WebSocket: no llegó el mensaje esperado en ${ms} ms`)), ms);
      esperando.push({ pred, ok: (m) => (clearTimeout(t), ok(m)) });
    });
  await esperar((m) => m.canal === 'connected');
  return { ws, mensajes, esperar, cerrar: () => ws.close() };
}

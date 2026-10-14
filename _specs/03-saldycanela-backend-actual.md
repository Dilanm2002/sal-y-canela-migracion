# 03 — Inventario funcional del backend actual de Sal y Canela (Fastify + TS)

> Fuente leída completa: `migracion/server/` (`src/**`, `scripts/*.mjs`, `tests/helpers.ts`, `package.json`, `Dockerfile`, `.env.example`, `tsconfig.json`, `vitest.config.ts`) y `sql/BASE-DATOS-COMPLETA.sql`.
> Objetivo: portar este backend a NestJS 11 (estructura DescubreEC) **sin perder ningún comportamiento**. El modelo de datos NO cambia: toda consulta debe seguir funcionando contra `BASE-DATOS-COMPLETA.sql` tal cual (producción).
> Convención de este documento: "LITERAL" = copiar tal cual (SQL/código); "CONTRATO" = forma exacta de request/response que el frontend ya consume.

---

## 0. Resumen ejecutivo

- Prefijo global de rutas: **`/api/v1`** (todas excepto `GET /health`).
- 10 "módulos": `auth`, `pedidos`, `caja`, `catalogo`, `empleados` (incluye asistencia, RRHH, nómina, clientes), `mensajes`, `reportes`, `push` (incluye llamado a mesero), `recetas`, `realtime` (WebSocket).
- 2 servicios transversales: `EmailService` (Resend) y `PushService` (web-push + hub WS).
- Acceso a datos: `pg` directo (sin ORM), helpers `one/many/exec/tx` sobre un `pg.Pool`. **No** usa RLS; el control de acceso vive en guards por *scope*.
- Auth: bcryptjs (10 rounds, compatible con `crypt(...gen_salt('bf'))` de producción), JWT HS (`@fastify/jwt`) de 12h, cada JWT = una fila en `sesion_jwt` (jti = `ses_id`, se guarda `sha256(token)`), roles/scope **recalculados desde la BD en cada request**.
- Errores: `@fastify/sensible` → `app.httpErrors.badRequest|unauthorized|forbidden|notFound|conflict|tooManyRequests(msg)` produce JSON `{ statusCode, error, message }`. Los guards responden manualmente `{ error: '<mensaje>' }` (OJO: dos formas distintas de error, ver §11).
- No existe validación de DTOs (todo `req.body as any`). En NestJS conviene añadir `class-validator` respetando exactamente los mismos nombres de campo.

---

## 1. Dependencias, scripts, Docker, tsconfig

### package.json (LITERAL relevante)
```json
{
  "name": "sal-y-canela-server", "version": "0.1.0", "type": "module", "private": true,
  "scripts": { "dev": "tsx watch src/app.ts", "import:backup": "node scripts/import-backup.mjs", "test": "vitest run" },
  "dependencies": {
    "@fastify/cookie": "^11.1.3", "@fastify/cors": "^11.3.1", "@fastify/jwt": "^10.2.4",
    "@fastify/rate-limit": "^11.2.1", "@fastify/sensible": "^6.0.7", "@fastify/websocket": "^11.3.4",
    "bcryptjs": "^3.0.3", "fastify": "^5.12.5", "pg": "^8.23.1", "resend": "^6.32.1",
    "web-push": "^3.6.7", "xlsx-js-style": "^1.2.0"
  },
  "devDependencies": { "@types/node": "^26.6.5", "@types/pg": "^8.23.1", "@types/web-push": "^3.6.4", "tsx": "^4.23.15", "vitest": "^5.0.3" }
}
```
Dependencias de negocio a conservar en NestJS: `bcryptjs`, `pg`, `resend`, `web-push`, `xlsx-js-style`. (`@fastify/cookie` está instalado pero NO se usa.) `ws` se usa en `smoke-ws.mjs` (viene transitivo de @fastify/websocket).

### Dockerfile (actual)
`node:22-alpine`, `npm ci --omit=dev`, `npm i -g tsx`, `EXPOSE 3001`, `CMD ["tsx","src/app.ts"]`, `ENV NODE_ENV=production`. En NestJS: build con `nest build` y `node dist/main.js`, mantener puerto **3001**.

### tsconfig
`target ES2022`, `module/moduleResolution NodeNext`, `strict`, `esModuleInterop`, `outDir dist`, `rootDir src`. Imports con sufijo `.js` (ESM).

### vitest.config.ts
`environment: 'node'`, `globals: false`, `testTimeout: 15000`, `hookTimeout: 15000`. Solo existe `tests/helpers.ts` (no hay archivos `*.test.ts` todavía).

### Variables de entorno (`.env.example` + uso real en código)
| Variable | Uso | Default en código |
|---|---|---|
| `DATABASE_URL` | `pg.Pool` | `postgres://postgres:salycanela_dev@localhost:5555/salycanela` |
| `JWT_SECRET` | firma JWT | `'dev-secret-cambiar-en-produccion-min-32-caracteres!!'`; si `NODE_ENV==='production'` y `length < 32` → `throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción.')` |
| `RESEND_API_KEY` | EmailService | sin default → error `'RESEND_API_KEY no configurada.'` al enviar |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | web-push | sin default → push "no configurado" (no falla el endpoint) |
| `VAPID_SUBJECT` | web-push | `'mailto:soporte@salycanela.lat'` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | validar login Google | sin default → 400 `'El inicio de sesión con Google no está configurado.'` |
| `PORT` | listen | `3001` (host `0.0.0.0`) |
| `NODE_ENV` | validación JWT_SECRET | — |

El `.env.example` recomienda portar la validación estricta de `env.validation.ts` de DescubreEC (ninguna var faltante ni con valor de ejemplo en producción). Generación sugerida: `JWT_SECRET` → `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`; VAPID → `npx web-push generate-vapid-keys`.

---

## 2. Bootstrap (`src/app.ts`)

```ts
export function buildApp() {
  const app = Fastify({ logger: true });
  app.register(sensible);
  app.register(cors, { origin: true });           // CORS abierto (refleja el Origin)
  app.register(rateLimit, { global: false });     // rate limit SOLO en rutas que lo declaran
  app.register(jwt, { secret: JWT_SECRET });
  app.register(websocket);
  // todas con { prefix: '/api/v1' }:
  // wsRoutes, authRoutes, pedidosRoutes, cajaRoutes, catalogoRoutes, empleadosRoutes,
  // mensajesRoutes, reportesRoutes, pushRoutes, recetasRoutes
  app.get('/health', async () => ({ ok: true, ts: new Date().toISOString() }));
  return app;
}
```
- `buildApp()` se exporta para tests (`app.inject`). El arranque solo ocurre si el archivo es el entrypoint: `if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)` (bug real en Windows corregido 2026-10-09: no comparar con template string).
- `app.listen({ port: Number(process.env.PORT ?? 3001), host: '0.0.0.0' })`, error → `process.exit(1)`.
- Equivalente NestJS: `app.setGlobalPrefix('api/v1', { exclude: ['health'] })`, `enableCors({ origin: true })`, `ThrottlerModule` sin guard global (o con `@SkipThrottle` por defecto y `@Throttle` en las rutas listadas en §4), adaptador WS (`@nestjs/platform-ws` / `WsAdapter`) en path `/api/v1/ws`. **Exportar una factoría `createApp()`** para que los smoke tests puedan seguir haciendo inject/listen.

---

## 3. Base de datos (`src/db/pool.ts`) — LITERAL

```ts
import pg from 'pg';
// columnas `date` como texto 'YYYY-MM-DD' (no Date JS): evita el corrimiento de día por UTC-5 (America/Guayaquil). OID 1082 = date.
pg.types.setTypeParser(1082, (v) => v);

const connectionString =
  process.env.DATABASE_URL ?? 'postgres://postgres:salycanela_dev@localhost:5555/salycanela';
// Neon exige TLS; en local (Docker) no hay certificado que validar.
const ssl = connectionString.includes('neon.tech') ? { rejectUnauthorized: false } : undefined;

export const pool = new pg.Pool({ connectionString, ssl });

export async function one<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  const { rows } = await pool.query(sql, params); return (rows[0] as T) ?? null;
}
export async function many<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const { rows } = await pool.query(sql, params); return rows as T[];
}
export async function exec(sql: string, params: any[] = []): Promise<void> { await pool.query(sql, params); }
/** Transacción todo-o-nada */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const r = await fn(client); await client.query('COMMIT'); return r; }
  catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}
```
Notas obligatorias para el port:
- El `setTypeParser(1082)` debe ejecutarse **una vez antes de crear el pool** (en NestJS: en el `DatabaseModule`/provider del pool, a nivel de módulo).
- `numeric` llega como **string** (default de pg) → el frontend actual recibe `"12.50"` para montos. Mantener (no añadir parser de numeric) para no cambiar contrato. `count(*)::int` llega como number; `count(*)` sin cast llega como string (ej. `pedidos_total` en `/customers`).
- `timestamptz` llega como `Date` → serializa a ISO UTC.
- Exponer el pool como provider inyectable (`DATABASE_POOL`) + un `DatabaseService` con `one/many/exec/tx` idénticos.

### Generación de IDs (función SQL existente, NO reimplementar en JS)
```sql
CREATE OR REPLACE FUNCTION gen_prefijo(p_seq text, p_pref text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v bigint;
BEGIN
  v := nextval(p_seq);
  IF v < 1000000000 THEN RETURN p_pref || lpad(v::text, 9, '0'); END IF;
  RETURN p_pref || v::text;
END; $$;

CREATE OR REPLACE FUNCTION gen_fact_numero() RETURNS text LANGUAGE plpgsql AS $$
DECLARE v bigint := nextval('seq_fact_numero');
BEGIN RETURN 'FACT-' || lpad(GREATEST(v, 1)::text, 6, '0'); END; $$;
```
Helper TS usado en pedidos (dentro de transacción):
```ts
async function genId(c: pg.PoolClient, seq: string, prefijo: string): Promise<string> {
  const { rows } = await c.query<{ gen_prefijo: string }>('SELECT gen_prefijo($1, $2)', [seq, prefijo]);
  return rows[0].gen_prefijo;
}
```
Pares (seq, prefijo) usados: `('seq_ped','ped')`, `('seq_detped','detped')`, `('seq_excl','excl')`, `('seq_fact','fact')`, `('seq_gast','gast')`, `('seq_emp','emp')`, `('seq_cat','cat')`, `('seq_plat','plat')`, `('seq_prod','prod')`. Las tablas con PK uuid (`asistencias`, `adelantos_empleado`, `saldos_pendientes_empleado`, `pagos_empleado`, `det_opciones_elegidas`, `recetas`, `receta_secciones`, `receta_ingredientes`, `push_subscripciones`, `cierres_caja`, `categorias_gasto`) usan su DEFAULT `gen_random_uuid()`. `usuarios.usu_id` usa su DEFAULT `gen_prefijo('seq_usu','usu')` (el INSERT no lo pasa). `usuario_rol.usrol_id` se genera en el INSERT con `'usrol' || substr(md5(random()::text), 1, 12)` (variante `md5(random()::text || $1)` en empleados).

Recordatorio de incidente (memoria del proyecto, 2026-09-03): los IDs **no** deben truncarse; siempre `gen_prefijo` (9 dígitos, sin truncar).

---

## 4. Auth

### 4.1 `scopes.ts` — LITERAL (portar igual a `src/common/auth/scopes.ts` o equivalente)
```ts
export enum Rol {
  ADMINISTRADOR = 'administrador', CAJERO = 'cajero', MESERO = 'mesero', COCINERO = 'cocinero', USUARIO = 'usuario',
}

export const SCOPES = {
  CATALOGO_LEER: 'catalogo:leer',
  CATALOGO_ESCRIBIR: 'catalogo:escribir',
  PEDIDOS_LEER: 'pedidos:leer',
  PEDIDOS_CREAR: 'pedidos:crear',
  PEDIDOS_COBRAR: 'pedidos:cobrar',
  PEDIDOS_ANULAR: 'pedidos:anular',
  PEDIDOS_GESTIONAR: 'pedidos:gestionar', // estados cocina/bar, prioridad
  CAJA_GESTIONAR: 'caja:gestionar', // gastos, cierre, resumen
  EMPLEADOS_LEER: 'empleados:leer',
  EMPLEADOS_GESTIONAR: 'empleados:gestionar',
  RRHH_GESTIONAR: 'rrhh:gestionar',
  MENSAJES_LEER: 'mensajes:leer',
  ASISTENCIA_PROPIA: 'asistencia:propia',
  ADMIN: 'admin:full',
} as const;

export type Scope = (typeof SCOPES)[keyof typeof SCOPES];

/** cocinero es EXCLUSIVO (no se combina con cajero/mesero); los demás roles pueden coexistir. */
export const SCOPES_POR_ROL: Record<Rol, Scope[]> = {
  [Rol.USUARIO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_CREAR],
  [Rol.MESERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.ASISTENCIA_PROPIA],
  [Rol.COCINERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_GESTIONAR, SCOPES.ASISTENCIA_PROPIA],
  [Rol.CAJERO]: [
    SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR, SCOPES.PEDIDOS_ANULAR,
    SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER, SCOPES.MENSAJES_LEER, SCOPES.ASISTENCIA_PROPIA,
  ],
  [Rol.ADMINISTRADOR]: [
    SCOPES.CATALOGO_LEER, SCOPES.CATALOGO_ESCRIBIR, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR,
    SCOPES.PEDIDOS_ANULAR, SCOPES.PEDIDOS_GESTIONAR, SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER,
    SCOPES.EMPLEADOS_GESTIONAR, SCOPES.RRHH_GESTIONAR, SCOPES.MENSAJES_LEER, SCOPES.ADMIN,
  ],
};

const PRIORIDAD: Rol[] = [Rol.ADMINISTRADOR, Rol.CAJERO, Rol.COCINERO, Rol.MESERO, Rol.USUARIO];
export const rolPrincipal = (roles: string[]): Rol => PRIORIDAD.find((r) => roles.includes(r)) ?? Rol.USUARIO;
export const esRolValido = (r: string): r is Rol => Object.values(Rol).includes(r as Rol);
export const scopesDe = (rol: Rol): Scope[] => SCOPES_POR_ROL[rol] ?? SCOPES_POR_ROL[Rol.USUARIO];

export interface AuthUser {
  sub: string;            // usu_id
  nombre: string;
  email: string | null;
  roles: Rol[];           // todos los asignados (multi-rol)
  rolActivo: Rol;         // con el que opera la sesión (cambia con /auth/switch-role)
  scope: Scope[];
  jti?: string;           // ses_id en sesion_jwt
}
export const tieneScope = (u: AuthUser, s: Scope) => u.scope.includes(s);
```
Seeds de roles (BD): `rol001 administrador`, `rol002 cajero`, `rol003 mesero`, `rol004 usuario`, `rol005 cocinero`. Métodos de pago: `met001 Efectivo`, `met002 Tarjeta de crédito`, `met003 Tarjeta de débito`, `met004 Transferencia`.

Matriz efectiva (scope → roles): catalogo:leer (todos) · catalogo:escribir (admin) · pedidos:leer (mesero, cocinero, cajero, admin) · pedidos:crear (usuario, mesero, cajero, admin) · pedidos:cobrar / pedidos:anular / caja:gestionar / empleados:leer / mensajes:leer (cajero, admin) · pedidos:gestionar (cocinero, admin) · empleados:gestionar / rrhh:gestionar / admin:full (admin) · asistencia:propia (mesero, cocinero, cajero; **admin NO lo tiene**).

### 4.2 Sesiones (`session.service.ts`) — LITERAL
```ts
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const DURACION_SESION_MS = 12 * 60 * 60 * 1000; // 12h
export const duracionSesionMs = () => DURACION_SESION_MS;

export async function crearSesion(sesId, usuId, token, expiraEn: Date, ip?, userAgent?) {
  await exec(`INSERT INTO sesion_jwt (ses_id, usu_id, token_hash, ip, user_agent, expira_en)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sesId, usuId, hashToken(token), ip ?? null, userAgent?.slice(0, 255) ?? null, expiraEn]);
}
export async function revocarSesion(sesId: string) {
  await exec('UPDATE sesion_jwt SET revocada = true WHERE ses_id = $1', [sesId]);
}
/** Cambiar contraseña o inhabilitar cuenta: cierra sus demás sesiones. */
export async function revocarSesionesDeUsuario(usuId: string, excepto?: string) {
  await exec('UPDATE sesion_jwt SET revocada = true WHERE usu_id = $1 AND ses_id IS DISTINCT FROM $2', [usuId, excepto ?? null]);
}
export async function resolverSesion(payload: AuthUser): Promise<AuthUser | null> {
  if (!payload.jti || !payload.sub) return null;
  const estado = await one<{ revocada: boolean; expira_en: string; usu_activo: boolean }>(
    `SELECT s.revocada, s.expira_en, u.usu_activo
       FROM sesion_jwt s JOIN usuarios u ON u.usu_id = s.usu_id
      WHERE s.ses_id = $1 AND s.usu_id = $2`, [payload.jti, payload.sub]);
  if (!estado || estado.revocada || new Date(estado.expira_en) <= new Date() || !estado.usu_activo) return null;
  const roles = await rolesDe(payload.sub);
  if (!roles.length) return null;
  const activo = rolPrincipal(roles);
  return { ...payload, roles, rolActivo: activo, scope: scopesDe(activo) };
}
export async function rolesDe(usuId: string): Promise<Rol[]> {
  const rows = await many<{ rol_nombre: string }>(
    `SELECT r.rol_nombre FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id WHERE ur.usu_id = $1`, [usuId]);
  return rows.map((r) => r.rol_nombre as Rol);
}
```
**Comportamiento a preservar (y bug conocido):** `resolverSesion` recalcula `rolActivo = rolPrincipal(roles)` en cada request, **ignorando el `rolActivo` del token**. Consecuencia: tras `/auth/switch-role` (p.ej. admin → mesero) el JWT nuevo dice `rolActivo: mesero`, pero en cada request el guard vuelve a darle los scopes de admin. El frontend usa `usuario.rolActivo` de la respuesta de switch-role para decidir la vista. Al portar: decidir explícitamente; recomendación = respetar `payload.rolActivo` **si sigue estando en `roles`** (si no, `rolPrincipal(roles)`). Documentar la decisión.

Tabla `sesion_jwt` (ya existe en prod): `ses_id text PK, usu_id text NOT NULL FK usuarios ON DELETE CASCADE, token_hash text NOT NULL, ip text, user_agent text, revocada boolean NOT NULL DEFAULT false, expira_en timestamptz NOT NULL, creada_en timestamptz NOT NULL DEFAULT now()`. Índices: `ix_sesion_jwt_usuario(usu_id)`, `ix_sesion_jwt_hash(token_hash)`, `ix_sesion_jwt_expira(expira_en)`. (La BD también trae las RPC equivalentes `api_crear_sesion_jwt`, `api_resolver_sesion_jwt`, `api_revocar_sesion_jwt`, `api_revocar_sesiones_usuario`, que el backend NO usa: hace SQL directo.) La tabla legada `sesiones_staff` sigue existiendo para el sistema estático actual; el backend nuevo no la toca.

### 4.3 Guards (`auth.guard.ts`) — CONTRATO
`requireAuth(requiredScope?: Scope)`:
1. Sin header `Authorization: Bearer ...` → **401** `{ error: 'Debes iniciar sesión para realizar esta acción.' }`
2. `jwt.verify` falla (firma/expirado) → **401** `{ error: 'Tu sesión expiró. Vuelve a iniciar sesión.' }`
3. `resolverSesion` → null → **401** `{ error: 'Tu cuenta ya no está activa o la sesión fue cerrada.' }`
4. Falta scope → **403** `{ error: \`No tienes permisos suficientes (requiere: ${requiredScope}).\` }`
5. OK → `req.user = user`.

`optionalAuth(req)`: sin Bearer → sigue como invitado (`req.user` undefined). Con Bearer: `verify` + `resolverSesion`; cualquier fallo → **invitado silencioso** (no 401).

En NestJS: `JwtAuthGuard` + decorador `@RequireScope(SCOPES.X)` (metadata) + `OptionalJwtAuthGuard` + `@CurrentUser()`; mismas respuestas (lanzar `UnauthorizedException`/`ForbiddenException` con esos mensajes y un filtro que emita `{ error }` si se quiere preservar la forma exacta).

### 4.4 Endpoints de auth (`/api/v1/auth/*`)
`ctx = { ip: req.ip, userAgent: req.headers['user-agent'] }` en todos los que emiten token.

Respuesta común de emisión de token (`emitirToken`) — CONTRATO:
```json
{ "token": "<jwt>", "expiraEn": "<ISO>", "usuario": UsuarioPublico }
```
`UsuarioPublico = { id, usuario, nombre, apellido (''-fallback), email|null, telefono|null, activo, roles: Rol[], rolActivo: Rol, scope: string[] }` construido con:
```sql
SELECT usu_id, usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_activo FROM usuarios WHERE usu_id = $1
```
+ `rolesDe(usu_id)`; `rolActivo = rolPrincipal(roles)`; `scope = scopesDe(rolActivo)`.
Payload JWT: `{ sub, nombre, email, roles, rolActivo, scope, jti: randomUUID() }`, `expiresIn: '12h'`; `expiraEn = now + 12h`; `crearSesion(jti, usu_id, token, expiraEn, ip, ua)`.

| Método | Ruta | Guard | Rate limit | Body | Respuesta |
|---|---|---|---|---|---|
| POST | `/auth/register` | público | **5 / 1 hour** | `{ usuario, email?, nombre, apellido?, telefono?, password }` | token+usuario |
| POST | `/auth/login` | público | **5 / 1 minute** | `{ usuario, password }` (`usuario` acepta usuario o email) | token+usuario |
| POST | `/auth/google` | público | **10 / 1 minute** | `{ access_token }` | token+usuario |
| POST | `/auth/logout` | requireAuth() | — | — | **204** |
| GET | `/auth/me` | requireAuth() | — | — | `UsuarioPublico` |
| POST | `/auth/switch-role` | requireAuth() | — | `{ rol }` | token+usuario (con rolActivo/scope del rol pedido) |
| POST | `/auth/change-password` | requireAuth() | **5 / 1 minute** | `{ actual, nueva }` | **204** |

Reglas:
- **register**: `password.length < 4` → 400 `'La contraseña debe tener al menos 4 caracteres.'`; `SELECT 1 FROM usuarios WHERE usu_usuario = $1` → 409 `'El nombre de usuario ya existe.'`; si email: `SELECT 1 FROM usuarios WHERE lower(usu_email) = lower($1)` → 409 `'El correo ya está registrado.'`. Hash `bcrypt.hash(password, 10)`. Transacción:
  ```sql
  INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
  VALUES ($1, $2, $3, $4, $5, $6) RETURNING usu_id;           -- apellido ?? '', email ?? null, telefono ?? null
  INSERT INTO usuario_rol (usrol_id, usu_id, rol_id)
  SELECT 'usrol' || substr(md5(random()::text), 1, 12), $1, rol_id FROM roles WHERE rol_nombre = 'usuario';
  ```
- **login** (no enumeración de cuentas):
  ```sql
  SELECT usu_id, usu_password, usu_activo FROM usuarios WHERE usu_usuario = $1 OR lower(usu_email) = lower($1)
  ```
  no existe **o** `!bcrypt.compare` → 401 `'Usuario o contraseña incorrectos.'` (mismo mensaje en ambos casos). Inactivo (tras contraseña correcta) → 403 `'Tu cuenta está desactivada. Contacta al administrador.'`. Los hashes `$2a$` de pgcrypto son compatibles con bcryptjs. No actualiza `usu_ultimo_login` (el legacy sí; opcional añadirlo, columna existe).
- **google**: `SUPABASE_URL` (sin `/` final) y `SUPABASE_SERVICE_ROLE_KEY` obligatorios (si no → 400). `fetch(\`${url}/auth/v1/user\`, { headers: { apikey: key, Authorization: \`Bearer ${accessToken}\` }, signal: AbortSignal.timeout(8000) })`; respuesta no-ok o excepción → null. Válido solo si `g && email && g.email_confirmed_at && proveedores.includes('google')` donde `proveedores = g.app_metadata.providers ?? [g.app_metadata.provider]` y `email = g.email.trim().toLowerCase()`; si no → 401 `'No se pudo validar tu cuenta de Google. Intenta de nuevo.'`. Busca `SELECT usu_id, usu_activo FROM usuarios WHERE lower(usu_email) = $1`; si inactivo → 403 (mismo mensaje de desactivada); si no existe crea: `usu_usuario = email.split('@')[0] + '_' + randomUUID().slice(0,6)`, `usu_nombre = user_metadata.full_name || user_metadata.name || email.split('@')[0]`, password = bcrypt de `randomUUID()+randomUUID()`, rol `usuario` (mismo INSERT de usuario_rol). (Según memoria del proyecto, Google OAuth tiene costo-beneficio negativo; portar igual pero puede quedar deshabilitado.)
- **logout**: `revocarSesion(user.jti)`.
- **me**: fila del usuario; si no existe o inactivo → 401 `'Tu sesión ya no es válida.'`.
- **switch-role**: `!esRolValido(rol) || !user.roles.includes(rol)` → 400 `'No tienes ese rol asignado.'`. Revoca la sesión actual (`revocarSesion(user.jti)`), emite JWT nuevo con `rolActivo: rol`, `scope: scopesDe(rol)`, nueva fila sesion_jwt; responde `{ token, expiraEn, usuario: { ...pub, rolActivo: rol, scope: scopesDe(rol) } }`.
- **change-password**: `SELECT usu_password FROM usuarios WHERE usu_id = $1`; `!compare(actual)` → 400 `'La contraseña actual no es correcta.'`; `nueva.length < 4` → 400 (mensaje de 4 caracteres); `UPDATE usuarios SET usu_password = $1 WHERE usu_id = $2` (bcrypt 10); `revocarSesionesDeUsuario(user.sub, user.jti)` (deja viva la actual).

---

## 5. Pedidos (`/api/v1/pedidos*`) — núcleo de negocio

Estados (`CHECK`): `pendiente | en_proceso | cobrado | anulado`. `ped_nombre_invitado` con prefijo `'PL:'` = para llevar. IVA siempre 0 (RIMPE): `ped_total = ped_subtotal`.

| Método | Ruta | Guard | Rate limit |
|---|---|---|---|
| POST | `/pedidos` | **optionalAuth** (invitado permitido) | **10 / 5 minutes** |
| GET | `/pedidos/activos` | `pedidos:leer` | — |
| POST | `/pedidos/:id/cobrar` | `pedidos:cobrar` | — |
| POST | `/pedidos/:id/dividir` | `pedidos:crear` | — |
| POST | `/pedidos/:id/anular` | `pedidos:anular` | — |
| POST | `/pedidos/:id/email-receipt` | `caja:gestionar` | — |

### 5.1 POST `/pedidos` — crear
Body:
```ts
{ mesId?: string; nombreInvitado?: string; paraLlevar?: boolean;
  items: { plat_id: string; cantidad: number; para_llevar?: boolean;
           exclusiones?: string[];   // ing_id[]
           opciones?: { grupo_nombre: string; opcion_nombre: string; grupo_id?: string; opcion_id?: string }[] }[] }
```
Reglas: `items` vacío → 400 `'El pedido debe tener al menos un ítem.'`; sin usuario y sin `nombreInvitado.trim()` → 400 `'Como invitado, indica un nombre para identificar tu pedido.'`; `cantidad <= 0` → 400 `'Cantidad inválida.'`; plato inexistente/inactivo → 400 `` `El plato ${plat_id} no existe o está inactivo.` ``. Precio SIEMPRE del servidor. **No descuenta stock** (igual que `api_crear_pedido`).
Transacción (LITERAL):
```sql
-- pedId = gen_prefijo('seq_ped','ped')
INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total, ped_para_llevar, ped_creado_rol)
VALUES ($1, $2, $3, $4, 'pendiente', 0, 0, 0, $5, $6)
-- params: pedId, mesId ?? null, user?.sub ?? null, nombreInvitado ?? null, paraLlevar ?? false, user?.rolActivo ?? 'invitado'

-- por ítem:
SELECT plat_precio FROM platos WHERE plat_id = $1 AND plat_activo
-- subtotal = Math.round(cantidad * precio * 100) / 100 ; detpedId = gen_prefijo('seq_detped','detped')
INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
VALUES ($1, $2, $3, $4, $5, $6, $7)
-- por exclusión: exclId = gen_prefijo('seq_excl','excl')
INSERT INTO det_exclusiones (excl_id, detped_id, ing_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING
-- por opción (se salta si falta grupo_nombre u opcion_nombre):
INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre) VALUES ($1,$2,$3,$4,$5)

-- recalcularTotales(c, pedId):
UPDATE pedidos p SET ped_subtotal = COALESCE(t.sub,0), ped_total = COALESCE(t.sub,0)
FROM (SELECT sum(detped_subtotal) AS sub FROM detalle_pedidos WHERE ped_id = $1) t
WHERE p.ped_id = $1
SELECT ped_subtotal, ped_total FROM pedidos WHERE ped_id = $1
```
Respuesta: `{ pedId, ped_subtotal, ped_total }` (montos string). Después del COMMIT: `difundir('orders:changed', { pedId, tipo: 'creado' })`.
Trigger BD `t_historial_pedido` inserta en `historial_pedido` automáticamente (INSERT y cambios de `ped_estado`); triggers `t_audit_*` escriben `audit_log`. No replicar en código.

### 5.2 GET `/pedidos/activos` — LITERAL
```sql
SELECT p.ped_id, p.mes_id, p.ped_nombre_invitado, p.ped_estado, p.ped_fecha, p.ped_hora,
       p.ped_subtotal, p.ped_total, p.ped_para_llevar, p.ped_prioridad, p.ped_creado_rol,
       COALESCE(jsonb_agg(jsonb_build_object(
         'detped_id', d.detped_id, 'plat_nombre', coalesce(pl.plat_nombre,'Ítem'),
         'cantidad', d.detped_cantidad, 'para_llevar', d.detped_para_llevar
       )) FILTER (WHERE d.detped_id IS NOT NULL), '[]'::jsonb) AS items
FROM pedidos p
LEFT JOIN detalle_pedidos d ON d.ped_id = p.ped_id
LEFT JOIN platos pl ON pl.plat_id = d.plat_id
WHERE p.ped_estado IN ('pendiente','en_proceso')
GROUP BY p.ped_id
ORDER BY p.ped_prioridad DESC, p.ped_created_at ASC
```
(No incluye exclusiones/opciones; la vista `v_pedidos_cocina` sí incluye `exclusiones` por línea — útil para la pantalla de cocina si se necesita.)

### 5.3 POST `/pedidos/:id/cobrar` — cobro atómico con FOR UPDATE + pago mixto
Body: `{ metodoId?: string; monto?: number; cambio?: number; email?: string; pagos?: { metodo_id: string; monto: number; cambio?: number }[] }`
LITERAL (todo en `tx`):
```ts
const { rows: pedRows } = await c.query('SELECT * FROM pedidos WHERE ped_id = $1 FOR UPDATE', [pedId]);
const ped = pedRows[0];
if (!ped) throw notFound('Pedido no encontrado.');
if (!['pendiente', 'en_proceso'].includes(ped.ped_estado)) throw conflict('El pedido ya fue cobrado o anulado.');

const factId = await genId(c, 'seq_fact', 'fact');
const factNumero = (await c.query('SELECT gen_fact_numero()')).rows[0].gen_fact_numero;   // 'FACT-000123'

await c.query(`INSERT INTO facturas (fact_id, ped_id, usu_id, fact_numero, fact_subtotal, fact_iva, fact_total, fact_estado, fact_email)
   VALUES ($1,$2,$3,$4,$5,$6,$7,'emitida',$8)`,
  [factId, ped.ped_id, ped.usu_id, factNumero, ped.ped_subtotal, ped.ped_iva, ped.ped_total, body.email ?? null]);

await c.query(`INSERT INTO detalle_facturas (fact_id, plat_id, detfact_descripcion, detfact_cantidad, detfact_precio_unit, detfact_subtotal)
   SELECT $1, d.plat_id,
          COALESCE(p.plat_nombre,'Ítem') || CASE WHEN d.detped_para_llevar THEN ' (Para Llevar)' ELSE '' END,
          d.detped_cantidad, d.detped_precio_unit, d.detped_subtotal
   FROM detalle_pedidos d LEFT JOIN platos p ON p.plat_id = d.plat_id
   WHERE d.ped_id = $2`, [factId, pedId]);

if (body.pagos?.length) {                         // PAGO MIXTO
  const sumaNeta = body.pagos.reduce((s, p) => s + p.monto - (p.cambio ?? 0), 0);
  if (Math.round(sumaNeta * 100) !== Math.round(Number(ped.ped_total) * 100)) {
    throw badRequest(`La suma de los pagos (${sumaNeta.toFixed(2)}) no coincide con el total del pedido (${ped.ped_total}).`);
  }
  for (const p of body.pagos)
    await c.query('INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio) VALUES ($1,$2,$3,$4)', [factId, p.metodo_id, p.monto, p.cambio ?? 0]);
} else {                                          // PAGO SIMPLE
  const monto = body.monto ?? Number(ped.ped_total);
  await c.query('INSERT INTO pagos (fact_id, metodo_id, pago_monto, pago_cambio) VALUES ($1,$2,$3,$4)',
    [factId, body.metodoId ?? 'met001', monto, body.cambio ?? 0]);
}
await c.query(`UPDATE pedidos SET ped_estado = 'cobrado', ped_cobrado_en = now(), ped_cobrado_por = $1 WHERE ped_id = $2`, [user.sub, pedId]);
return { factId, factNumero };
```
Respuesta: `{ factId, factNumero }`. Post-commit: `difundir('orders:changed', { pedId, tipo: 'cobrado' })`.
Notas: el pago simple NO valida monto ≥ total (igual que la RPC original). La validación de suma del pago mixto es una mejora del backend (la RPC original no la tenía): conservarla. `fact_estado='emitida'`. `pago_monto - pago_cambio` = neto que usan reportes y cierre de caja.

### 5.4 POST `/pedidos/:id/dividir`
Body: `{ items: { detpedId: string; cantidad: number }[] }` (camelCase `detpedId`; la RPC SQL usaba `detped_id`).
LITERAL (en `tx`):
```ts
const ped = (await c.query('SELECT * FROM pedidos WHERE ped_id = $1 FOR UPDATE', [pedId])).rows[0];
if (!ped || ped.ped_estado !== 'pendiente') throw conflict('Pedido no disponible para dividir.');
const nuevoId = await genId(c, 'seq_ped', 'ped');
await c.query(`INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total, ped_para_llevar, ped_creado_rol, ped_prioridad)
   VALUES ($1,$2,$3,$4,'pendiente',0,0,0,$5,$6,$7)`,
  [nuevoId, ped.mes_id, ped.usu_id, ped.ped_nombre_invitado, ped.ped_para_llevar, ped.ped_creado_rol, ped.ped_prioridad]);
for (const item of items) {
  const linea = (await c.query('SELECT * FROM detalle_pedidos WHERE detped_id = $1 AND ped_id = $2 FOR UPDATE', [item.detpedId, pedId])).rows[0];
  if (!linea) continue;
  if (linea.detped_cantidad <= item.cantidad) {
    await c.query('UPDATE detalle_pedidos SET ped_id = $1 WHERE detped_id = $2', [nuevoId, linea.detped_id]);   // línea completa se mueve
  } else {                                                                                                      // parcial
    const nuevaLineaId = await genId(c, 'seq_detped', 'detped');
    const subtotal = Math.round(item.cantidad * Number(linea.detped_precio_unit) * 100) / 100;
    await c.query(`INSERT INTO detalle_pedidos (detped_id, ped_id, plat_id, detped_cantidad, detped_precio_unit, detped_subtotal, detped_para_llevar)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [nuevaLineaId, nuevoId, linea.plat_id, item.cantidad, linea.detped_precio_unit, subtotal, linea.detped_para_llevar]);
    await c.query(`INSERT INTO det_exclusiones (excl_id, detped_id, ing_id) SELECT gen_prefijo('seq_excl','excl'), $1, ing_id FROM det_exclusiones WHERE detped_id = $2`, [nuevaLineaId, linea.detped_id]);
    await c.query(`INSERT INTO det_opciones_elegidas (detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre) SELECT $1, grupo_id, grupo_nombre, opcion_id, opcion_nombre FROM det_opciones_elegidas WHERE detped_id = $2`, [nuevaLineaId, linea.detped_id]);
    const restante = linea.detped_cantidad - item.cantidad;
    const subtotalRestante = Math.round(restante * Number(linea.detped_precio_unit) * 100) / 100;
    await c.query('UPDATE detalle_pedidos SET detped_cantidad = $1, detped_subtotal = $2 WHERE detped_id = $3', [restante, subtotalRestante, linea.detped_id]);
  }
}
await recalcularTotales(c, pedId); await recalcularTotales(c, nuevoId);
return { pedIdOriginal: pedId, pedIdNuevo: nuevoId };
```
Post-commit: `difundir('orders:changed', { pedId, tipo: 'dividido', nuevoId })`. Caso borde: si se mueven TODAS las líneas, el original queda con total 0 y sin líneas (igual que la RPC).

### 5.5 POST `/pedidos/:id/anular` — con reposición de stock
Body: `{ motivo?: string }`. Respuesta `{ ok: true }`.
LITERAL (en `tx`):
```sql
SELECT ped_estado FROM pedidos WHERE ped_id = $1 FOR UPDATE
-- no existe → 404 'Pedido no encontrado.' ; 'cobrado' → 409 'No se puede anular un pedido ya cobrado.' ; 'anulado' → 409 'El pedido ya está anulado.'
UPDATE productos pr SET prod_stock = prod_stock + d.detped_cantidad
FROM detalle_pedidos d WHERE d.ped_id = $1 AND pr.plat_id = d.plat_id
UPDATE pedidos SET ped_estado='anulado', ped_anulado_en=now(), ped_anulado_por=$1, ped_motivo_anulacion=$2 WHERE ped_id=$3
```
Post-commit: `difundir('orders:changed', { pedId, tipo: 'anulado' })` y `difundir('stock:changed', { pedId })`.
Inconsistencia heredada (conservar salvo decisión): crear pedido NO descuenta stock pero anular SÍ repone (espejo exacto de `anular_pedido`). Si una línea tiene el mismo plato dos veces, el `UPDATE ... FROM` solo aplica una de ellas (semántica Postgres).

### 5.6 POST `/pedidos/:id/email-receipt` (reemplaza Edge Function `enviar-nota-venta`)
Body: `{ email, html, numNota? }`. Falta email o html → **400** `{ error: 'Faltan email o contenido.' }`. Llama `EmailService.enviarNotaVenta(email, html, numNota)`; cualquier excepción → **502** `{ error: e.message }`; ok → `{ ok: true }`. El `:id` NO se usa (el HTML lo arma el front).

---

## 6. Caja y gastos (`caja:gestionar` en todo)

| Método | Ruta | Body/Query | Respuesta |
|---|---|---|---|
| POST | `/gastos` | `{ descripcion, monto, fecha?, hora?, categoriaId?, metodoPago?: 'efectivo'|'transferencia'|'externo' }` | gasto creado |
| DELETE | `/gastos/:id` | — | 204 |
| GET | `/gastos` | `?desde&hasta` (opcionales) | lista |
| GET | `/gastos/categorias` | — | `[{ catgast_id, catgast_nombre }]` |
| GET | `/cash/summary` | `?fecha` (default `new Date().toISOString().slice(0,10)`) | `{ fecha, ventas, gastos }` |
| POST | `/cash/close` | `{ fecha, fondoInicial, efectivoContado, notas? }` | fila de `cierres_caja` |

- **registrarGasto**: `!descripcion?.trim() || !(monto > 0)` → 400 `'Descripción y monto son obligatorios.'`. `gastId = gen_prefijo('seq_gast','gast')`.
  ```sql
  INSERT INTO gastos (gast_id, usu_id, gast_descripcion, gast_monto, gast_fecha, gast_hora, gast_categoria_id, gast_metodo_pago)
  VALUES ($1,$2,$3,$4, COALESCE($5, CURRENT_DATE), COALESCE($6, LOCALTIME), $7, COALESCE($8,'efectivo'))
  ```
  Devuelve:
  ```sql
  SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora, g.gast_metodo_pago, c.catgast_nombre
  FROM gastos g LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id WHERE g.gast_id = $1
  ```
  y `difundir('expenses:changed', { gastId, tipo: 'creado' })`.
- **eliminarGasto**: `DELETE FROM gastos WHERE gast_id = $1` (no valida existencia) + `difundir('expenses:changed', { gastId, tipo: 'eliminado' })`.
- **listarGastos** (LITERAL):
  ```sql
  SELECT g.gast_id, g.gast_descripcion, g.gast_monto, g.gast_fecha, g.gast_hora, g.gast_metodo_pago,
         g.usu_id, c.catgast_nombre
  FROM gastos g LEFT JOIN categorias_gasto c ON c.catgast_id = g.gast_categoria_id
  WHERE g.gast_fecha BETWEEN COALESCE($1, CURRENT_DATE - 30) AND COALESCE($2, CURRENT_DATE)
  ORDER BY g.gast_fecha DESC, g.gast_hora DESC
  ```
- **categoriasGasto**: `SELECT catgast_id, catgast_nombre FROM categorias_gasto ORDER BY catgast_nombre`.
- **resumenDia** (LITERAL):
  ```sql
  SELECT count(DISTINCT f.fact_id)::int AS num_facturas, COALESCE(sum(f.fact_total),0) AS total,
         COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id='met001'),0) AS efectivo_neto,
         COALESCE(sum(pg.pago_monto - pg.pago_cambio) FILTER (WHERE pg.metodo_id='met004'),0) AS transferencia
  FROM facturas f LEFT JOIN pagos pg ON pg.fact_id = f.fact_id
  WHERE (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date = $1;

  SELECT COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='efectivo'),0) AS efectivo,
         COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='transferencia'),0) AS transferencia,
         COALESCE(sum(gast_monto) FILTER (WHERE gast_metodo_pago='externo'),0) AS externo,
         COALESCE(sum(gast_monto),0) AS total
  FROM gastos WHERE gast_fecha = $1;
  ```
  Respuesta `{ fecha, ventas: {num_facturas,total,efectivo_neto,transferencia}, gastos: {efectivo,transferencia,externo,total} }`. Ojo: `sum(f.fact_total)` con LEFT JOIN a pagos se **duplica** si una factura tiene pago mixto (bug heredado, igual en `v_ventas_diarias`). Tarjetas (met002/met003) no se desglosan aquí.
- **cerrarCaja** — esperado = fondo inicial + efectivo neto ventas del día − gastos en efectivo del día; upsert por fecha (LITERAL):
  ```sql
  SELECT COALESCE(sum(pg.pago_monto - pg.pago_cambio),0) AS v
  FROM pagos pg JOIN facturas f ON f.fact_id = pg.fact_id
  WHERE pg.metodo_id = 'met001' AND (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date = $1;

  SELECT COALESCE(sum(gast_monto),0) AS g FROM gastos WHERE gast_fecha = $1 AND gast_metodo_pago = 'efectivo';
  -- esperado = fondoInicial + v - g ; diferencia = efectivoContado - esperado  (en JS con Number())
  INSERT INTO cierres_caja (cierre_id, cierre_fecha, cierre_fondo_inicial, cierre_efectivo_ventas,
     cierre_gastos_caja, cierre_efectivo_esperado, cierre_efectivo_contado, cierre_diferencia, cierre_notas, cierre_usu_id)
  VALUES (gen_random_uuid(), $1,$2,$3,$4,$5,$6,$7,$8,$9)
  ON CONFLICT (cierre_fecha) DO UPDATE SET
     cierre_fondo_inicial=EXCLUDED.cierre_fondo_inicial, cierre_efectivo_ventas=EXCLUDED.cierre_efectivo_ventas,
     cierre_gastos_caja=EXCLUDED.cierre_gastos_caja, cierre_efectivo_esperado=EXCLUDED.cierre_efectivo_esperado,
     cierre_efectivo_contado=EXCLUDED.cierre_efectivo_contado, cierre_diferencia=EXCLUDED.cierre_diferencia,
     cierre_notas=EXCLUDED.cierre_notas, cierre_usu_id=EXCLUDED.cierre_usu_id;
  SELECT * FROM cierres_caja WHERE cierre_fecha = $1;
  ```
  `fondoInicial`/`efectivoContado` llegan con `Number(...)`; si faltan → `NaN` (sin validar; añadir validación en el port: requeridos y numéricos, `fecha` requerida YYYY-MM-DD).

---

## 7. Catálogo (lectura PÚBLICA; escritura `catalogo:escribir`)

| Método | Ruta | Guard | Body/Query | Respuesta |
|---|---|---|---|---|
| GET | `/categorias` | público | — | `SELECT cat_id, cat_nombre, cat_descripcion, cat_color FROM categorias ORDER BY cat_nombre` |
| POST | `/categorias` | catalogo:escribir | `{ nombre, color? }` | `SELECT * FROM categorias WHERE cat_id=$1` |
| GET | `/ingredientes` | público | — | `SELECT ing_id, ing_nombre, ing_descripcion, ing_es_alergeno FROM ingredientes ORDER BY ing_nombre` |
| GET | `/mesas` | público | — | `SELECT mes_id, mes_numero, mes_capacidad, mes_estado FROM mesas ORDER BY mes_numero` |
| PATCH | `/mesas/:id/estado` | **pedidos:crear** | `{ estado: 'libre'|'ocupada'|'reservada' }` | fila mesa (`RETURNING *`) |
| GET | `/platos` | público | — | ver SQL |
| GET | `/platos/:id/ingredientes` | público | — | ver SQL |
| POST | `/platos` | catalogo:escribir | ver DTO | `SELECT * FROM platos WHERE plat_id=$1` |
| PATCH | `/platos/:id` | catalogo:escribir | parcial | fila plato (`RETURNING *`) |
| DELETE | `/platos/:id` | catalogo:escribir | — | 204 (baja lógica) |
| PATCH | `/platos/:id/stock` | catalogo:escribir | `{ stock, disponible? }` | fila productos |
| GET | `/menu-dia` | público | `?fecha` (default hoy UTC) | fila `menu_dia` o `null` |
| PUT | `/menu-dia` | catalogo:escribir | `{ fecha, sopa?, platoFuerte?, ensalada?, jugo? }` | fila `menu_dia` |

Detalles:
- crearCategoria: `id = gen_prefijo('seq_cat','cat')`; `INSERT INTO categorias (cat_id, cat_nombre, cat_color) VALUES ($1,$2,$3)` con color default `'#7A5640'`. Sin validación de nombre (añadir).
- cambiarEstadoMesa: estado inválido → 400 `'Estado de mesa no válido.'`; `UPDATE mesas SET mes_estado = $1 WHERE mes_id = $2 RETURNING *`; no existe → 404 `'Mesa no encontrada.'`.
- platos (LITERAL):
  ```sql
  SELECT p.plat_id, p.cat_id, c.cat_nombre, p.plat_nombre, p.plat_descripcion, p.plat_precio, p.plat_imagen,
         p.plat_tag, p.plat_destacado, p.plat_activo, p.plat_permite_excluir,
         COALESCE(pr.prod_stock, 0) AS stock, COALESCE(pr.prod_disponible, true) AS disponible
  FROM platos p
  LEFT JOIN categorias c ON c.cat_id = p.cat_id
  LEFT JOIN productos pr ON pr.plat_id = p.plat_id
  WHERE p.plat_activo
  ORDER BY c.cat_nombre, p.plat_nombre
  ```
  (No devuelve grupos de opciones `plato_grupos_opciones`/`grupo_opciones`: el backend no tiene endpoint para ellos — ver §13.)
- ingredientesDePlato:
  ```sql
  SELECT i.ing_id, i.ing_nombre, pi.pi_descuento
  FROM plato_ingredientes pi JOIN ingredientes i ON i.ing_id = pi.ing_id
  WHERE pi.plat_id = $1 ORDER BY i.ing_nombre
  ```
- crearPlato DTO: `{ catId?, nombre, descripcion?, precio, imagen?, tag?, destacado?, permiteExcluir?, stockInicial? }`. `!nombre?.trim() || !(precio >= 0)` → 400 `'Nombre y precio son obligatorios.'`.
  ```sql
  INSERT INTO platos (plat_id, cat_id, plat_nombre, plat_descripcion, plat_precio, plat_imagen, plat_tag, plat_destacado, plat_permite_excluir)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)   -- catId??null, descripcion??null, imagen??'', tag??'', destacado??false, permiteExcluir??false
  INSERT INTO productos (prod_id, plat_id, prod_stock) VALUES ($1,$2,$3)   -- prodId=gen_prefijo('seq_prod','prod'), stockInicial??0
  ```
  No es transaccional (dos INSERT sueltos; en el port usar `tx`). Emite `products:changed { platId, tipo: 'creado' }`.
- actualizarPlato: campos opcionales `nombre→plat_nombre, descripcion→plat_descripcion, precio→plat_precio, imagen→plat_imagen, tag→plat_tag, destacado→plat_destacado, activo→plat_activo, permiteExcluir→plat_permite_excluir` (UPDATE dinámico con `$n`). Sin campos → devuelve la fila actual. No existe → 404 `'Plato no encontrado.'`. Emite `products:changed { platId, tipo: 'actualizado' }`. **No** permite cambiar `cat_id` (laguna; añadir `catId` en el port).
- eliminarPlato: `UPDATE platos SET plat_activo = false WHERE plat_id = $1 RETURNING plat_id`; no existe → 404. No emite evento (conviene emitir `products:changed`).
- ajustarStock: `UPDATE productos SET prod_stock = $1, prod_disponible = COALESCE($2, prod_disponible) WHERE plat_id = $3 RETURNING *`; no existe → 404 `'Producto no encontrado (¿el plato tiene fila en productos?).'`; emite `stock:changed { platId, stock, disponible }`. Trigger BD actualiza `prod_updated_at`.
- menuDia: `SELECT * FROM menu_dia WHERE mendia_fecha = $1`.
- guardarMenuDia (upsert por fecha, solo columnas *_texto):
  ```sql
  INSERT INTO menu_dia (mendia_fecha, mendia_sopa_texto, mendia_plato_fuerte_texto, mendia_ensalada_texto, mendia_jugo_texto)
  VALUES ($1,$2,$3,$4,$5)
  ON CONFLICT (mendia_fecha) DO UPDATE SET
    mendia_sopa_texto=EXCLUDED.mendia_sopa_texto, mendia_plato_fuerte_texto=EXCLUDED.mendia_plato_fuerte_texto,
    mendia_ensalada_texto=EXCLUDED.mendia_ensalada_texto, mendia_jugo_texto=EXCLUDED.mendia_jugo_texto
  ```
  Params: `fecha, sopa ?? null, platoFuerte ?? null, ensalada ?? null, jugo ?? null`.

---

## 8. Empleados, clientes, asistencia, RRHH y nómina

Guards: `leer = empleados:leer`, `gestionar = empleados:gestionar`, `rrhh = rrhh:gestionar`, `propia = asistencia:propia`.

| Método | Ruta | Guard | Body/Query |
|---|---|---|---|
| GET | `/employees` | leer | — |
| POST | `/employees` | gestionar | `{ usuario, password, nombre, apellido?, email?, telefono?, roles: string[], cargo?, fechaIngreso?, observaciones?, pagoDia? }` |
| PATCH | `/employees/:id` (emp_id) | gestionar | parcial `{ cargo?, observaciones?, pagoDia?, nombre?, apellido?, roles?, activo? }` |
| DELETE | `/employees/:id` | gestionar | — → 204 |
| GET | `/attendance/today` | propia | — |
| POST | `/attendance` | propia | — |
| GET | `/attendance` | rrhh | `?desde&hasta` (requeridos de hecho) |
| GET | `/employees/advances` | rrhh | — |
| POST | `/employees/:id/advances` (`:id` = **usu_id**) | rrhh | `{ monto, motivo? }` |
| GET | `/employees/pending-balances` | rrhh | — |
| POST | `/employees/:id/pending-balances` (usu_id) | rrhh | `{ monto, motivo? }` |
| GET | `/employees/:id/discounts` | rrhh | `?desde&hasta` (**`:id` se ignora**: lista de todos) |
| POST | `/employees/:id/payroll` (usu_id) | rrhh | ver nómina |
| GET | `/customers` | leer | — |

Nota de registro de rutas en NestJS: declarar `GET /employees/advances` y `/employees/pending-balances` **antes** de rutas con `:id` para que no colisionen.

### 8.1 listar empleados (administradores excluidos) — LITERAL
```sql
SELECT e.emp_id, e.usu_id, e.emp_cargo, e.emp_fecha_ingreso, e.emp_activo, e.emp_observaciones, e.emp_pago_dia,
       u.usu_nombre, u.usu_apellido, u.usu_email, u.usu_usuario, u.usu_telefono, u.usu_activo,
       COALESCE((SELECT array_agg(r.rol_nombre) FROM usuario_rol ur JOIN roles r ON r.rol_id=ur.rol_id WHERE ur.usu_id=u.usu_id), ARRAY[]::text[]) AS roles
FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id
WHERE NOT EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id=ur.rol_id WHERE ur.usu_id=u.usu_id AND r.rol_nombre='administrador')
ORDER BY u.usu_nombre, u.usu_apellido
```

### 8.2 crear empleado (en `tx`)
Validaciones idénticas a register (4 caracteres, usuario duplicado 409, email duplicado 409). Luego:
```sql
INSERT INTO usuarios (usu_usuario, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_password)
VALUES ($1,$2,$3,$4,$5,$6) RETURNING usu_id
-- por cada rol de (roles.length ? roles : ['cajero']):
INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text||$1),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2 ON CONFLICT DO NOTHING
SELECT gen_prefijo('seq_emp','emp')
INSERT INTO empleados (emp_id, usu_id, emp_cargo, emp_fecha_ingreso, emp_observaciones, emp_pago_dia) VALUES ($1,$2,$3,$4,$5,$6)
-- cargo??'', fechaIngreso??null, observaciones??'', pagoDia??null
```
Respuesta `{ empId, usuId }`. Roles se pasan por **nombre** (no rol_id). Regla de negocio documentada (no validada en código): cocinero es exclusivo → en el port validar que `cocinero` no se combine con `cajero`/`mesero` (400). Nota de coexistencia con el sistema estático: no se actualiza la columna legada `usuarios.usu_rol` (el legacy la usa en `verificar_login`); para no romper el sistema actual mientras convivan, el port puede setear `usu_rol` = rol principal (columna existente, no cambia el modelo).

### 8.3 actualizar empleado
- `SELECT usu_id FROM empleados WHERE emp_id = $1` → 404 `'Empleado no encontrado.'`.
- UPDATE dinámico en `empleados`: `cargo→emp_cargo, observaciones→emp_observaciones, pagoDia→emp_pago_dia`.
- UPDATE dinámico en `usuarios`: `nombre→usu_nombre, apellido→usu_apellido, activo→usu_activo`.
- Si `roles`: `DELETE FROM usuario_rol WHERE usu_id = $1` + INSERT por rol (mismo SQL sin ON CONFLICT). (No transaccional; usar `tx` en el port.)
- Si `activo === false`: `revocarSesionesDeUsuario(usuId)` + `sesionRevocada(usuId)` (WS `session:revoked`).
- Respuesta: el registro del empleado tal como sale de `listar()` filtrado por `emp_id` (⚠ si se le asigna rol administrador, devuelve `undefined` → cuerpo vacío).

### 8.4 eliminar empleado
```sql
SELECT usu_id FROM empleados WHERE emp_id = $1          -- si no existe: no-op (204 igual)
DELETE FROM empleados WHERE emp_id = $1
SELECT 1 FROM pedidos WHERE usu_id=$1 UNION ALL SELECT 1 FROM gastos WHERE usu_id=$1 UNION ALL SELECT 1 FROM pagos_empleado WHERE usu_id=$1 LIMIT 1
-- referenciado → UPDATE usuarios SET usu_activo = false WHERE usu_id = $1 ; revocarSesionesDeUsuario(usu_id)
-- no referenciado → DELETE FROM usuarios WHERE usu_id = $1
```

### 8.5 clientes (`GET /customers`) — LITERAL
```sql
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
ORDER BY u.usu_created_at DESC
```
(`pedidos_total` llega como string bigint.)

### 8.6 asistencia
- today: `SELECT asis_entrada AS entrada, asis_salida AS salida FROM asistencias WHERE usu_id=$1 AND asis_fecha=CURRENT_DATE` → objeto o `null`.
- marcar (entrada → salida → idempotente):
  ```sql
  SELECT asis_id, asis_entrada, asis_salida FROM asistencias WHERE usu_id=$1 AND asis_fecha=CURRENT_DATE FOR UPDATE
  -- sin fila:
  INSERT INTO asistencias (usu_id, asis_fecha, asis_entrada) VALUES ($1, CURRENT_DATE, now()) RETURNING asis_entrada AS entrada, asis_salida AS salida
  -- sin entrada:
  UPDATE asistencias SET asis_entrada=now() WHERE asis_id=$1 RETURNING asis_entrada AS entrada, asis_salida AS salida
  -- sin salida:
  UPDATE asistencias SET asis_salida=now() WHERE asis_id=$1 RETURNING asis_entrada AS entrada, asis_salida AS salida
  -- ambas: devuelve { entrada, salida } sin cambios
  ```
  ⚠ El `FOR UPDATE` se ejecuta fuera de transacción (sin efecto) → en el port envolver en `tx`. ⚠ `CURRENT_DATE` depende de la TimeZone de la sesión de Postgres (Neon = UTC): después de las 19:00 de Guayaquil marca el día siguiente. Recomendado en el port: `(now() AT TIME ZONE 'America/Guayaquil')::date` o `SET TIME ZONE` en el pool — sin cambiar el esquema.
- listar: `SELECT asis_id, usu_id, asis_fecha, asis_entrada, asis_salida, asis_pagado FROM asistencias WHERE asis_fecha BETWEEN $1 AND $2 ORDER BY asis_fecha`.

### 8.7 adelantos / saldos pendientes / descuentos
```sql
SELECT adel_id, usu_id, adel_fecha, adel_monto, adel_aplicado, adel_motivo FROM adelantos_empleado ORDER BY adel_fecha DESC
INSERT INTO adelantos_empleado (usu_id, adel_monto, adel_motivo, adel_registrado_por) VALUES ($1,$2,$3,$4) RETURNING *
SELECT sp_id, usu_id, sp_fecha, sp_monto, sp_pagado, sp_motivo FROM saldos_pendientes_empleado ORDER BY sp_fecha DESC
INSERT INTO saldos_pendientes_empleado (usu_id, sp_monto, sp_motivo, sp_registrado_por) VALUES ($1,$2,$3,$4) RETURNING *
SELECT desc_id, usu_id, desc_fecha, desc_monto, desc_motivo, desc_aplicado FROM descuentos_empleado WHERE desc_fecha BETWEEN $1 AND $2 ORDER BY desc_fecha DESC
```
`monto` se convierte con `Number()`; sin validar > 0 (añadir). `registradoPor = req.user.sub`. No hay endpoint para **crear descuentos** ni para **pagar saldos pendientes** (la BD tiene `pagar_saldo_pendiente_empleado`, ver §13).

### 8.8 nómina — POST `/employees/:id/payroll` (espejo de `api_registrar_pago_empleado`)
Body: `{ desde, hasta, dias, subtotal, descuentos, adelanto, saldoAnterior, montoEntregado }` (+ `registradoPor` lo inyecta el servidor).
LITERAL:
```ts
const totalCalc = body.subtotal + body.saldoAnterior - body.descuentos - body.adelanto;
const diferencia = body.montoEntregado - totalCalc;
return tx(async (c) => {
  const { rows } = await c.query(
    `INSERT INTO pagos_empleado (usu_id, pago_desde, pago_hasta, pago_dias, pago_subtotal, pago_descuentos,
       pago_adelanto, pago_saldo_anterior, pago_total_calculado, pago_monto_entregado, pago_diferencia, pago_registrado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [usuId, body.desde, body.hasta, body.dias, body.subtotal, body.descuentos, body.adelanto, body.saldoAnterior, totalCalc, body.montoEntregado, diferencia, body.registradoPor]);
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
```
Respuesta: fila completa de `pagos_empleado`. Validaciones que la RPC SQL sí tenía y el backend **no** (añadir en el port): `desde/hasta` no nulos y `desde <= hasta` → 400 `'Rango de fechas no válido.'`; empleado existe (`SELECT 1 FROM empleados e JOIN usuarios u ON u.usu_id = e.usu_id WHERE u.usu_id = $1`) → 404/400 `'El empleado no existe.'`; números con `COALESCE(...,0)`. El cálculo `subtotal` de días lo hace el front (vista `v_nomina_empleado` disponible: `valor_dia = CASE WHEN asis_pagado THEN 0 ELSE COALESCE(emp_pago_dia,0) END`). Saldo anterior NO marca `saldos_pendientes_empleado.sp_pagado` (laguna; la BD tiene `pagar_saldo_pendiente_empleado`).

---

## 9. Mensajes (formulario de contacto)

| Método | Ruta | Guard | Rate limit | Respuesta |
|---|---|---|---|---|
| POST | `/messages` | público | **5 / 10 minutes** | `{ mens_id }` |
| GET | `/messages` | mensajes:leer | — | lista |
| PATCH | `/messages/:id/read` | mensajes:leer | — | 204 |
| GET | `/messages/unread-count` | mensajes:leer | — | `{ count: number }` |

Validaciones (LITERAL):
```ts
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_TEL_EC = /^(09\d{8}|0[2-7]\d{7})$/;
if (!/^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/.test(dto.nombre ?? '')) throw badRequest('Nombre inválido.');
if (!RE_EMAIL.test(dto.email ?? '')) throw badRequest('Correo inválido.');
if (dto.telefono && !RE_TEL_EC.test(dto.telefono)) throw badRequest('Teléfono inválido.');
if (!dto.mensaje || dto.mensaje.length < 10 || dto.mensaje.length > 500) throw badRequest('El mensaje debe tener entre 10 y 500 caracteres.');
```
Anti-spam por correo: `SELECT 1 FROM mensajes WHERE mens_email = lower($1) AND mens_enviado_en > now() - interval '5 minutes'` → 429 `'Ya enviaste un mensaje hace poco. Intenta más tarde.'`.
INSERT: `INSERT INTO mensajes (mens_nombre, mens_email, mens_telefono, mens_mensaje) VALUES ($1,$2,$3,$4) RETURNING mens_id` (email en minúsculas; `mens_id` por DEFAULT gen_prefijo).
Listar: `SELECT mens_id, mens_nombre, mens_email, mens_telefono, mens_mensaje, mens_leido, mens_enviado_en FROM mensajes ORDER BY mens_enviado_en DESC`.
Leído: `UPDATE mensajes SET mens_leido = true WHERE mens_id = $1` (en el legacy solo administrador podía marcar; aquí también cajero).
Contador: `SELECT count(*)::int AS n FROM mensajes WHERE mens_leido = false`.

---

## 10. Reportes (`caja:gestionar` en todo)

Rango por defecto (LITERAL — usa UTC, ver §11):
```ts
const rango = (q: any) => ({
  desde: q.desde ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
  hasta: q.hasta ?? new Date().toISOString().slice(0, 10),
});
```
| GET | Query | SQL |
|---|---|---|
| `/reports/sales` | desde,hasta | `SELECT * FROM v_ventas_diarias WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC` |
| `/reports/expenses` | desde,hasta | `SELECT * FROM v_gastos_diarios WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC` |
| `/reports/dashboard` | desde,hasta | `SELECT * FROM v_resultado_diario WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC` |
| `/reports/top-products` | — | `SELECT * FROM v_top_platos LIMIT 20` |
| `/reports/monthly-profit` | — | `SELECT * FROM v_utilidad_mensual` |
| `/reports/cash-reconciliation` | desde,hasta | `SELECT * FROM v_resumen_caja WHERE cierre_fecha BETWEEN $1 AND $2 ORDER BY cierre_fecha DESC` |
| `/reports/sales-by-hour` | desde,hasta | ver abajo |
| `/reports/export.xlsx` | desde,hasta | Excel |

Columnas devueltas por las vistas (definidas en la BD, no cambiar):
- `v_ventas_diarias`: `fecha, num_facturas, subtotal, iva, total, efectivo_neto, targeta_credito` (sic, con typo), `tarjeta_debito, transferencia` (met001..met004, neto monto−cambio; fecha en America/Guayaquil).
- `v_gastos_diarios`: `fecha, efectivo, transferencia, externo, total`.
- `v_resultado_diario`: `fecha, num_facturas, ventas, gastos, neto`.
- `v_top_platos`: `plat_id, plat_nombre, cat_nombre, cantidad_vendida, total_vendido` (histórico total, sin rango).
- `v_utilidad_mensual`: `mes ('YYYY-MM'), ventas, gastos, utilidad` (sin rango; `to_char(fact_fecha)` en TZ de sesión).
- `v_resumen_caja`: `cierre_fecha, cierre_fondo_inicial, cierre_efectivo_ventas, cierre_gastos_caja, cierre_efectivo_esperado, cierre_efectivo_contado, cierre_diferencia, cierre_notas, cierre_usu_id`.
- Vistas existentes no expuestas aún: `v_ventas_por_categoria (cat_nombre, fecha, cantidad, total)`, `v_estado_inventario`, `v_pedidos_cocina`, `v_nomina_empleado`.

sales-by-hour (LITERAL):
```sql
SELECT extract(hour from (f.fact_fecha AT TIME ZONE 'America/Guayaquil'))::int AS hora,
       count(*)::int AS num_facturas, COALESCE(sum(f.fact_total),0) AS total
FROM facturas f
WHERE (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date BETWEEN $1 AND $2
GROUP BY 1 HAVING extract(hour from (f.fact_fecha AT TIME ZONE 'America/Guayaquil')) BETWEEN 6 AND 23
ORDER BY 1
```

Export Excel (LITERAL de la lógica; librería `xlsx-js-style`):
```ts
const BROWN = 'FF3B1A08';   // café oscuro (marca)
const CINNAMON = 'FFC8561A'; // canela (marca)
const WHITE = 'FFFFFFFF';
async exportarExcel(desde, hasta): Promise<Buffer> {
  const ventas = await this.ventasDiarias(desde, hasta);
  const top = await this.topPlatos();
  const wb = XLSX.utils.book_new();
  const headerStyle = { fill: { fgColor: { rgb: BROWN } }, font: { color: { rgb: WHITE }, bold: true } };
  const wsVentas = XLSX.utils.json_to_sheet(ventas); aplicarEstiloEncabezado(wsVentas, headerStyle);
  XLSX.utils.book_append_sheet(wb, wsVentas, 'Ventas diarias');
  const wsTop = XLSX.utils.json_to_sheet(top); aplicarEstiloEncabezado(wsTop, headerStyle);
  XLSX.utils.book_append_sheet(wb, wsTop, 'Top platos');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
function aplicarEstiloEncabezado(ws, style) {
  const ref = ws['!ref']; if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let col = range.s.c; col <= range.e.c; col++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c: col });
    if (ws[addr]) ws[addr].s = style;
  }
}
```
Headers HTTP: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="reporte_${desde}_${hasta}.xlsx"`. En NestJS usar `@Res()` o `StreamableFile` con `@Header`. (Los montos se exportan como texto porque numeric llega string; mejora opcional: convertir a Number antes de `json_to_sheet`.)

---

## 11. Push, llamado a mesero, email y realtime

### 11.1 Rutas push
| Método | Ruta | Guard | Body | Respuesta |
|---|---|---|---|---|
| POST | `/push/subscribe` | requireAuth() (cualquier sesión) | `{ endpoint, p256dh, auth }` | `{ ok: true }` |
| POST | `/tables/call-waiter` | requireAuth() + chequeo manual: `caja:gestionar` **o** `pedidos:gestionar`, si no → 403 `{ error: 'No tienes permisos suficientes.' }` | `{ meseroId? }` (usu_id) | ver abajo |

### 11.2 `PushService` — LITERAL
```ts
let vapidConfigurado = false;
function asegurarVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY; const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error('VAPID no configurado en el servidor.');
  if (!vapidConfigurado) { webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:soporte@salycanela.lat', pub, priv); vapidConfigurado = true; }
}
async registrarSuscripcion(usuId, sub) {
  await exec(`INSERT INTO push_subscripciones (usu_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
     ON CONFLICT (endpoint) DO UPDATE SET usu_id = EXCLUDED.usu_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [usuId, sub.endpoint, sub.p256dh, sub.auth]);
}
async llamarMesero(meseroId?: string) {
  if (meseroId) avisarAUsuario(meseroId, 'waiter:called', { meseroId });   // en vivo SIEMPRE
  else difundir('waiter:called', { meseroId: null });
  try { asegurarVapid(); } catch { return { ok: true, enviados: 0, vencidos: 0, push: 'no configurado' }; }
  const subs = meseroId
    ? await many('SELECT id, endpoint, p256dh, auth FROM push_subscripciones WHERE usu_id = $1', [meseroId])
    : await many('SELECT id, endpoint, p256dh, auth FROM push_subscripciones');
  if (!subs.length) return { ok: true, enviados: 0, vencidos: 0 };
  const payload = JSON.stringify({ title: '🔔 Caja te está llamando', body: 'Acércate al despacho' });
  let enviados = 0; const vencidos: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { urgency: 'high' }); enviados++; }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) vencidos.push(s.id); }
  }));
  if (vencidos.length) await exec(`DELETE FROM push_subscripciones WHERE id = ANY($1::uuid[])`, [vencidos]);
  return { ok: true, enviados, vencidos: vencidos.length };
}
```
(El payload `{title, body}` lo consume el Service Worker del frontend; no cambiar claves.)

### 11.3 `EmailService` (Resend) — LITERAL
```ts
private resend: Resend | null = null;
private cliente(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY no configurada.');
  if (!this.resend) this.resend = new Resend(key);
  return this.resend;
}
async enviarNotaVenta(email: string, html: string, numNota?: string) {
  const { error } = await this.cliente().emails.send({
    from: 'Sal y Canela <notas@salycanela.lat>',
    to: email,
    subject: `Tu Nota de Venta${numNota ? ' ' + numNota : ''} — Sal y Canela`,
    html,
  });
  if (error) throw new Error(`No se pudo enviar el correo: ${error.message}`);
}
```
Riesgo a corregir en el port (sin cambiar contrato): el `html` lo envía el cliente sin sanitizar; el endpoint está protegido por `caja:gestionar` pero conviene limitar tamaño y validar email.

### 11.4 Realtime — `hub.ts` (LITERAL) y `ws.routes.ts`
```ts
type Canal = 'orders:changed' | 'expenses:changed' | 'stock:changed' | 'products:changed' | 'waiter:called' | 'session:revoked';
interface Cliente { socket: WebSocket; usuId: string; }
const clientes = new Set<Cliente>();
export function registrarCliente(socket, usuId) { const c = { socket, usuId }; clientes.add(c); socket.on('close', () => clientes.delete(c)); }
export function difundir(canal: Canal, payload: unknown) {             // a TODOS
  const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
  for (const c of clientes) if (c.socket.readyState === 1) c.socket.send(msg);
}
export function avisarAUsuario(usuId: string, canal: Canal, payload: unknown) {   // dirigido
  const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
  for (const c of clientes) if (c.usuId === usuId && c.socket.readyState === 1) c.socket.send(msg);
}
export function sesionRevocada(usuId: string) { avisarAUsuario(usuId, 'session:revoked', { usuId }); }
```
Endpoint WS: **`GET /api/v1/ws?token=<jwt>`** (token en query porque el WebSocket del navegador no manda headers).
- sin token → `socket.close(1008, 'Falta token')`
- `jwt.verify` falla → `close(1008, 'Token inválido o expirado')`
- `resolverSesion` null → `close(1008, 'Sesión no válida')`
- OK → `registrarCliente(socket, user.sub)` y envía `{"canal":"connected","payload":{"usuId":"<id>"}}` (sin `ts`).
El cliente no envía mensajes (unidireccional). Sin heartbeat/ping. No se cierra el socket al revocar; solo se avisa `session:revoked`.

Catálogo de eventos (CONTRATO de mensaje `{ canal, payload, ts }`):
| canal | emisor | payload |
|---|---|---|
| `orders:changed` | crear / cobrar / dividir / anular pedido | `{ pedId, tipo: 'creado'|'cobrado'|'anulado' }` · dividir: `{ pedId, tipo: 'dividido', nuevoId }` |
| `expenses:changed` | registrar / eliminar gasto | `{ gastId, tipo: 'creado'|'eliminado' }` |
| `stock:changed` | anular pedido · ajustar stock | `{ pedId }` · `{ platId, stock, disponible }` |
| `products:changed` | crear / actualizar plato | `{ platId, tipo: 'creado'|'actualizado' }` |
| `waiter:called` | call-waiter | dirigido `{ meseroId }` o broadcast `{ meseroId: null }` |
| `session:revoked` | PATCH empleado con `activo:false` | `{ usuId }` (solo a ese usuario) |

En NestJS: `@WebSocketGateway({ path: '/api/v1/ws' })` con `WsAdapter` (paquete `ws`, NO socket.io, para no cambiar el cliente), `handleConnection(client, req)` leyendo `token` de `req.url`, y un `RealtimeService` singleton con `difundir/avisarAUsuario/sesionRevocada` inyectado en los servicios. Eventos emitidos **después** del COMMIT.

---

## 12. Formas de error y códigos (para mantener compatibilidad con el frontend)
- Errores de servicio (`httpErrors.*`): JSON de Fastify `{ "statusCode": 400, "error": "Bad Request", "message": "<texto>" }`. NestJS por defecto emite `{ statusCode, message, error }` → compatible (el front lee `message`).
- Errores de guard / email-receipt / call-waiter: `{ "error": "<texto>" }` sin `message`. El port debe unificar: recomendación = filtro global que emita `{ statusCode, error, message }` **y** asegurar que el frontend lea `message ?? error`.
- Códigos usados: 200, 204 (logout, change-password, DELETE gastos/platos/employees/recipes, PATCH messages read), 400, 401, 403, 404, 409, 429 (rate limit y anti-spam mensajes), 502 (email). Excepciones no controladas → 500.

---

## 13. Recetas

| Método | Ruta | Guard | Body | Respuesta |
|---|---|---|---|---|
| GET | `/recipes` | empleados:leer (cajero, admin) | — | lista de recetas completas |
| GET | `/recipes/:id` | empleados:leer | — | receta completa |
| POST | `/recipes` | admin:full | `{ titulo, secciones?: { nombre, orden?, ingredientes: { nombre, unidad?, cantidad?, orden? }[] }[] }` | receta completa |
| DELETE | `/recipes/:id` | admin:full | — | 204 |

Forma de receta: `{ rec_id, rec_titulo, secciones: [{ seccion_id, seccion_nombre, seccion_orden, ingredientes: [{ ingrec_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden }] }] }`.
SQL: `SELECT rec_id, rec_titulo FROM recetas ORDER BY rec_titulo` (listar, luego N+1 con `una()`); `SELECT rec_id, rec_titulo FROM recetas WHERE rec_id = $1` (404 `'Receta no encontrada.'`); `SELECT seccion_id, seccion_nombre, seccion_orden FROM receta_secciones WHERE rec_id = $1 ORDER BY seccion_orden`; `SELECT ingrec_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden FROM receta_ingredientes WHERE seccion_id = $1 ORDER BY ingrec_orden`.
Crear (tx): título vacío → 400 `'El título es obligatorio.'`; `INSERT INTO recetas (rec_titulo) VALUES ($1) RETURNING rec_id`; por sección `INSERT INTO receta_secciones (rec_id, seccion_nombre, seccion_orden) VALUES ($1,$2,$3) RETURNING seccion_id` (orden ?? índice); por ingrediente `INSERT INTO receta_ingredientes (rec_id, seccion_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden) VALUES ($1,$2,$3,$4,$5,$6)` (orden ?? índice). Eliminar: `DELETE FROM recetas WHERE rec_id = $1` (CASCADE). ⚠ `rec_id` es uuid: un id malformado produce 500 (validar `ParseUUIDPipe`). ⚠ El cocinero NO puede leer recetas con el scope actual (probable laguna: considerar `pedidos:gestionar` o un scope `recetas:leer`). No hay endpoint de editar receta.

---

## 14. Lagunas y bugs detectados (decidir al portar; NO cambian el esquema)
1. `resolverSesion` ignora `rolActivo` del token → switch-role no restringe permisos (§4.2).
2. Fechas "hoy" calculadas con `new Date().toISOString().slice(0,10)` (UTC) en `/cash/summary`, `/menu-dia`, rangos de reportes → después de las 19:00 en Ecuador apunta al día siguiente. Usar fecha en `America/Guayaquil` (p.ej. `Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'})`). Igual con `CURRENT_DATE`/`LOCALTIME` en SQL (gastos, asistencia, `ped_fecha/ped_hora` DEFAULT) si la sesión PG no está en esa TZ: considerar `options: '-c timezone=America/Guayaquil'` en el Pool.
3. No existen endpoints para: cambiar estado de pedido (`pendiente→en_proceso`), prioridad (`ped_prioridad`), despachado (`ped_despachado`) — el scope `pedidos:gestionar` existe para eso y la BD trae `api_cambiar_estado_pedido`; agregar/eliminar/cambiar cantidad de líneas de un pedido (BD: `api_agregar_detalle_pedido`, `api_cambiar_cantidad_detalle_pedido`, `api_eliminar_detalle_pedido`); grupos de opciones de platos (`plato_grupos_opciones`, `grupo_opciones`); CRUD de ingredientes y `plato_ingredientes`; editar/eliminar categorías; crear descuentos de empleado; pagar saldos pendientes; reservas, notificaciones, inventario_movimientos, config_sistema, contratos/bonificaciones/horarios (tablas y RPC `api_*` existen en BD); listar usuarios/cambiar rol de clientes (`listar_usuarios`, `cambiar_estado_usuario`); historial de facturas/pedidos cobrados (para reimprimir nota). Revisar el frontend estático (vista-cajero.js, vista-admin.js, vista-menu.js) para confirmar cuáles usa hoy.
4. `GET /employees/:id/discounts` ignora `:id`.
5. `smoke-servicios.mjs` espera "500 claro" en call-waiter sin VAPID, pero el código devuelve **200** `{ ok:true, enviados:0, vencidos:0, push:'no configurado' }` (el comportamiento correcto es el del código).
6. Doble conteo de `fact_total` con pagos mixtos en `resumenDia` y `v_ventas_diarias` (vista: no se toca; en el endpoint propio se puede calcular total con subconsulta).
7. Operaciones multi-statement no transaccionales: crearPlato, actualizar empleado (roles), marcarAsistencia.
8. Sin validación de entrada (DTOs) en ningún endpoint; añadir `class-validator` + `ValidationPipe({ whitelist: true, transform: true })` manteniendo nombres de campos.
9. Stock: crear pedido no descuenta pero anular repone.
10. `CORS origin: true` (abierto) → en producción restringir a `https://salycanela.lat` y dominio del front (env `CORS_ORIGINS`).

---

## 15. Scripts (`server/scripts/*.mjs`) — reutilizables como pruebas
Todos importan `../src/app.ts` (`buildApp`) y `../src/db/pool.ts` y se ejecutan con `tsx` (o `node --import tsx`). En NestJS habrá que exponer una factoría equivalente (`createTestApp()` que devuelva la app inicializada; usar `supertest` en lugar de `app.inject`).

| Script | Qué hace / verifica |
|---|---|
| `schema-restore.mjs` | Ejecuta `sql/BASE-DATOS-COMPLETA.sql` completo (protocolo simple) contra `DATABASE_URL` (o ruta en `argv[2]`), SSL si `neon.tech`. |
| `import-backup.mjs` | Importa `backups/2026-10-09/*.json`: `TRUNCATE ... RESTART IDENTITY CASCADE` de 35 tablas, inserta en orden FK (lista `PLAN` de tabla→columnas), lotes de 200 con reintento fila a fila, recalibra secuencias (`setval` con `max(substring(col from '[0-9]+$'))` filtrando `^pref[0-9]+$`, y `seq_fact_numero` desde `fact_numero`), imprime resumen y checksums (`facturas_total`, `pagos_netos`, `gastos_total`, `pedidos_total`). |
| `crear-cuentas-prueba.mjs` | Crea/resetea `qa_admin`, `qa_cajero`, `qa_mesero`, `qa_cocinero` con contraseña `Prueba2026!` (bcrypt 10) y su rol. |
| `crear-cajero-qa.mjs` | Crea cajero `qacajero_xxxx`/`abcd1234`, hace login HTTP a `localhost:3001`, crea pedido para llevar (`nombreInvitado: 'PL:Mesa de Prueba'`, 2 unidades del primer plato activo), imprime `{ token, usuario }`. |
| `smoke-auth.mjs` | register → me → login → login con clave mala (401 genérico) → login usuario inexistente (MISMO 401) → switch-role a admin sin tenerlo (400) → logout (204) → me con token revocado (401) → login de usuario real importado `AndresQ` con clave incorrecta (401 limpio: hash bcrypt de pgcrypto legible). |
| `smoke-pedidos.mjs` | Crea cajero y cliente; crea pedido (2× plato real) y compara `ped_total` con `precio*2`; cliente cobra → 403; cajero cobra (`met001`) → `{factId,factNumero}`; verifica en BD factura, detalle_facturas y pagos; doble cobro → 409; crea y anula otro pedido (stock antes/después); `/pedidos/activos` no contiene cobrado ni anulado. |
| `smoke-recetas-dividir.mjs` | Admin crea receta con 1 sección y 2 ingredientes; cajero GET `/recipes/:id` y `/recipes`; crea pedido de 5 unidades, divide 2 → original queda con 3 y total `precio*3`, nuevo con 2 y `precio*2`. |
| `smoke-modulos.mjs` | Catálogo público sin token (categorias, platos, mesas, ingredientes); admin crea categoría, plato (`stockInicial:10`) y ajusta stock a 25; cajero intenta crear plato → 403; gasto, `/cash/summary`, `/cash/close`; mensaje público + listar + unread-count; GET/POST employees; reportes sales, top-products y export.xlsx (content-type y bytes). |
| `smoke-admin-extra.mjs` | Admin: GET `/customers` y GET `/gastos/categorias`. |
| `smoke-servicios.mjs` | `app.ready()` carga todas las rutas; push/subscribe guarda aunque falte VAPID; call-waiter sin VAPID responde controlado (200 con `push:'no configurado'`); email-receipt sin `RESEND_API_KEY` → 502 claro. |
| `smoke-ws.mjs` | Servidor real en `:3099`; mesero conecta `ws://127.0.0.1:3099/api/v1/ws?token=`; recibe `connected`; cajero crea pedido → mesero recibe `orders:changed`; cajero llama con `meseroId` → mesero recibe `waiter:called`. |
| `tests/helpers.ts` | `nombreUnico(prefijo)`, `createTestApp()`, `crearUsuarioDePrueba({ password, roles?, activo? })` (INSERT directo usuarios + usuario_rol), `eliminarUsuarioDePrueba(usuId)` (borra sesion_jwt, usuario_rol, usuarios). |

Patrón común de los smokes para crear usuario de prueba (LITERAL, reutilizable):
```js
const hash = await bcrypt.hash('abcd1234', 10);
const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA',$2) RETURNING usu_id`, [usuario, hash]);
await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [u.usu_id, rol]);
// login → POST /api/v1/auth/login { usuario, password } → .token
```
Recomendación: convertir cada smoke en un `*.e2e-spec.ts` de Jest/Vitest (NestJS) con aserciones en lugar de `console.log`, limpiando datos con `eliminarUsuarioDePrueba` y corriendo contra la base Docker local (`localhost:5555`), nunca contra producción.

---

## 16. Checklist de paridad para el implementador NestJS
- [ ] `DatabaseModule` con pool, type parser 1082, SSL Neon, helpers `one/many/exec/tx`.
- [ ] `AuthModule`: scopes.ts literal, session service, guards (requerido/opcional/scope), 7 endpoints, throttling por ruta (5/h register, 5/min login, 10/min google, 5/min change-password).
- [ ] `PedidosModule`: crear (invitado, throttle 10/5min), activos, cobrar (FOR UPDATE + mixto), dividir, anular (repone stock), email-receipt.
- [ ] `CajaModule`: gastos CRUD parcial, categorías, summary, close (upsert).
- [ ] `CatalogoModule`: 13 rutas, lectura pública.
- [ ] `EmpleadosModule` (+ clientes, asistencia, RRHH, nómina): 14 rutas, orden de rutas estáticas antes de `:id`.
- [ ] `MensajesModule`: 4 rutas, throttle 5/10min, regex literales, anti-spam 5 min.
- [ ] `ReportesModule`: 8 rutas + Excel con colores BROWN/CINNAMON/WHITE.
- [ ] `PushModule` + `EmailModule` (servicios) y `RealtimeModule` (gateway `ws` en `/api/v1/ws`, 6 canales + `connected`).
- [ ] `GET /health` → `{ ok: true, ts }` fuera del prefijo.
- [ ] Mismos mensajes de error en español y mismos códigos HTTP.
- [ ] Smokes migrados a e2e y verdes contra la BD restaurada con `BASE-DATOS-COMPLETA.sql` + backup.


---

## 17. ADENDA del crítico de completitud — API CANÓNICA del rebuild (unifica 03 + 05)

> Esta sección **manda** sobre §4–§13 y sobre 05 cuando haya diferencias. Se escribió contrastando `migracion/server/src/**`, el sitio estático (`Sal-y-Canela/index.html`, `js/vista-*.js`) y `sql/BASE-DATOS-COMPLETA.sql` + `backups/2026-10-09/*.json`. Rutas relativas a `/api/v1`. "NUEVO" = no existe en `migracion/server`.

### 17.1 Decisiones que resuelven contradicciones entre documentos

| # | Contradicción | Decisión (obligatoria) |
|---|---|---|
| D1 | Forma de error: 01 (RFC 7807 `application/problem+json`) vs 03 §12 (`{statusCode,error,message}`) | **RFC 7807** con el `ProblemDetailsFilter` de 01 A.14. Todos los mensajes en español de este doc van en `detail`. El frontend lee `detail ?? message ?? error` (ver 02 §20.6). Los `{ error }` manuales de guards/call-waiter/email-receipt se lanzan como `UnauthorizedException`/`ForbiddenException`/`BadGatewayException(msg)` con el mismo texto. Añadir `502: 'Error del servicio externo'` a `TITLES` y la clave `'502'` a `PROBLEMAS`. |
| D2 | `rolActivo` ignorado por `resolverSesion` (§4.2/§14.1) | `SessionService.resolver(payload)`: `rolActivo = payload.rolActivo && roles.includes(payload.rolActivo) ? payload.rolActivo : rolPrincipal(roles)`; `scope = scopesDe(rolActivo)` (NO unión de roles). Así `switch-role` sí restringe. |
| D3 | 01 B.2 dice "invocar funciones SQL (`cobrar_pedido`…)" vs 03 (SQL directo) | **SQL directo como en 03** (las RPC del esquema reciben `p_token` de `sesiones_staff` y no se usan). Solo se reusan `gen_prefijo()` y `gen_fact_numero()`. |
| D4 | Stock al crear pedido: 03 §5.1 "no descuenta" vs 05 §4.1 "valida y descuenta" (comportamiento real en producción) | **Valida y descuenta** (05 §4.1) dentro de la transacción con `FOR UPDATE`; anular repone (03 §5.5). Regla literal del estático: `prod_stock = GREATEST(0, prod_stock - $cant)`, `prod_disponible = (GREATEST(0, prod_stock - $cant) > 0)`. Platos sin fila en `productos`: no se valida ni descuenta (igual que el estático). La validación suma las cantidades de todas las líneas del mismo `plat_id`. |
| D5 | Body de crear pedido: 03 §5.1 (`mesId, nombreInvitado, items[].plat_id`) vs 05 §4.1 (`mesa, nombre, items[].platId`) | DTO canónico §17.3 (snake_case en ítems, acepta ambos alias en cabecera). |
| D6 | Evento de llamado: 05 §7.6 `waiter:call {mesero_id}` vs 03 §11.4 `waiter:called {meseroId}` | **`waiter:called` con `{ meseroId }`**. El WebSocket es unidireccional: el llamado se dispara SOLO con `POST /tables/call-waiter`. |
| D7 | Health: 01 `/api/v1/health` vs 03 `/health` | Ambos: `GET /api/v1/health` (formato rico de 01 B.6, `@Controller('health')` en el módulo `sistema`) y `GET /health` (registrado directo en Express en `createApp`, ver 01 B.9.2; responde `{ ok: true, ts }`). `render.yaml` usa `/api/v1/health`. |
| D8 | Idempotency-Key en `POST /caja/cierre` (01 B.7) — esa ruta no existe | Idempotency-Key **obligatoria** (`IdempotencyKeyGuard`) en: `POST /pedidos/:id/cobrar`, `POST /pedidos/:id/dividir`, `POST /pedidos/:id/anular`, `POST /cash/close`, `POST /employees/:usuId/payroll`. **Opcional** en `POST /pedidos` (si llega se usa `IdempotencyService`; si no, se ejecuta directo). |
| D9 | `ParseIdPipe` de 01 B.2 (`/^[a-z]{2,8}\d{9,18}$/`) rechaza IDs reales de producción. En `backups/2026-10-09` hay `ped`/`usu`/`mes`/`cat`/`plat` con **3 dígitos**, `emp` con 4, `detped` con 3, 6 y 9, y un `usu_id` con forma de UUID | `ParseIdPipe` valida `/^[A-Za-z0-9-]{3,64}$/` y lanza `BadRequestException('El identificador no tiene un formato válido.')`. Para PK uuid (`rec_id`, `catgast_id`, `asis_id`, `adel_id`, `sp_id`, `desc_id`, `pago_id`, `cierre_id`, `mendia_id`) usar `new ParseUUIDPipe({ errorHttpStatusCode: 400 })`. |
| D10 | Fechas "hoy" | Nunca `toISOString().slice(0,10)` ni `CURRENT_DATE`/`LOCALTIME` implícitos (Neon corre en UTC y su pooler no garantiza `SET TIME ZONE`). Backend: `src/common/utils/fechas.ts` con `hoyEc(): string` = `new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(new Date())` y `horaEc(): string` = `new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date())`. En SQL usar `HOY_EC` de 01 A.9. Los INSERT de `pedidos` pasan `ped_fecha`/`ped_hora`; los de `gastos` pasan `gast_fecha`/`gast_hora`; asistencias usan `HOY_EC`. |
| D11 | Auditoría: `BitacoraService` (01) vs triggers `t_audit_*` que ya escriben `audit_log` en pedidos, facturas, pagos, gastos, usuarios, productos, empleados y reservas | `BitacoraService.registrar` solo para eventos que ningún trigger ve: `LOGIN`, `LOGIN_FALLIDO` (sin usu_id, `detalle:{usuario}`), `LOGOUT`, `SWITCH_ROLE`, `CAMBIO_PASSWORD`, `CIERRE_CAJA`, `EMAIL_NOTA`. SQL: `INSERT INTO audit_log (usu_id, accion, entidad, entidad_id, detalle, ip) VALUES ($1,$2,$3,$4,$5,$6)`. |

### 17.2 Tabla maestra de endpoints (heredados + NUEVOS)

Guard: `pub` = público; `opt` = `OptionalJwtGuard`; `auth` = `JwtAuthGuard` sin scope; resto = `JwtAuthGuard` + `@Scopes(...)`.

| Método | Ruta | Guard / scope | Origen | Notas |
|---|---|---|---|---|
| POST | /auth/register | pub, throttle 5/h | 03 §4.4 | |
| POST | /auth/login | pub, throttle 5/min | 03 §4.4 | además `UPDATE usuarios SET usu_ultimo_login = now() WHERE usu_id=$1` (la columna existe) |
| POST | /auth/google | pub, throttle 10/min | 03 §4.4 | se implementa, pero el frontend NO muestra el botón (memoria del proyecto: costo-beneficio negativo) |
| POST | /auth/logout | auth, 204 | 03 | |
| GET | /auth/me | auth | 03 | `rolActivo` = el de la sesión (D2) |
| POST | /auth/switch-role | auth | 03 | |
| POST | /auth/change-password | auth, throttle 5/min, 204 | 03 | |
| GET | /categorias | pub, `@CachePublico(60)` | 03 §7 | |
| POST | /categorias | catalogo:escribir | 03 | valida `nombre` 2..60 y color `/^#[0-9A-Fa-f]{6}$/` |
| GET | /ingredientes | pub | 03 | |
| GET | /mesas | pub | 03 | |
| GET | /mesas/ocupadas | pedidos:leer | **NUEVO** 05 §4.3 | `SELECT DISTINCT m.mes_numero FROM pedidos p JOIN mesas m ON m.mes_id=p.mes_id WHERE p.ped_estado='pendiente' ORDER BY 1` → `number[]` |
| PATCH | /mesas/:id/estado | pedidos:crear | 03 | |
| GET | /platos | pub (sin caché) | 03 + **ampliado** 05 §3.1 | SQL §17.4. `?todos=true` solo con scope catalogo:escribir (OptionalJwtGuard + chequeo en el servicio) incluye inactivos |
| GET | /platos/:id/ingredientes | pub | 03 | se conserva por compatibilidad |
| POST | /platos | catalogo:escribir | 03 + **ampliado** 05 §3.2 | DTO §17.5, todo en `tx` |
| PATCH | /platos/:id | catalogo:escribir | 03 + **ampliado** | mismo DTO parcial; ahora permite `catId`/`categoria` |
| DELETE | /platos/:id | catalogo:escribir, 204 | 03 | emite `products:changed {platId, tipo:'eliminado'}` |
| PATCH | /platos/:id/stock | catalogo:escribir | 03 | |
| GET | /menu-dia | pub | 03 + **ampliado** 05 §11 | `?fecha=` → fila o `null` (compat); `?desde&hasta` → array. Cada fila incluye `sopa_nombre, plato_fuerte_nombre, ensalada_nombre, jugo_nombre` = `COALESCE(texto, platos.plat_nombre)` (4 LEFT JOIN a `platos`) |
| PUT | /menu-dia | catalogo:escribir | 03 + **ampliado** | §17.6 |
| DELETE | /menu-dia/:fecha | catalogo:escribir, 204 | **NUEVO** | `fecha < hoyEc()` → 409 `'No se puede eliminar el menú de un día pasado.'` |
| POST | /pedidos | opt, throttle 30/5 min (tracker 01 B.9.3) | 03 + reglas 05 | §17.3 |
| GET | /pedidos/activos | pedidos:leer | 03 + forma 05 §4.4 | §17.7 |
| GET | /pedidos/mios | auth | **NUEVO** (perfil del cliente, `irAlPerfil` del estático) | `{ pendientes: Pedido[], cobrados: Pedido[] }` del `usu_id` del token (forma §17.7; cobrados `ORDER BY ped_cobrado_en DESC LIMIT 50`) |
| GET | /pedidos/cobrados | caja:gestionar | **NUEVO** 05 §7.5 | `?fecha=` (default `hoyEc()`), forma §17.7 + datos de factura y `pagos[]` |
| GET | /pedidos/historial | caja:gestionar | **NUEVO** 05 §10 | `?fecha=`; estados cobrado y anulado; + `ped_anulado_en, ped_motivo_anulacion, anulado_por_nombre` |
| PUT | /pedidos/:id/items | pedidos:crear | **NUEVO** 05 §4.2 | §17.8 |
| PATCH | /pedidos/:id/prioridad | pedidos:crear | **NUEVO** 05 §4.3 | body `{prioridad:boolean}`; solo `pendiente` (409 si no) |
| PATCH | /pedidos/:id/despachado | pedidos:crear | **NUEVO** | body `{despachado:boolean}` |
| PATCH | /pedidos/:id/mesa | pedidos:crear | **NUEVO** | body `{numero:int}`; reglas 05 §4.3 |
| PATCH | /pedidos/:id/estado | pedidos:gestionar | **NUEVO** (el scope existía sin ruta) | body `{estado:'pendiente'\|'en_proceso'}`; otro valor → 400 |
| POST | /pedidos/:id/cobrar | pedidos:cobrar + Idempotency-Key | 03 §5.3 | `email` validado con RE_EMAIL; responde `{ factId, factNumero, cobradoEn }` (`cobradoEn` = `ped_cobrado_en`, lo usa la Nota de Venta) |
| POST | /pedidos/:id/dividir | pedidos:crear + Idempotency-Key | 03 §5.4 | |
| POST | /pedidos/:id/anular | pedidos:anular + Idempotency-Key | 03 §5.5 | |
| POST | /pedidos/:id/email-receipt | caja:gestionar | 03 §5.6 | email con RE_EMAIL; `html` ≤ 200 000 caracteres. El body-parser global es de 100 kB: registrar en `createApp`, ANTES de `useBodyParser('json')`, `app.use('/api/v1/pedidos/:id/email-receipt', express.json({ limit: '256kb' }))` |
| GET / POST / DELETE | /gastos, /gastos/:id | caja:gestionar | 03 §6 | POST valida `monto` 0.01..999.99 (tope del estático) y `metodoPago ∈ {efectivo,transferencia,externo}`; DELETE solo si `gast_fecha = hoyEc()` (409 `'Solo se pueden eliminar gastos de hoy.'`) |
| GET | /gastos/categorias | caja:gestionar | 03 | |
| POST | /gastos/categorias | caja:gestionar | **NUEVO** 05 §12 | `{nombre}` → `INSERT INTO categorias_gasto (catgast_nombre) VALUES ($1) RETURNING catgast_id, catgast_nombre`; 23505 → 409 `'Esa categoría ya existe.'` |
| GET | /cash/summary | caja:gestionar | 03 | `ventas.total` sin doble conteo: `(SELECT COALESCE(sum(fact_total),0) FROM facturas WHERE (fact_fecha AT TIME ZONE 'America/Guayaquil')::date = $1)` |
| GET | /cash/close | caja:gestionar | **NUEVO** | `?fecha=` → fila de `cierres_caja` + `cerrado_por_nombre` (JOIN usuarios), o `null` |
| POST | /cash/close | caja:gestionar + Idempotency-Key | 03 | valida `fecha` YYYY-MM-DD, `fondoInicial` y `efectivoContado` 0..5000 (`_CC_MAX`), `notas` ≤ 200 |
| GET | /employees | empleados:leer | 03 | |
| GET | /employees/meseros | pedidos:leer | **NUEVO** 05 §7.6 | empleados activos con rol `mesero`: `{usu_id, usu_nombre, usu_apellido}[]` (el cocinero lo necesita para "Llamar mesero") |
| POST / PATCH / DELETE | /employees… | empleados:gestionar | 03 | crear/editar validan cocinero exclusivo (400 `'El rol cocinero no se puede combinar con otros roles.'`) y escriben `usuarios.usu_rol = rolPrincipal(roles)` (columna legada, ver §8.2) en la misma `tx` |
| GET | /attendance/today | asistencia:propia | 03 | |
| POST | /attendance | asistencia:propia | 03 | en `tx`, fecha `HOY_EC`; responde `{ tipo:'entrada'\|'salida'\|'completa', entrada, salida }` |
| GET | /attendance | rrhh:gestionar | 03 | |
| GET / POST | /employees/advances, /employees/:usuId/advances | rrhh:gestionar | 03 | `monto > 0` |
| GET / POST | /employees/pending-balances, /employees/:usuId/pending-balances | rrhh:gestionar | 03 | `monto > 0` |
| GET | /employees/discounts | rrhh:gestionar | **NUEVO** (sustituye a `/employees/:id/discounts`, que queda como alias) | `?desde&hasta[&usuId]` |
| POST | /employees/:usuId/discounts | rrhh:gestionar | **NUEVO** (estático `registrar_descuento_empleado`, que no existe en el esquema) | `{monto>0, motivo 2..200}` → `INSERT INTO descuentos_empleado (usu_id, desc_monto, desc_motivo, desc_registrado_por, desc_fecha) VALUES ($1,$2,$3,$4,$5) RETURNING *` |
| GET | /employees/:usuId/payroll-preview | rrhh:gestionar | **NUEVO** | §17.9 |
| POST | /employees/:usuId/payroll | rrhh:gestionar + Idempotency-Key | 03 §8.8 → **reemplazado por §17.9** | |
| GET | /employees/payroll | rrhh:gestionar | **NUEVO** | historial `?desde&hasta`: `SELECT pe.*, u.usu_nombre, u.usu_apellido FROM pagos_empleado pe JOIN usuarios u ON u.usu_id=pe.usu_id WHERE pe.pago_hasta BETWEEN $1 AND $2 ORDER BY pe.pago_hasta DESC` |
| GET | /customers | empleados:leer | 03 | |
| PATCH | /customers/:usuId/estado | admin:full | **NUEVO** (estático `cambiar_estado_usuario`) | `{activo:boolean}` → `UPDATE usuarios SET usu_activo=$1 WHERE usu_id=$2`; si `false` → `revocarTodas(usuId)` + `session:revoked` |
| POST / GET / PATCH | /messages… | 03 §9 | 03 | |
| GET | /recipes, /recipes/:id | empleados:leer **o** pedidos:gestionar | 03 §13 | el cocinero ahora puede leer recetas (`@ScopesAny`, ver 01 B.9.6) |
| POST / DELETE | /recipes | admin:full | 03 | `:id` con `ParseUUIDPipe` |
| GET | /reports/* (los 8 de §10) | caja:gestionar | 03 | se conservan; rango por defecto con `hoyEc()` |
| GET | /reports/periodo | caja:gestionar | **NUEVO** 05 §8.2 | |
| GET | /reports/cuadre | caja:gestionar | **NUEVO** 05 §8.9 | |
| GET | /reports/consultas | caja:gestionar | **NUEVO** 05 §9.3 | clasificación en el servidor con `reglas-pedido.ts` |
| POST | /push/subscribe | auth | 03 §11 | DTO `{ endpoint (URL https), p256dh, auth }` |
| GET | /push/vapid-public-key | pub | **NUEVO** | `{ key: process.env.VAPID_PUBLIC_KEY ?? null }` (el estático la tenía escrita en `index.html` L5179) |
| POST | /tables/call-waiter | caja:gestionar **o** pedidos:gestionar | 03 §11 | |
| WS | /api/v1/ws?token= | token en query | 03 §11.4 | canales de 03 + `products:changed` con `tipo:'eliminado'`, `orders:changed` con `tipo:'editado'\|'estado'`, y **`menu:changed {fecha}`** (NUEVO, lo emiten PUT/DELETE menu-dia) |
| GET | /health, /api/v1/health | pub | D7 | |
| GET | /contracts, /contracts/:nombre, /errores, /errores/:tipo | pub | 01 A.23 | módulo `sistema` |

Fuera de alcance v1 (las tablas existen pero el estático no tiene UI): `reservas`, `notificaciones`, `inventario_movimientos`, `config_sistema`, contratos/bonificaciones/horarios, CRUD de `ingredientes`/`mesas`/`metodos_pago`, editar/eliminar categorías y gestión de usuarios/roles fuera de Empleados. No se crean rutas para ellos. Las páginas del frontend que 02 proponía para estas tablas quedan fuera (02 §20.2).

### 17.3 `POST /pedidos` — DTO y algoritmo canónicos

```ts
export class OpcionElegidaDto {
  @IsOptional() @IsString() grupo_id?: string;
  @IsString() @Length(1, 80) grupo_nombre: string;
  @IsOptional() @IsString() opcion_id?: string;
  @IsString() @Length(1, 80) opcion_nombre: string;
}
export class ItemPedidoDto {
  @IsString() plat_id: string;
  @Type(() => Number) @IsInt({ message: 'cantidad debe ser un número entero' }) @Min(1, { message: 'cantidad debe ser al menos 1' }) @Max(99) cantidad: number;
  @IsOptional() @IsBoolean() para_llevar?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) @ArrayMaxSize(30) exclusiones?: string[];   // ing_id[]
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OpcionElegidaDto) opciones?: OpcionElegidaDto[];
}
export class CrearPedidoDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) mesa?: number;            // mes_numero (preferido)
  @IsOptional() @IsString() mesId?: string;                                     // compat 03
  @IsOptional() @IsBoolean() paraLlevar?: boolean;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) nombre?: string;    // invitado o quien retira
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) nombreInvitado?: string; // alias compat de `nombre`
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) clienteNombre?: string;
  @IsArray() @ArrayMinSize(1, { message: 'items: el pedido debe tener al menos un ítem.' })
  @ValidateNested({ each: true }) @Type(() => ItemPedidoDto) items: ItemPedidoDto[];
}
```

Algoritmo (todo dentro de `db.tx`, en este orden):

1. `nombre = dto.nombre ?? dto.nombreInvitado`. Si no hay usuario y falta `nombre` → 400 `'Como invitado, indica un nombre para identificar tu pedido.'`.
2. Mesa: si `!paraLlevar && dto.mesa` → `SELECT mes_id FROM mesas WHERE mes_numero=$1`; si no existe → 400 `` `No se encontró la mesa ${mesa}.` ``. Si viene `mesId` (compat), se usa tal cual.
3. Reemplazo del pendiente previo (05 §4.1.2): pedidos `pendiente` de esa mesa o, si el rol activo es `usuario` y no hay mesa, los del propio `usu_id` con `mes_id IS NULL`. **Antes** de borrarlos se repone su stock (mismo `UPDATE productos … + detped_cantidad` de anular), porque este rebuild descuenta al crear (D4). Después se borran `det_exclusiones`, `det_opciones_elegidas` y `detalle_pedidos`, y por último `DELETE FROM pedidos WHERE ped_id = ANY($1) AND ped_estado='pendiente'`.
4. Precios: `SELECT p.plat_id, p.plat_nombre, p.plat_precio, c.cat_nombre FROM platos p LEFT JOIN categorias c ON c.cat_id=p.cat_id WHERE p.plat_id = ANY($1) AND p.plat_activo`. Si falta alguno → 400 `` `El plato ${id} no existe o está inactivo.` ``. Nombres de las exclusiones: `SELECT ing_id, ing_nombre FROM ingredientes WHERE ing_id = ANY($1)`.
5. Stock (D4): `SELECT plat_id, prod_stock, prod_disponible FROM productos WHERE plat_id = ANY($1) FOR UPDATE`. Para cada plato con fila: si `!prod_disponible || sumaCantidad > prod_stock` → 409 `` `"${plat_nombre}" no se puede pedir: ${prod_stock <= 0 ? 'agotado' : `solo hay ${prod_stock} disponibles`}` ``.
6. `INSERT INTO pedidos (ped_id, mes_id, usu_id, ped_nombre_invitado, ped_estado, ped_subtotal, ped_iva, ped_total, ped_para_llevar, ped_creado_rol, ped_fecha, ped_hora) VALUES ($1,$2,$3,$4,'pendiente',0,0,0,$5,$6,$7,$8)`, con `ped_nombre_invitado = paraLlevar ? 'PL:' + (nombre ?? user.nombre) : (clienteNombre || (user ? null : nombre))`, `ped_creado_rol = user?.rolActivo ?? 'invitado'` y fecha/hora de `hoyEc()`/`horaEc()`.
7. Por ítem: `precio = calcularPrecioConExclusiones({ precio: Number(plat_precio), categoria: cat_nombre }, nombresExcluidos)` (05 §2.1, archivo `src/modules/pedidos/reglas/reglas-pedido.ts`); `detped_para_llevar = paraLlevar || !!item.para_llevar`. Se inserta la línea y luego sus exclusiones y opciones con el `detped_id` recién generado.
8. `recalcularTotales` (03 §5.1) y descuento de stock (D4).
9. Después del COMMIT: `orders:changed {pedId, tipo:'creado'}` y `stock:changed {pedId}`.

Respuesta: `201 { pedId, ped_subtotal, ped_total }`.

### 17.4 `GET /platos` — SQL ampliado (una sola consulta)

```sql
SELECT p.plat_id, p.cat_id, c.cat_nombre, c.cat_color, p.plat_nombre, p.plat_descripcion, p.plat_precio, p.plat_imagen,
       p.plat_tag, p.plat_codigo, p.plat_destacado, p.plat_activo, p.plat_permite_excluir,
       COALESCE(pr.prod_stock, 0) AS stock, COALESCE(pr.prod_disponible, true) AS disponible,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('ing_id', i.ing_id, 'ing_nombre', i.ing_nombre, 'pi_descuento', pi.pi_descuento) ORDER BY i.ing_nombre)
                   FROM plato_ingredientes pi JOIN ingredientes i ON i.ing_id = pi.ing_id
                  WHERE pi.plat_id = p.plat_id), '[]'::jsonb) AS ingredientes,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo_id', g.grupo_id, 'grupo_nombre', g.grupo_nombre,
                   'opciones', COALESCE((SELECT jsonb_agg(jsonb_build_object('opcion_id', o.opcion_id, 'opcion_nombre', o.opcion_nombre) ORDER BY o.opcion_orden)
                                          FROM grupo_opciones o WHERE o.grupo_id = g.grupo_id), '[]'::jsonb)) ORDER BY g.grupo_orden)
                   FROM plato_grupos_opciones g WHERE g.plat_id = p.plat_id), '[]'::jsonb) AS grupos_opciones
FROM platos p
LEFT JOIN categorias c ON c.cat_id = p.cat_id
LEFT JOIN productos pr ON pr.plat_id = p.plat_id
WHERE ($1::boolean OR p.plat_activo)
ORDER BY c.cat_nombre, p.plat_nombre
```

Se conservan los nombres snake_case de 03 (no los camelCase que proponía 05 §3.1). Antes de cerrar, comprobar `grupo_orden` y `opcion_orden` contra el esquema; si alguna columna no existe se quita de la consulta, **nunca se crea**. Sin `@CachePublico`, porque el stock cambia con cada pedido.

### 17.5 `POST /platos` y `PATCH /platos/:id` — DTO ampliado (en `tx`)

`{ catId?: string, categoria?: string /* nombre; si no existe se crea con gen_prefijo('seq_cat','cat') */, nombre, descripcion?, precio (0..999.99), imagen? (URL https o ''), tag?, destacado?, permiteExcluir?, activo?, stockInicial? (int ≥ 0; al crear, default 20 como el estático), ingredientes?: string[] /* nombres */, gruposOpciones?: { nombre: string, opciones: string[] }[] }`.

Reglas de 05 §3.2:

- El nombre se pasa a Title Case. Un duplicado (comparado sin acentos en JS con `normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()`, porque `unaccent` no está instalado) → 409 `'Ya existe un plato con ese nombre.'`.
- `plat_codigo` se genera con `_CAT_PREFIX`, solo al crear.
- Ingredientes por nombre: `SELECT ing_id FROM ingredientes WHERE lower(ing_nombre)=lower($1)`. Si no existe se inserta **omitiendo `ing_id`** para que actúe el DEFAULT de la columna; si la columna no tiene DEFAULT, usar `gen_prefijo('seq_ing','ing')` después de comprobar que la secuencia existe. Luego se reemplaza todo `plato_ingredientes` del plato.
- Grupos: solo los que tienen ≥ 2 opciones. Se hace `DELETE FROM plato_grupos_opciones WHERE plat_id=$1` y se reinsertan.
- Al crear se inserta la fila de `productos` con `stockInicial ?? 20` y `prod_disponible = stockInicial > 0`.
- Emite `products:changed`.

### 17.6 `PUT /menu-dia`

Body `{ fecha: 'YYYY-MM-DD', sopa?: string|null, platoFuerte?: string|null, ensalada?: string|null, jugo?: string|null }` (texto libre; se conserva el contrato de 03). Para cada campo, en el servidor:

- Si `lower(trim(valor))` coincide con el `lower(plat_nombre)` de un plato activo → `<campo>_id = plat_id`, `<campo>_texto = NULL`.
- Si no coincide → `_id = NULL`, `_texto = TitleCase(valor)`.
- Si viene vacío → los dos en NULL.

Si todos los campos vienen vacíos → 400 `'Completa al menos un campo del menú.'`. Si `fecha < hoyEc()` → 409 `'No se puede modificar el menú de un día pasado.'`. Hace upsert por `mendia_fecha` actualizando las 8 columnas y emite `menu:changed {fecha}`.

### 17.7 Forma de `Pedido` (activos, mios, cobrados, historial) — SQL base

```sql
SELECT p.ped_id, p.mes_id, m.mes_numero, p.usu_id, u.usu_nombre AS nombre_usuario, u.usu_email AS email_usuario, p.ped_nombre_invitado,
       (p.ped_para_llevar OR p.ped_nombre_invitado = 'Para llevar' OR p.ped_nombre_invitado LIKE 'PL:%') AS es_para_llevar,
       COALESCE(p.ped_creado_rol, CASE WHEN p.usu_id IS NULL THEN 'invitado' ELSE 'usuario' END) AS rol,
       p.ped_estado, p.ped_fecha, p.ped_hora, p.ped_created_at, p.ped_subtotal, p.ped_total,
       p.ped_despachado, p.ped_prioridad, p.ped_cobrado_en, p.ped_anulado_en, p.ped_motivo_anulacion,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'detped_id', d.detped_id, 'plat_id', d.plat_id, 'plat_nombre', COALESCE(pl.plat_nombre,'Ítem'), 'plat_imagen', pl.plat_imagen,
           'cat_nombre', c.cat_nombre, 'cantidad', d.detped_cantidad, 'precio_unit', d.detped_precio_unit, 'subtotal', d.detped_subtotal,
           'para_llevar', d.detped_para_llevar,
           'exclusiones', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.ing_id, 'nombre', i.ing_nombre))
                                      FROM det_exclusiones e JOIN ingredientes i ON i.ing_id = e.ing_id WHERE e.detped_id = d.detped_id), '[]'::jsonb),
           'opciones', COALESCE((SELECT jsonb_agg(jsonb_build_object('grupo_id', o.grupo_id, 'grupo_nombre', o.grupo_nombre, 'opcion_id', o.opcion_id, 'opcion_nombre', o.opcion_nombre))
                                   FROM det_opciones_elegidas o WHERE o.detped_id = d.detped_id), '[]'::jsonb)
         ) ORDER BY d.detped_id)
         FROM detalle_pedidos d LEFT JOIN platos pl ON pl.plat_id = d.plat_id LEFT JOIN categorias c ON c.cat_id = pl.cat_id
        WHERE d.ped_id = p.ped_id), '[]'::jsonb) AS items
FROM pedidos p
LEFT JOIN mesas m ON m.mes_id = p.mes_id
LEFT JOIN usuarios u ON u.usu_id = p.usu_id
```

- **activos:** `WHERE p.ped_estado IN ('pendiente','en_proceso') AND p.ped_fecha >= ${HOY_EC} ORDER BY p.ped_prioridad DESC, p.ped_created_at ASC`. Los pendientes de días anteriores no aparecen, igual que en el estático; el admin los ve en Historial.
- **cliente_nombre** se calcula en el servicio, con `clienteNombre(row)` en `src/modules/pedidos/pedido.mapper.ts`:
  - Si `es_para_llevar` → `ped_nombre_invitado` sin el prefijo `PL:`.
  - Si hay `usu_id` → `ped_nombre_invitado ?? null`.
  - En otro caso → `ped_nombre_invitado`.
  - Además: `nombre_mostrar = cliente_nombre || nombre_usuario || 'Invitado'`.
- **cobrados / historial** añaden a la consulta:
  - `LEFT JOIN facturas f ON f.ped_id = p.ped_id`, con las columnas `f.fact_id, f.fact_numero, f.fact_email`.
  - `pagos`: `(SELECT jsonb_agg(jsonb_build_object('metodo_id', pg.metodo_id, 'metodo_nombre', mp.metodo_nombre, 'pago_monto', pg.pago_monto, 'pago_cambio', pg.pago_cambio)) FROM pagos pg JOIN metodos_pago mp ON mp.metodo_id = pg.metodo_id WHERE pg.fact_id = f.fact_id) AS pagos`.
  - `ua.usu_nombre AS anulado_por_nombre`, con `LEFT JOIN usuarios ua ON ua.usu_id = p.ped_anulado_por`.
- Los montos siguen llegando como string (contrato 03 §3).

### 17.8 `PUT /pedidos/:id/items`

Body `{ items: ItemPedidoDto[] }`, siempre con la lista **completa**. Todo en `tx`:

1. `SELECT ped_estado FROM pedidos WHERE ped_id=$1 FOR UPDATE`. Si no existe → 404; si no está `pendiente` → 409.
2. Si la lista viene vacía: reponer stock, borrar el pedido y devolver `{ eliminado: true }`.
3. Si no:
   1. Reponer el stock de las líneas actuales.
   2. Validar y descontar el stock de las nuevas (D4).
   3. Insertar las nuevas líneas con precio calculado en el servidor.
   4. Borrar las líneas previas por `detped_id` (primero sus exclusiones y opciones).
   5. `recalcularTotales`.
   6. `UPDATE pedidos SET ped_despachado = false WHERE ped_id = $1`.

Emite `orders:changed {pedId, tipo:'editado'}` y `stock:changed`. Responde el pedido con la forma de §17.7.

### 17.9 Nómina — reglas del estático (reemplazan 03 §8.8)

`POST /employees/:usuId/payroll` recibe `{ desde, hasta, dias, subtotal, descuentos, adelanto, saldoAnterior, montoEntregado }`. Validaciones: montos ≥ 0, `desde <= hasta` y que el empleado exista. En `tx`, en este orden:

1. `total = round2(subtotal + saldoAnterior - descuentos - adelanto)` y **`diferencia = max(total - montoEntregado, 0)`**. Es la semántica de los `pago_diferencia` que el estático ya guardó en producción; NO la de 03.
2. `UPDATE asistencias SET asis_pagado = true WHERE usu_id=$1 AND asis_fecha BETWEEN $2 AND $3`.
3. `UPDATE descuentos_empleado SET desc_aplicado = true WHERE usu_id=$1 AND desc_fecha BETWEEN $2 AND $3`.
4. Si `adelanto > 0`, aplicar adelantos con el bucle de 03 §8.8.
5. Si `saldoAnterior > 0`, pagar los saldos pendientes **fila por fila**. No llamar a la función SQL `pagar_saldo_pendiente_empleado`: tiene un bug, porque su UPDATE no filtra por `sp_id`.
   - Leer: `SELECT sp_id, sp_monto - sp_pagado AS falta FROM saldos_pendientes_empleado WHERE usu_id=$1 AND sp_monto > sp_pagado ORDER BY sp_fecha FOR UPDATE`.
   - Pagar cada fila: `UPDATE saldos_pendientes_empleado SET sp_pagado = sp_pagado + $1 WHERE sp_id = $2`, con el mismo reparto que los adelantos.
6. `INSERT INTO pagos_empleado (...) RETURNING *` con las columnas de 03 §8.8, `pago_total_calculado = total` y `pago_diferencia = diferencia`.
7. Si `diferencia > 0.004`: `INSERT INTO saldos_pendientes_empleado (usu_id, sp_monto, sp_motivo, sp_registrado_por) VALUES ($1, $2, 'Pago parcial del período', $3)`.

`GET /employees/:usuId/payroll-preview?desde&hasta` calcula en SQL:

| Campo | Cálculo |
|---|---|
| `dias` | `count(*)` de `asistencias` con ese `usu_id`, `asis_fecha` en el rango, `asis_entrada IS NOT NULL` y `NOT asis_pagado` |
| `subtotal` | `dias * COALESCE(emp_pago_dia, 0)` |
| `descuentos` | `sum(desc_monto)` con `NOT desc_aplicado` y `desc_fecha` en el rango |
| `adelanto` | `sum(adel_monto - adel_aplicado)` donde `adel_monto > adel_aplicado` |
| `saldoAnterior` | `sum(sp_monto - sp_pagado)` donde `sp_monto > sp_pagado` |
| `total` | igual que en el paso 1 |

### 17.10 Módulos NestJS destino (`migracion/backend/src/modules/`)

| Módulo | Contenido |
|---|---|
| `auth/` | `auth.module.ts`, `auth.controller.ts`, `auth.service.ts`, `dto/auth.dto.ts` |
| `catalogo/` | `catalogo.module.ts`, `catalogo.controller.ts` (categorías, ingredientes, mesas, platos), `menu-dia.controller.ts`, `catalogo.service.ts`, `menu-dia.service.ts`, `dto/*.dto.ts` |
| `pedidos/` | `pedidos.module.ts`, `pedidos.controller.ts`, `pedidos.service.ts`, `pedido.mapper.ts` (+spec), `reglas/reglas-pedido.ts` (+spec), `dto/*.dto.ts` |
| `caja/` | `caja.module.ts`, `gastos.controller.ts`, `cash.controller.ts`, `caja.service.ts`, `dto/` |
| `empleados/` | `empleados.module.ts`, `empleados.controller.ts`, `asistencia.controller.ts`, `rrhh.controller.ts`, `clientes.controller.ts`, `empleados.service.ts`, `rrhh.service.ts`, `dto/` |
| `mensajes/` | `mensajes.module.ts` en un solo archivo (patrón de "módulo pequeño" de 01 A.4) |
| `reportes/` | `reportes.module.ts`, `reportes.controller.ts`, `reportes.service.ts`, `consultas.service.ts`, `excel.service.ts` (`/reports/export.xlsx`) |
| `recetas/` | `recetas.module.ts` en un solo archivo |
| `push/` | `push.module.ts` (`PushController`, `PushService`) |
| `realtime/` | `realtime.module.ts` (@Global), `realtime.gateway.ts`, `realtime.service.ts` |
| `sistema/` | `sistema.module.ts` (health, contratos, errores) |

`EmailService` va en `src/common/email/email.service.ts` y se registra en `CommonModule`.

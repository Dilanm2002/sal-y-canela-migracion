# Sal y Canela · API del POS (NestJS 11)

Backend del POS del restaurante Sal y Canela, reconstruido con la arquitectura de DescubreEC:
`createApp()` en `src/app.factory.ts`, módulos globales `CommonModule` y `RealtimeModule`, errores
RFC 7807, contrato OpenAPI con prueba de cobertura, idempotencia, bitácora y SQL parametrizado vía `DbService`.

Reemplaza a `migracion/server` (Fastify). **El esquema de la base no cambia**: es el de
`sql/BASE-DATOS-COMPLETA.sql`, y la API no ejecuta ALTER ni CREATE sobre tablas de negocio.

## Requisitos

- Node 24 (ver `.nvmrc`; `engines` exige >= 20.11)
- Un PostgreSQL que ya tenga el esquema de Sal y Canela: el contenedor local, la base de staging en Neon o, solo en despliegue, producción.

## Cómo correrlo

```bash
cd migracion/backend
npm ci
cp .env.example .env              # rellena DATABASE_URL y JWT_SECRET
npm run start:dev                 # http://localhost:3001  (Swagger en /api/docs, Redoc en /api/redoc)

npm run build && npm run start:prod   # modo producción: node dist/main
```

| Script | Qué hace |
|---|---|
| `npm run build` | Compila a `dist/` con `nest build` |
| `npm test` | Pruebas unitarias (`src/**/*.spec.ts`), incluida la cobertura del contrato OpenAPI |
| `npm run test:e2e` | Pruebas E2E (`test/e2e/*.e2e-spec.ts`) contra una base real; lee `TEST_DATABASE_URL` |
| `npm run contracts` | Regenera los `paths` de `contracts/salycanela-openapi.yaml` desde los decoradores de Swagger |
| `npm run lint` | ESLint sobre `src` y `test` |
| `npm run migration:run` | Aplica `src/database/sql/*` en modo baseline. En la base existente no hace falta |

### Pruebas E2E

Las suites levantan la API completa con `createApp()` sobre un puerto libre, incluido el WebSocket, y la
prueban con supertest y `ws`. **Nunca las apuntes a producción.**

```bash
TEST_DATABASE_URL='postgresql://…neon.tech/neondb?sslmode=require' npm run test:e2e
```

- Si no hay `TEST_DATABASE_URL` ni `DATABASE_URL`, las suites se omiten.
- Todo lo que crean usa usuarios `qa_xxxxxxxx` y nombres "QA". En `afterAll` se borran los pedidos, las facturas, los gastos, los cierres, los movimientos de RRHH, los mensajes, las recetas y las categorías que se crearon.
- Con `E2E_LOGS=true` se ven los logs de Nest.

| Suite | Qué cubre |
|---|---|
| `sistema` | `/health`, `/api/v1/health`, 404 RFC 7807, catálogo de errores y contratos, `SessionService`, WebSocket (cierre 1008 sin token) |
| `auth` | register, login, me, switch-role (D2), change-password, logout que revoca, google sin configurar |
| `pedidos` | Catálogo público y de admin, menú del día, mesas, pedido de invitado, exclusión de sopa (Segundo con $0.50 menos), stock, activos, prioridad, despachado, mesa y estado, `PUT items`, cobrar con Idempotency-Key, dividir, pago mixto, anular (repone stock), cobrados e historial, `/reports/consultas`, email-receipt, push y `waiter:called`, `orders:changed` por WebSocket |
| `caja` | Gastos y categorías, eliminar solo los de hoy, `expenses:changed`, `/cash/summary`, cierre idempotente |
| `empleados` | Alta, duplicados, cocinero exclusivo, meseros, clientes, asistencia (entrada, salida y completa), adelantos, descuentos, saldos, preview y pago de nómina idempotente, desactivar (revoca), baja |
| `mensajes-recetas` | Contacto público, anti-spam 429, bandeja y leídos, CRUD de recetas con permisos |
| `reportes` | Los 12 reportes, incluidos `export.xlsx` (zip válido) y la validación de fechas |

## Variables de entorno

Se validan al arrancar en `src/config/env.validation.ts`: si falta algo o un valor es inseguro, la API no arranca.

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | sí | Postgres. Con `neon.tech` o `sslmode=require` activa SSL solo (forzable con `DB_SSL`) |
| `JWT_SECRET` | sí | 32 caracteres aleatorios como mínimo. Se rechazan los valores de ejemplo |
| `JWT_EXPIRES_IN` | no | Por defecto `12h` |
| `PORT` | no | Por defecto 3001. Render lo inyecta |
| `NODE_ENV` | no | Con `production` se ignora cualquier `.env` y se exigen las reglas de producción |
| `FRONTEND_URL` | prod | Orígenes CORS separados por comas |
| `PUBLIC_URL` | no | Base de las URI `type` de los errores RFC 7807 |
| `TRUST_PROXY` | Render: `1` | Sin este valor, todas las tablets comparten la IP del balanceador en el limitador |
| `DB_POOL_MAX` | no | 10 en Render, 5 en desarrollo |
| `DB_MIGRATIONS_RUN` | no | Siempre `false` contra la base existente |
| `SEED_ON_START` | no | Debe ser `false` en producción |
| `ENABLE_DOCS` | no | En producción, Swagger y Redoc solo se publican con `true` |
| `LOG_REQUESTS`, `LOG_API_DB` | no | Log JSON por petición y guardado en `log_api` (por defecto apagado) |
| `RESEND_API_KEY` | no | Envío de la Nota de Venta por correo. Sin ella, `email-receipt` responde 502 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | no | Web Push para el llamado al mesero. Se configuran juntas |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | no | Login con Google. Se configuran juntas |
| `TEST_DATABASE_URL`, `E2E_LOGS` | solo pruebas | Base de staging para E2E |

## Despliegue en Render (Docker)

El `Dockerfile` es multi-stage: compila en `node:24-alpine` con las dependencias de desarrollo, y la imagen final
lleva solo `dist`, `node_modules` de producción, `contracts` y `public`. Corre como el usuario `node`.

1. En Render: **New → Web Service → repo**. Elige *Runtime: Docker*, *Root Directory* `migracion/backend` y *Dockerfile Path* `./Dockerfile`.
2. En *Health Check Path* pon `/api/v1/health`.
3. Variables: `NODE_ENV=production`, `DATABASE_URL` de producción, `JWT_SECRET` nuevo, `TRUST_PROXY=1`, `DB_POOL_MAX=10`, `DB_MIGRATIONS_RUN=false`, `SEED_ON_START=false`, `FRONTEND_URL=https://salycanela.lat,https://www.salycanela.lat` y, si aplica, Resend, VAPID y Supabase.
4. El WebSocket queda en `wss://<servicio>.onrender.com/api/v1/ws?token=<jwt>`. Render lo soporta sin configuración extra.
5. El `render.yaml` de `migracion/` todavía describe el servidor Fastify (`migracion/server`). Para cambiar al de Nest, apunta su `rootDir` a `migracion/backend`.

Prueba local de la imagen:

```bash
docker build -t salycanela-api .
docker run --rm -p 3001:3001 -e DATABASE_URL=… -e JWT_SECRET=… -e FRONTEND_URL=http://localhost:5173 salycanela-api
curl localhost:3001/api/v1/health
```

## Estructura

```
src/
  main.ts, app.factory.ts, app.module.ts
  config/           validación de entorno, proxy, versión
  common/           DbService, sesiones JWT y guards, scopes, filtro RFC 7807, idempotencia,
                    bitácora, correo, pipes, utilidades de fecha (hoyEc/horaEc)
  database/         migrador baseline (no se usa contra la base existente)
  modules/
    sistema/        /health, /contracts, /errores
    realtime/       WebSocket /api/v1/ws (orders:changed, products:changed, stock:changed,
                    expenses:changed, waiter:called, session:revoked)
    auth/  catalogo/  pedidos/  caja/  empleados/  mensajes/  recetas/  reportes/  push/
contracts/          salycanela-openapi.yaml, salycanela-asyncapi.yaml, operaciones-internas.json
test/e2e/           suites E2E
```

Todas las rutas van bajo `/api/v1`, excepto `GET /health`. El contrato completo está en `contracts/salycanela-openapi.yaml`
y se publica en `GET /api/v1/contracts/salycanela-openapi.yaml`.

## Decisiones de la API canónica (03 §17.1)

| | Decisión |
|---|---|
| **D1** | Los errores salen en **RFC 7807** (`application/problem+json`) con `ProblemDetailsFilter`. El mensaje en español va en `detail` y las validaciones en `errors[]`. Los servicios externos caídos responden 502. |
| **D2** | La sesión opera con **un rol activo**. Los scopes son los de ese rol, no la unión de todos, y `POST /auth/switch-role` emite un token nuevo y revoca el anterior. |
| **D3** | Se usa **SQL directo** y parametrizado, sin las RPC del esquema que dependen de `p_token`. Solo se reutilizan `gen_prefijo()` y `gen_fact_numero()`. |
| **D4** | Crear un pedido **valida y descuenta stock** dentro de la transacción con `FOR UPDATE`, sumando las líneas del mismo plato. Anular lo repone. Los platos sin fila en `productos` no se controlan. |
| **D5** | El body de `POST /pedidos` es el canónico de §17.3. Acepta `mesa`/`mesId` y `nombre`/`nombreInvitado`. |
| **D6** | El llamado al mesero emite `waiter:called { meseroId }` y solo se dispara con `POST /tables/call-waiter`. El WebSocket es unidireccional. |
| **D7** | Hay dos health checks: `GET /api/v1/health` (formato rico, el que usa Render) y `GET /health` (`{ ok, ts }`). |
| **D8** | `Idempotency-Key` es **obligatoria** en cobrar, dividir, anular, `POST /cash/close` y `POST /employees/:usuId/payroll`, y **opcional** en `POST /pedidos`. |
| **D9** | `ParseIdPipe` acepta `/^[A-Za-z0-9-]{3,64}$/`, porque producción tiene IDs de 3 a 9 dígitos y UUID. Las PK uuid usan `ParseUUIDPipe` y responden 400. |
| **D10** | "Hoy" siempre es la hora de Ecuador: `hoyEc()`/`horaEc()` en TypeScript y `HOY_EC` en SQL. Nunca se usa `CURRENT_DATE` ni `toISOString().slice(0,10)`. |
| **D11** | `BitacoraService` solo registra lo que los triggers `t_audit_*` no ven: login, login fallido, logout, cambio de rol, cambio de contraseña, cierre de caja y envío de nota por correo. |

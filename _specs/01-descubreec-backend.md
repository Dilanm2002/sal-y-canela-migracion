# 01 · Especificación de la arquitectura backend de DescubreEC (para replicarla en Sal y Canela)

Fuente leída: `C:/Users/nickb/Desktop/DescubreEC-Proyecto-Integrador/DescubreEC/backend` (src/, test/, scripts/, api/, contracts/, package.json, tsconfig*, nest-cli.json, .env.example, vercel.json, eslint, docker-compose), `docs/ARQUITECTURA.md`, `README.md` y `.github/workflows/{ci,keepalive}.yml`.

Este documento tiene dos partes:

- **Parte A**: cómo está hecho DescubreEC, con exactitud y con código literal donde hay que copiarlo.
- **Parte B**: cómo se traduce cada pieza a Sal y Canela sin cambiar el modelo de datos. El esquema real es `sql/BASE-DATOS-COMPLETA.sql`: IDs `text` con prefijo, `usuarios`, `roles`, `usuario_rol`, `sesion_jwt`, `audit_log`, `log_api` y `log_errores`, sin tabla `idempotencia` ni `evento`.

Regla para quien implemente: la arquitectura se copia (carpetas, nombres de archivos, patrones, formato de errores, bootstrap, tests, CI). El SQL, las tablas y las reglas de negocio salen del esquema de Sal y Canela. **No se crea ni se altera ninguna tabla del esquema `public`.**

---

## PARTE A — DescubreEC backend tal cual

### A.1 Stack y versiones (package.json)

- `name: "descubre-ec-atracciones-api"`, `version: "2.5.4"`, `private: true`, `license: "UNLICENSED"`, `engines.node: ">=20.11"`, `.nvmrc = 20`.
- El módulo es **CommonJS**: no hay `"type": "module"`, y tsconfig usa `module: commonjs`.
- Dependencias:
  `@nestjs/common ^11.1.0`, `@nestjs/core ^11.1.0`, `@nestjs/platform-express ^11.1.0`, `@nestjs/config ^4.0.0`, `@nestjs/jwt ^11.0.0`, `@nestjs/swagger ^11.2.0`, `@nestjs/throttler ^6.7.1`, `@nestjs/typeorm ^11.0.0`, `typeorm ^0.3.17`, `pg ^8.11.0`, `bcryptjs ^2.4.3`, `class-transformer ^0.5.1`, `class-validator ^0.14.0`, `dotenv ^16.6.1`, `helmet ^8.3.0`, `reflect-metadata ^0.1.13`, `rxjs ^7.8.1`, `sharp ^0.35.5`.
- Dependencias de desarrollo:
  `@nestjs/cli ^11`, `@nestjs/schematics ^11`, `@nestjs/testing ^11.1.0`, `@eslint/js ^9.39.5`, `eslint ^9.39.5`, `typescript-eslint ^8.71.0`, `globals ^17.12.0`, `jest ^30.5.2`, `ts-jest ^29.4.14`, `@types/jest ^30`, `supertest ^7.3.0`, `@types/supertest ^6`, `@types/express ^5`, `@types/multer ^1.4.13`, `@types/node ^20.3.1`, `@types/bcryptjs`, `js-yaml ^5.4.2`, `typescript ^5.1.3`.
- `overrides: { "@nestjs/swagger": { "js-yaml": "5.4.2" } }`.

**Importante:** el `DbService` NO usa `pg.Pool` directamente. Usa el `DataSource` de **TypeORM solo como pool y gestor de transacciones**, con `entities: []`, `synchronize: false` y `migrationsRun: false`. Todo el SQL se escribe a mano y con parámetros `$n`. `pg` es el driver que TypeORM usa por debajo, y también lo usa directamente `scripts/verificar-modelo.js`.

### A.2 Scripts npm (literal)

```json
"build": "nest build",
"vercel-build": "nest build && node dist/database/run-migrations.js",
"format": "prettier --write \"src/**/*.ts\"",
"start": "nest start",
"start:dev": "nest start --watch",
"start:debug": "nest start --debug --watch",
"start:prod": "node dist/main",
"migration:run": "nest build && node dist/database/run-migrations.js",
"lint": "eslint \"src/**/*.ts\"",
"test": "jest",
"test:cov": "jest --coverage",
"seed": "nest build && node dist/seed/run-seed.js",
"db:verify": "node scripts/verificar-modelo.js",
"test:e2e": "jest --config test/jest-e2e.json --runInBand",
"postinstall": "node scripts/vendor-docs.js"
```

Configuración de Jest dentro de package.json:

```json
"jest": { "moduleFileExtensions": ["js","json","ts"], "rootDir": "src", "testRegex": ".*\\.spec\\.ts$",
          "transform": { "^.+\\.ts$": "ts-jest" }, "testEnvironment": "node" }
```

### A.3 Configuración de compilación

`tsconfig.json`:

```json
{ "compilerOptions": { "module": "commonjs", "declaration": true, "removeComments": true,
  "emitDecoratorMetadata": true, "experimentalDecorators": true, "allowSyntheticDefaultImports": true,
  "target": "es2021", "sourceMap": true, "outDir": "./dist", "rootDir": "./src", "incremental": true,
  "skipLibCheck": true, "strict": false, "strictPropertyInitialization": false, "strictNullChecks": true,
  "noImplicitAny": true, "strictBindCallApply": true, "forceConsistentCasingInFileNames": true,
  "noFallthroughCasesInSwitch": true },
  "include": ["src/**/*.ts"], "exclude": ["node_modules", "dist"] }
```

`tsconfig.build.json`:

```json
{ "extends": "./tsconfig.json", "exclude": ["node_modules", "dist", "src/**/*.spec.ts"] }
```

`nest-cli.json` copia los `.sql` a `dist`:

```json
{ "$schema": "https://json.schemastore.org/nest-cli", "collection": "@nestjs/schematics", "sourceRoot": "src",
  "compilerOptions": { "deleteOutDir": true,
    "assets": [{ "include": "database/sql/*.sql", "outDir": "dist" }], "watchAssets": true } }
```

`eslint.config.mjs` (flat config):

```js
// @ts-check
import eslint from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.jest } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    } },
  { files: ['api/**/*.js'], languageOptions: { sourceType: 'commonjs' }, rules: { '@typescript-eslint/no-require-imports': 'off' } },
);
```

Otros archivos:

- `.gitignore` incluye `/dist`, `/node_modules`, `/coverage`, `.env*`, `.vercel` y `/public/vendor/swagger-ui/`.
- `.dockerignore` contiene `node_modules`, `dist`, `.env`, `.git` y `*.md`.
- `docker-compose.yml` levanta `postgres:16` con el puerto `'${DB_PORT:-5433}:5432'`, `POSTGRES_DB=booking_db`, usuario y clave `postgres`/`postgres`, el volumen `pgdata` y `restart: unless-stopped`.

### A.4 Árbol de carpetas completo (backend/)

```
backend/
├── .env.example  .gitignore  .dockerignore  .nvmrc  README.md
├── api/index.js                      # entrada serverless de Vercel (JS plano, CommonJS)
├── contracts/
│   ├── atracciones-openapi.yaml      # contrato REST normativo (API-First, OpenAPI 3.0.3)
│   ├── atracciones-asyncapi.yaml     # eventos de dominio (AsyncAPI 2.6.0)
│   ├── atracciones.graphql           # subgrafo Federation 2
│   ├── atracciones.proto             # gRPC
│   └── operaciones-internas.json     # rutas implementadas que NO están en el contrato (las usa contract-coverage.spec)
├── docker-compose.yml  eslint.config.mjs  nest-cli.json  package.json  package-lock.json
├── public/
│   ├── img/ (+ w480/, w960/ variantes .webp) ; uploads/.gitkeep
│   └── vendor/redoc-2.1.5/redoc.standalone.js (+LICENSE)   # swagger-ui/ se genera en postinstall
├── scripts/
│   ├── vendor-docs.js                # copia swagger-ui-dist → public/vendor/swagger-ui
│   └── verificar-modelo.js           # ejecuta database/02_verificacion.sql con pg.Client
├── src/
│   ├── main.ts                       # servidor local
│   ├── app.factory.ts                # createApp(): todo el bootstrap (compartido con api/index.js)
│   ├── app.module.ts
│   ├── contract-coverage.spec.ts     # contrato OpenAPI vs rutas reales
│   ├── common/
│   │   ├── common.module.ts          # @Global, exporta todos los providers comunes + JwtModule
│   │   ├── auth/  auth.decorators.ts  jwt-auth.guard.ts  scopes.ts  session.service.ts  dpop.ts (+ *.spec.ts)
│   │   ├── db/    db.service.ts  bitacora.service.ts  catalogos.service.ts  eventos.ts
│   │   ├── dto/   base-response.dto.ts  paginated-response.dto.ts  pagination-query.dto.ts
│   │   ├── errors/problem-types.ts (+spec)
│   │   ├── filters/problem-details.filter.ts (+spec)
│   │   ├── guards/idempotency-key.guard.ts
│   │   ├── http/cache-publico.ts      # interceptor + decorador @CachePublico(seg)
│   │   ├── idempotency/idempotency.service.ts (+spec)
│   │   ├── logging/json-logger.ts
│   │   ├── pipes/parse-id.pipe.ts
│   │   ├── storage/storage.service.ts  media.ts (+specs)
│   │   └── utils/hateoas.ts  sql.ts  transform.ts  validators.ts (+specs)
│   ├── config/ env.validation.ts  proxy.ts  version.ts (+ un .spec.ts por archivo)
│   ├── database/
│   │   ├── migrator.ts  migraciones.service.ts  run-migrations.ts  imagenes-storage.ts (+specs)
│   │   └── sql/001_modelo_relacional.sql … 006_proveedores.sql
│   ├── modules/
│   │   ├── atracciones/  (controllers, services, mapper, modelo.ts, compras.ts, dto/, utils/)
│   │   ├── auth/         auth.module.ts  auth.controller.ts  auth.service.ts  dto/auth.dto.ts
│   │   ├── contacto/     contacto.module.ts        (DTO + service + controller + module en UN archivo)
│   │   ├── integracion/  integracion.module.ts     (Eventos, Contratos y Errores en un archivo)
│   │   └── proveedores/  proveedores.module.ts     (todo en un archivo)
│   └── seed/ seed.service.ts  seed-data.ts  run-seed.ts
├── test/
│   ├── jest-e2e.json
│   └── e2e/ helpers.ts  auth.e2e-spec.ts  catalogo.e2e-spec.ts  catalogo-admin.e2e-spec.ts  dpop.e2e-spec.ts  proveedores.e2e-spec.ts  reservas.e2e-spec.ts
├── tsconfig.json  tsconfig.build.json
└── vercel.json
```

Convenciones que se observan:

- Los módulos grandes usan carpeta con `x.module.ts`, `x.controller.ts`, `x.service.ts`, `dto/*.dto.ts`, `utils/` y un `x.mapper.ts`.
- Los módulos pequeños van en **un solo archivo** `x.module.ts` con DTOs, service, controller y `@Module`.
- Los tests unitarios `*.spec.ts` van junto al archivo que prueban. Los e2e van en `test/e2e/*.e2e-spec.ts`.
- Los comentarios y mensajes están en español. Muchos llevan el código de hallazgo de auditoría (SEG-xxx, OPS-xxx).

### A.5 `src/main.ts` (literal)

```ts
import { createApp } from './app.factory';

async function bootstrap() {
  const app = await createApp();
  // Cierre ordenado: ante SIGTERM termina las peticiones y cierra el pool de Postgres (OPS-004)
  app.enableShutdownHooks();
  await app.listen(process.env.PORT || 3000);
}
bootstrap();
```

### A.6 `src/app.factory.ts`: el bootstrap completo (replicar literal)

Orden exacto de lo que hace `createApp(): Promise<NestExpressApplication>`:

1. Crea la app con `prod = process.env.NODE_ENV === 'production'`:
   `NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false, bodyParser: true, ...(prod ? { logger: new JsonLogger() } : {}) })`.
2. Configura el proxy: `const proxy = confianzaProxy(process.env.TRUST_PROXY, !!process.env.VERCEL); if (proxy !== false) app.set('trust proxy', proxy); app.disable('x-powered-by');`.
3. Añade el middleware **X-Request-Id**. Va antes del body parser para que los 413 y los JSON inválidos también lleven `request_id`:
   ```ts
   app.use((req: Request & { id?: string }, res: Response, next: NextFunction) => {
     const entrante = req.header('x-request-id');
     req.id = entrante && /^[\w-]{8,64}$/.test(entrante) ? entrante : randomUUID();
     res.setHeader('X-Request-Id', req.id);
     next();
   });
   if (prod || process.env.LOG_REQUESTS === 'true') app.use(registroPeticiones);
   ```
4. Limita los cuerpos: `app.useBodyParser('json', { limit: '100kb' }); app.useBodyParser('urlencoded', { limit: '100kb', extended: true });`.
5. Configura **helmet** con CSP estricta:
   ```ts
   app.use(helmet({
     contentSecurityPolicy: { directives: {
       defaultSrc: ["'self'"],
       imgSrc: ["'self'", 'data:', 'https://*.supabase.co', 'https://validator.swagger.io', 'https://cdn.redoc.ly'],
       scriptSrc: ["'self'"], workerSrc: ["'self'", 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"],
       connectSrc: ["'self'"], frameAncestors: ["'none'"], objectSrc: ["'none'"] } },
     crossOriginResourcePolicy: { policy: 'cross-origin' },
     crossOriginEmbedderPolicy: false,
   }));
   ```
6. Fija el prefijo global: `app.setGlobalPrefix('api/v1');`. No se usa `app.enableVersioning`: la versión vive en el prefijo de la URL y en `API_VERSION` (SemVer).
7. Configura **CORS** con una lista explícita sacada de `FRONTEND_URL`, separada por comas:
   ```ts
   const origins = (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',').map((o) => o.trim())
     .filter((o) => /^https?:\/\/[^\s/]+$/.test(o));
   app.enableCors({ origin: origins, methods: ['GET','POST','PUT','PATCH','DELETE'],
     allowedHeaders: ['Content-Type','Authorization','DPoP','Idempotency-Key','X-Request-Id'],
     exposedHeaders: ['Location','X-API-Deprecation-Date','X-Total-Count','X-Request-Id','Retry-After'],
     maxAge: 86400 });
   ```
8. Sirve los estáticos: `app.useStaticAssets(join(process.cwd(), 'public'), { maxAge: '7d', dotfiles: 'deny', index: false, setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') });`.
9. Registra el **ValidationPipe** global: `new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`.
10. Registra el **filtro global**: `app.useGlobalFilters(new ProblemDetailsFilter());`. No hay interceptores globales. El único interceptor es `CachePublico`, que se aplica por ruta.
11. Monta **Swagger y Redoc** solo si `ENABLE_DOCS === 'true'` o `NODE_ENV !== 'production'`:
    ```ts
    const config = new DocumentBuilder().setTitle('Descubre EC - API de Atracciones')
      .setDescription('…').setVersion(API_VERSION).addBearerAuth().build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
    app.getHttpAdapter().get('/api/redoc', (_req, res) => { res.type('html').send(`<!doctype html>…
      <redoc spec-url="/api/v1/contracts/atracciones-openapi.yaml" hide-download-button="false"></redoc>
      <script src="/vendor/redoc-2.1.5/redoc.standalone.js"></script>…`); });
    ```
    Swagger (`/api/docs`) muestra la implementación. Redoc (`/api/redoc`) muestra el contrato YAML publicado.
12. Devuelve `app` sin llamar a `listen`, porque `main.ts` y `api/index.js` lo usan cada uno a su manera.

También exporta `export { API_VERSION };`.

### A.7 `src/app.module.ts`

```ts
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'],
      ignoreEnvFile: process.env.NODE_ENV === 'production', validate: validateEnv }),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    TypeOrmModule.forRootAsync({ imports: [ConfigModule], inject: [ConfigService],
      useFactory: (c: ConfigService) => { const prod = c.get('NODE_ENV') === 'production'; return {
        type: 'postgres' as const, url: c.get<string>('DATABASE_URL'), entities: [], synchronize: false, migrationsRun: false,
        ssl: c.get<string>('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false,
        extra: { max: Number(c.get<string>('DB_POOL_MAX', prod ? '1' : '5')), connectionTimeoutMillis: 10000 },
        retryAttempts: prod ? 1 : 9, retryDelay: 2000 }; } }),
    CommonModule,
    AtraccionesModule, AuthModule, ContactoModule, IntegracionModule, ProveedoresModule,
  ],
  controllers: [],
  providers: [MigracionesService, SeedService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
```

- **Throttling:** el límite global es de 120 peticiones por minuto por IP y lo aplica `ThrottlerGuard` como `APP_GUARD`. Las rutas sensibles lo endurecen con `@Throttle({ default: { limit, ttl } })`:

  | Ruta | Límite |
  |---|---|
  | login | 5 / 60 000 ms |
  | registro | 5 / 3 600 000 ms |
  | google | 10 / 60 000 ms |
  | cambiar contraseña | 5 / 60 000 ms |
  | contacto | 5 / 600 000 ms |
  | subidas | 30 / 3 600 000 ms |
  | solicitud de proveedor | 5 / 3 600 000 ms |

  Un 429 pasa por el filtro y sale como `code: 'RATE_LIMITED'`. ThrottlerGuard añade `Retry-After`, que CORS expone.
- Cada módulo de dominio importa `CommonModule`, aunque sea `@Global`. Por ejemplo, AtraccionesModule lo hace de forma explícita.

### A.8 `common/common.module.ts`

```ts
const PROVIDERS = [DbService, CatalogosService, BitacoraService, IdempotencyService, IdempotencyKeyGuard,
  JwtAuthGuard, OptionalJwtGuard, StorageService, SessionService];
@Global()
@Module({
  imports: [JwtModule.registerAsync({ global: true, inject: [ConfigService], useFactory: (config: ConfigService) => ({
    secret: config.getOrThrow<string>('JWT_SECRET'),
    signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN', '2h') as JwtSignOptions['expiresIn'] } }) })],
  providers: PROVIDERS,
  exports: [...PROVIDERS, JwtModule],
})
export class CommonModule {}
```

### A.9 `common/db/db.service.ts` (acceso a datos; replicar la API)

```ts
export interface Sql {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
}
// TypeORM devuelve [filas, n] en UPDATE/DELETE; se normaliza a filas:
export function filas<T>(resultado: unknown): T[] {
  if (Array.isArray(resultado) && resultado.length === 2 && Array.isArray(resultado[0]) && typeof resultado[1] === 'number')
    return resultado[0] as T[];
  return resultado as T[];
}
class ManagerSql implements Sql { constructor(private readonly m: EntityManager) {}
  async query<T>(sql, params = []) { return filas<T>(await this.m.query(sql, params)); }
  async one<T>(sql, params = []) { return (await this.query<T>(sql, params))[0] ?? null; } }

@Injectable()
export class DbService implements Sql {
  private readonly base: ManagerSql;
  constructor(readonly ds: DataSource) { this.base = new ManagerSql(ds.manager); }
  query<T>(sql: string, params: unknown[] = []) { return this.base.query<T>(sql, params); }
  one<T>(sql: string, params: unknown[] = []) { return this.base.one<T>(sql, params); }
  /** Transacción: todo lo que haga fn con tx se confirma o se revierte junto. */
  tx<T>(fn: (tx: Sql) => Promise<T>): Promise<T> { return this.ds.transaction((m) => fn(new ManagerSql(m))); }
}
export class Params { readonly values: unknown[] = []; add(v: unknown): string { this.values.push(v); return `$${this.values.length}`; } }
export const HOY_EC = `(now() AT TIME ZONE 'America/Guayaquil')::date`;
export const num = (v: unknown): number => Math.round(Number(v ?? 0) * 100) / 100;
```

Patrones de uso:

- Los servicios reciben `DbService`. Los métodos auxiliares aceptan `sql: Sql = this.db` para funcionar dentro o fuera de una transacción.
- Para un WHERE o SET dinámico se crea `const p = new Params()`, se agregan condiciones con `` `col = ${p.add(v)}` `` y se ejecuta `db.query(sql, p.values)`.
- Para bloquear se usa `SELECT … FOR UPDATE` dentro de `db.tx`.
- Para reintentar un código único se usa `SAVEPOINT x / RELEASE / ROLLBACK TO SAVEPOINT x` (ver `compras.ts`).
- Columnas renombradas a camelCase con alias: `u.usu_creado_en AS "createdAt"`, `usu_id::text AS id`.

**Pool:** lo gestiona TypeORM con `extra.max = DB_POOL_MAX`: 1 en producción serverless y 5 en desarrollo. `connectionTimeoutMillis` vale 10000. Con 1 conexión no se puede pedir una segunda dentro de una transacción. Por eso `CatalogosService.precargar()` se llama ANTES de `db.tx(...)`.

### A.10 `common/db/catalogos.service.ts`

`CatalogosService implements OnModuleInit` cachea en memoria los catálogos fijos y los expone como `Map` código→id:

- La caché vive en `private cache: Promise<{...}> | null`. Se llena con `cargar()`, que hace un `??=` sobre una promesa con `Promise.all` de 3 SELECT. Si falla, vuelve a `null` y lanza el error.
- `onModuleInit()` llama a `this.cargar().catch(() => undefined)`.
- `precargar()` se usa antes de abrir una transacción.
- `estado(codigo)`, `metodoPago(codigo)` y `rol(nombre)` lanzan `InternalServerErrorException('Falta el … en el catálogo de la base.')` si el código no existe.

### A.11 `common/db/bitacora.service.ts` (auditoría)

```ts
@Injectable() export class BitacoraService {
  private readonly logger = new Logger('Bitacora');
  constructor(private readonly db: DbService) {}
  async registrar(usuId: string|null|undefined, accion: string, entidad: string, entidadId: string|number|null,
                  detalle?: Record<string, unknown>, sql: Sql = this.db) {
    try { await sql.query('INSERT INTO bitacora (usu_id, bit_accion, bit_entidad, bit_entidad_id, bit_detalle) VALUES ($1,$2,$3,$4,$5)',
      [usuId ?? null, accion.slice(0,60), entidad.slice(0,60), entidadId == null ? null : String(entidadId), detalle ? JSON.stringify(detalle) : null]);
    } catch (e) { this.logger.warn(`No se pudo registrar ${accion} ${entidad}: ${(e as Error).message}`); }
  }
}
```

Nunca interrumpe la operación principal. Las acciones se escriben en mayúsculas: `'REGISTRO'`, `'CREAR'`, `'ACTUALIZAR'`, `'CAMBIO_PASSWORD'`, `'REGISTRO_GOOGLE'`. Al registrar se quita la contraseña del detalle (`password: '(cambiada)'`).

### A.12 `common/db/eventos.ts` (Transactional Outbox)

- `EVENTOS` es un objeto `as const` con los tipos de evento, del estilo `'atracciones.reserva.creada'`.
- `type TipoEvento`.
- `emitirEvento(tx: Sql, tipo, agregado, agregadoId, datos)` hace un INSERT en `evento` **con la misma `tx`** del cambio de negocio.
- Existe una variante que arma el JSON desde la base sin PII.
- `IntegracionModule` publica el feed con `GET /eventos?after=&limit=&order=&type=`, que exige `admin:full`.

### A.13 `common/auth/`

**`scopes.ts`**

- `SCOPES` es un objeto `as const` con los scopes OAuth2 (`attractions:read|book|cancel|write|manage`, `admin:full`).
- `type Scope`.
- `enum Rol { ADMIN, OPERADOR, CLIENTE }`.
- `SCOPES_POR_ROL: Record<Rol, Scope[]>`.
- `PRIORIDAD: Rol[]`.
- `rolPrincipal(roles: string[]): Rol` devuelve el de más privilegios, o CLIENTE por defecto.
- `scopesDe(roles: string[]): Scope[]` es la unión deduplicada de los scopes de todos los roles válidos. Si no hay ninguno válido, usa CLIENTE.
- Interfaz `AuthUser { sub: string; cnf?: {jkt}; email; nombre; rol: Rol; roles?: Rol[]; scope: Scope[]; operador?: number|null; jti?: string }`.
- `esAdmin(u)`.

**`auth.decorators.ts`** (literal)

```ts
export const SCOPES_KEY = 'required_scopes';
export const Scopes = (...scopes: Scope[]) => SetMetadata(SCOPES_KEY, scopes);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
  ctx.switchToHttp().getRequest().user);
```

**`jwt-auth.guard.ts`**

- `extractToken(req)` acepta `Bearer <t>` o `DPoP <t>`.
- `JwtAuthGuard.canActivate` hace lo siguiente:
  1. Sin token → `UnauthorizedException('Debes iniciar sesión para realizar esta acción.')`.
  2. Llama a `jwt.verifyAsync<AuthUser>(token)`. Si falla → `401 'Tu sesión expiró. Vuelve a iniciar sesión.'`.
  3. Llama a `exigirPosesion` (DPoP, solo si el token trae `cnf.jkt`).
  4. Llama a `sessions.resolver(payload)`. Si devuelve null → `401 'Tu cuenta ya no está activa. Contacta al administrador.'`.
  5. Asigna `req.user = user`. Los roles y scopes son los **recalculados desde la base**, no los del token.
  6. Lee `reflector.getAllAndOverride<Scope[]>(SCOPES_KEY, [handler, class])`. Si faltan scopes → `ForbiddenException(\`No tienes permisos suficientes (requiere: ${missing.join(', ')}).\`)`.
- `OptionalJwtGuard` hace lo mismo pero nunca lanza. Si algo falla, deja `req.user = undefined`.
- Ambos guards son providers de CommonModule y se usan con `@UseGuards(JwtAuthGuard)` en la clase o en el método, junto con `@Scopes(...)`.

**`session.service.ts`** (revocación sin caché)

- `hashToken = sha256 hex`.
- `resolver(payload)`:
  - Exige que `payload.jti` exista y que `sub` sea numérico.
  - En **un** SELECT obtiene `activo`, `vigente = NOT ses_revocada AND ses_expira_en > now()`, los `roles` (`array_agg` de usuario_rol JOIN rol WHERE rol_activo) y el `operador`.
  - Si no está activo, no está vigente o no tiene roles → `null`.
  - Si todo está bien devuelve `{ ...payload, rol: rolPrincipal(roles), roles, scope: scopesDe(roles), operador }`.
- `crear(sesId, usuId, token, expiraEn, ip?, userAgent?)`:
  - INSERT en `sesion` con el hash del token, `ip.slice(0,45)` y `userAgent.slice(0,255)`.
  - Con probabilidad 0.05 purga las sesiones vencidas hace más de 7 días.
- `revocar(sesId)` ejecuta `UPDATE … SET ses_revocada = TRUE WHERE ses_id = $1`.
- `revocarTodas(usuId, excepto?)` usa `… AND ses_id IS DISTINCT FROM $2`.
- `invalidar()` no hace nada. Está por compatibilidad: **no hay caché en memoria**, a propósito, para que la revocación sea inmediata en todas las instancias.
- Cuándo se revoca:
  - `logout` revoca el `jti` actual.
  - Cambiar la contraseña revoca todas las sesiones menos la actual.
  - Desactivar un usuario o cambiarle la contraseña desde el admin revoca todas.

**`dpop.ts`** implementa DPoP (RFC 9449, `verificarPruebaDpop`, `huellaJwk`, `hashAth`). Es opcional: solo actúa si el token trae `cnf.jkt`. Para Sal y Canela **no es obligatorio replicarlo** (ver B.6).

**Emisión del token** (`AuthService.emitirToken`):

1. Calcula `jti = randomUUID()`.
2. Arma el payload `{ sub, email, nombre, rol, scope, operador, jti }` y firma con `jwt.signAsync`.
3. Lee `exp` con `jwt.decode`.
4. Llama a `sessions.crear(jti, …, new Date(exp*1000), ip, ua)`.
5. Devuelve `{ access_token, token_type: 'Bearer'|'DPoP', expires_at: ISO, scope: scopes.join(' '), user: UsuarioPublico }`.

Para el login:

- Si el correo no existe o la clave está mal, el mensaje es el mismo: `401 'Correo o contraseña incorrectos.'`.
- Un usuario inactivo recibe `403`.
- bcrypt usa `BCRYPT_ROUNDS = 10`.
- El contexto se arma con `{ ip: req.ip, userAgent: req.header('user-agent'), jkt }`.

### A.14 Errores: `common/errors/problem-types.ts` y `common/filters/problem-details.filter.ts`

**Catálogo** `PROBLEMAS: Record<string, { titulo; descripcion; status }>`. Claves: `validation`(400), `invalid-value`(400), `constraint`(400), `in-use`(409), `duplicate`(409), `missing-idempotency-key`(400), `invalid-idempotency-key`(400), `idempotency-conflict`(409), `idempotency-in-progress`(409), `internal`(500), `'400'`, `'401'`, `'403'`, `'404'`, `'409'`, `'413'`, `unavailable`(503), `'429'`.

```ts
const base = () => `${(process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/api/v1/errores`;
export const tipoError = (slug: string | number) => `${base()}/${String(slug)}`;
```

Las URIs son resolubles: `ErroresController` (`@Controller('errores')`) responde a `GET /errores` (la lista) y a `GET /errores/:tipo` con `{ type, status, title, description }`.

**Filtro** `@Catch() class ProblemDetailsFilter implements ExceptionFilter`. Títulos por defecto:

```ts
private static readonly TITLES: Record<number,string> = { 400:'Solicitud inválida', 401:'No autenticado', 403:'Acceso denegado',
  404:'Recurso no encontrado', 409:'Conflicto', 413:'Archivo demasiado grande', 429:'Demasiadas solicitudes',
  422:'No se pudo procesar la solicitud', 500:'Error interno del servidor' };
```

Reglas, en este orden:

1. **`HttpException`**: `status = getStatus()`, `payload = getResponse()`.
   - Si el payload ya trae `type` y `title`, se copia tal cual.
   - Si `payload.message` es un array (class-validator):
     `{ type: tipoError('validation'), title: 'Datos de entrada inválidos', detail: messages[0], code: 'VALIDATION_FAILED', errors: messages.map(m => ({ field: m.split(' ')[0], message: m })) }`.
     Los mensajes de los DTO **empiezan con el nombre del campo** (`'email no tiene un formato válido'`) para que `field` funcione.
   - En cualquier otro caso: `{ type: tipoError(status), title: TITLES[status] ?? 'Error', detail: message, ...(code ? {code} : {}) }`.
     Para incluir un code se lanza, por ejemplo, `new ConflictException({ message, code })`.
2. **`QueryFailedError` (TypeORM)**: se lee `driverError.code`.
   - `22P02`, `22007` o `22008` → 400, `invalid-value`, `code VALIDATION_FAILED`, detail `'Uno de los valores enviados no tiene el formato esperado.'`.
   - `23514`, `23502`, `22001` o `22003` → 400, `constraint`, `code CONSTRAINT_VIOLATION`, más `constraint: driverError.constraint`.
   - `23503` → 409, `in-use`, `code FOREIGN_KEY`.
   - `23505` → 409, `duplicate`, `code DUPLICATE`, detail `'Ya existe un registro con esos datos únicos.'`.
3. **Error 4xx de http-errors** (body-parser), cuando `expose === true` y el status está entre 400 y 499: se conserva el status. Si es 413, el detail fijo es `'El cuerpo de la solicitud supera el tamaño máximo permitido (100 kB).'`.
4. **Cualquier otro error**: se registra `logger.error(\`[${req.id ?? '-'}] ${stack}\`)` y se responde 500 con `{ type: tipoError('internal'), title: 'Error interno del servidor', detail: 'Ocurrió un error inesperado. Intenta nuevamente en unos minutos.' }`. **Nunca se filtra el mensaje interno.**
5. **429**: se sobrescriben `detail = 'Hiciste demasiadas solicitudes seguidas. Espera un momento e intenta de nuevo.'` y `code = 'RATE_LIMITED'`.
6. **Respuesta** (literal):
   ```ts
   res.status(status).type('application/problem+json')
      .json({ ...body, status, instance: req.originalUrl, ...(requestId ? { request_id: requestId } : {}) });
   ```

Ejemplo del formato final de un error de validación:

```json
{ "type": "http://localhost:3000/api/v1/errores/validation", "title": "Datos de entrada inválidos",
  "detail": "email no tiene un formato válido", "code": "VALIDATION_FAILED",
  "errors": [{ "field": "email", "message": "email no tiene un formato válido" }],
  "status": 400, "instance": "/api/v1/auth/register", "request_id": "3b9…" }
```

### A.15 Idempotencia

**`guards/idempotency-key.guard.ts`** (`IdempotencyKeyGuard`):

- Exige la cabecera `idempotency-key` con formato UUID: `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`.
- Si falta o viene vacía, lanza `HttpException({ type: tipoError('missing-idempotency-key'), title: 'Falta la cabecera Idempotency-Key', status: 400, detail: …, code: 'VALIDATION_FAILED' }, 400)`.
- Si el formato es inválido, lanza el mismo error con `invalid-idempotency-key`. **No refleja el valor recibido.**
- Se usa así: `@UseGuards(JwtAuthGuard, IdempotencyKeyGuard)`, `@ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })` y `@Headers('idempotency-key') key: string`.

**`idempotency/idempotency.service.ts`** (`IdempotencyService.execute<T>(key, operacion, sujeto, payload, fn, ref?)`):

1. Calcula el hash `sha256(JSON.stringify(payload ?? {}))`.
2. Intenta reservar la clave de forma atómica, con TTL de 24 h:
   `INSERT INTO idempotencia (...) VALUES ($1,$2,$3,$4,'IN_PROGRESS', now()+make_interval(hours=>$5)) ON CONFLICT (idem_clave, idem_sujeto) DO NOTHING RETURNING idem_clave`.
3. Si no la reservó:
   - Operación o hash distintos → 409 `IDEMPOTENCY_CONFLICT`.
   - Estado distinto de DONE → 409 `IDEMPOTENCY_IN_PROGRESS`.
   - DONE → devuelve la respuesta guardada, o `ref.reconstruir(ref)`.
4. Si la reservó, ejecuta `fn()`, hace `UPDATE … SET idem_estado='DONE', idem_response=$3` y devuelve el resultado. Si `fn` falla, borra la fila con DELETE y relanza el error.
5. Los conflictos se lanzan como `ConflictException({ type: tipoError(code.toLowerCase().replace(/_/g,'-')), title: 'Conflicto de idempotencia', detail, code })`.
6. Purga los registros caducados con probabilidad 0.02.

### A.16 `common/logging/json-logger.ts`

- `escribir(nivel, msg, extra)` escribe una línea JSON `{ time, level, msg, ...extra }` en console.error, console.warn o console.log según el nivel.
- `class JsonLogger implements LoggerService` implementa log, error, warn, debug y verbose, y llama a `escribir` con `{ context, trace }`. Solo se activa en producción.
- `export const metricas = { inicio: Date.now(), peticiones: 0, errores4xx: 0, errores5xx: 0, lentas: 0 }`. Aparece en `/health`.
- `registroPeticiones(req, res, next)` es un middleware que mide con `process.hrtime.bigint()`. En `res.on('finish')` actualiza `metricas` (marca como lenta toda petición de más de 2000 ms) y escribe `'request'` con `{ request_id, method, path, status, duration_ms }`.
- **Nunca registra cuerpos, query strings ni cabeceras.**

### A.17 Pipes, DTO base, utilidades y transformaciones

- `pipes/parse-id.pipe.ts`: `ParseIdPipe implements PipeTransform<string,string>` valida `/^[1-9]\d{0,17}$/`. Si no cumple, lanza `BadRequestException('El identificador debe ser un número entero positivo.')`. Se usa como `@Param('id', ParseIdPipe) id: string`. Para UUID se usa `ParseUUIDPipe`.
- `dto/pagination-query.dto.ts`:
  ```ts
  export class PaginationQueryDto {
    @ApiPropertyOptional({ description: 'Página actual', default: 1, minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
    @ApiPropertyOptional({ description: 'Elementos por página', default: 10, minimum: 1, maximum: 200 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number = 10;
  }
  ```
  Los listados la extienden (`class ListXQueryDto extends PaginationQueryDto { … }`).
- `dto/paginated-response.dto.ts`: `PaginatedResponseDto<T> { data: T[]; meta: { totalItems, itemCount, itemsPerPage, totalPages, currentPage }; _links: { first, previous?, next?, last } }`.
- `dto/base-response.dto.ts`: `BaseResponseDto { _links?: Record<string, Link> }`, documentado con `@ApiPropertyOptional`.
- `utils/hateoas.ts` (literal):
  ```ts
  export const API_PREFIX = '/api/v1';
  export interface Link { href: string; method: 'GET'|'POST'|'PUT'|'PATCH'|'DELETE'; }
  export const link = (path: string, method: Link['method'] = 'GET'): Link => ({ href: `${API_PREFIX}${path}`, method });
  export function paginate<T>(data: T[], totalItems: number, page: number, limit: number, basePath: string, extraQuery = '') {
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const q = (p: number) => `${API_PREFIX}${basePath}?page=${p}&limit=${limit}${extraQuery}`;
    return { data, meta: { totalItems, itemCount: data.length, itemsPerPage: limit, totalPages, currentPage: page },
      _links: { first: q(1), ...(page > 1 ? { previous: q(page - 1) } : {}), ...(page < totalPages ? { next: q(page + 1) } : {}), last: q(totalPages) } };
  }
  ```
  Hay un segundo estilo de paginación más ligero: el servicio devuelve `{ rows, total }` y el controlador hace `res.setHeader('X-Total-Count', String(total)); return rows;` usando `@Res({ passthrough: true }) res: Response`.
- `utils/sql.ts`: `export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => \`\\${c}\`);`. Se usa como `ILIKE $n ESCAPE '\\'` con `p.add(\`%${escapeLike(q)}%\`)`.
- `utils/transform.ts`: `trim` y `lower` para `@Transform(trim)` y `@Transform(lower)`.
- `utils/validators.ts` contiene las reglas del dominio:
  - Funciones: `esCedulaEc`, `esRucEc`, `esTextoLegible`, `maxDigitosSeguidos`.
  - Constantes: `RE_TELEFONO_EC = /^(09\d{8}|0[2-7]\d{7})$/`, `MSG_TELEFONO_EC`, `RE_NOMBRE_PERSONA`.
  - Decoradores propios hechos con `registerDecorator`: `ContieneLetras`, `SinNumerosLargos(max)`, `EsDocumentoEc`, `EsRucEc` y `FechaFutura(diasMax)`.
  - El helper interno es `decorador(nombre, validar, mensaje, opciones)`, con `message: mensaje.replace('$property', propiedad)`.
  - El frontend replica las mismas reglas en `frontend/src/utils/validation.js`.
- `http/cache-publico.ts`:
  - `CachePublico(seg) = UseInterceptors(new CachePublicoInterceptor(seg))`.
  - En respuestas 2xx anónimas (sin Authorization) pone `Cache-Control: public, max-age=min(seg,60), s-maxage=seg, stale-while-revalidate=seg*10`.
  - Con Authorization pone `private, no-store`.
  - Siempre añade `Vary: Authorization`.

### A.18 `common/storage/`

- `StorageService(config)` lee `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `SUPABASE_BUCKET` (por defecto `'uploads'`).
- `detectarImagen(buffer)` reconoce el tipo por magic bytes: JPEG `FF D8 FF`, PNG con la firma de 8 bytes y WEBP con `RIFF…WEBP`.
- `save(file)`:
  - Nombra el archivo como `randomUUID()+ext`.
  - Con Supabase hace `POST {url}/storage/v1/object/{bucket}/{name}` con `x-upsert: false` y devuelve `/api/v1/media/<name>`, porque el bucket es privado.
  - Sin Supabase lo escribe en `public/uploads/` y devuelve `/uploads/<name>`.
- `leer(objeto)` descarga del bucket.
- `estado()` sirve para `/health` y devuelve `{status: 'UP'|'DOWN'|'LOCAL'}`.
- `media.ts`:
  - `MEDIA_PREFIJO = '/api/v1/media/'`.
  - `firmarMedia` y `firmaValida` hacen una firma HMAC-SHA256 de 2 h, con `timingSafeEqual`.
  - `objetoValido` y `variante(cuerpo, ancho)` usan sharp para WebP 480/960.
- La subida se hace en un controlador:
  ```ts
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 4*1024*1024 },
    fileFilter: (_, file, cb) => /^image\/(jpeg|png|webp)$/.test(file.mimetype) ? cb(null, true) : cb(new BadRequestException('Solo se permiten imágenes JPG, PNG o WebP.'), false) }))
  async upload(@UploadedFile() file: Express.Multer.File | undefined) { … }
  ```
  Se documenta con `@ApiConsumes('multipart/form-data')` y `@ApiBody({ schema: { type:'object', properties:{ file:{ type:'string', format:'binary' } } } })`.

### A.19 `config/`

**`env.validation.ts`**: `validateEnv(env)` hace fail-fast. Acumula los errores y lanza `Error('Configuración inválida:\n - …')`.

- `JWT_SECRET`:
  - Es obligatorio.
  - Debe tener al menos 32 caracteres.
  - No puede contener ningún valor de ejemplo: `['cambia-este-secreto','changeme','secret','your-secret']` (sin distinguir mayúsculas).
- `DATABASE_URL` es obligatorio. En producción no puede apuntar a `@localhost` ni a `@127.0.0.1`.
- `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` van juntas. La clave no puede ser `sb_publishable_…` ni un JWT con `"role":"anon"`. Se decodifica con `decodeJwtPayload`.
- En producción no se permite `DB_SYNC === 'true'`.
- En producción `SEED_ON_START` debe ser exactamente `'false'`.

**Todas las variables usadas por el backend:**

| Variable | Uso | Default |
|---|---|---|
| `DATABASE_URL` | conexión | obligatoria |
| `DB_SSL` | `'true'` → `ssl:{rejectUnauthorized:false}` | false |
| `DB_POOL_MAX` | tamaño del pool | prod `1`, dev `5` |
| `DB_PORT` | solo docker-compose | 5433 |
| `DB_SYNC` | prohibida en producción | — |
| `DB_MIGRATIONS_RUN` | aplicar migraciones al arrancar | prod `false`, dev `true` |
| `NODE_ENV` | `production` activa JsonLogger, ignora .env y oculta docs | — |
| `PORT` | puerto local | 3000 |
| `PUBLIC_URL` | URLs absolutas y `type` de los errores | `http://localhost:3000` |
| `FRONTEND_URL` | CORS (lista separada por coma) y enlaces | `http://localhost:5173` |
| `JWT_SECRET` | firma | obligatoria, ≥ 32 caracteres |
| `JWT_EXPIRES_IN` | duración del token | `2h` |
| `SEED_ON_START` | seed demo al arrancar | debe ser `false` en producción |
| `SEED_DEMO_EN_PRODUCCION` | escape explícito para poblar demo | — |
| `ENABLE_DOCS` | Swagger/Redoc en producción | — |
| `LOG_REQUESTS` | registro de peticiones fuera de producción | — |
| `TRUST_PROXY` | ver `proxy.ts` | vacío |
| `VERCEL`, `VERCEL_ENV` | detectados del entorno | — |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | storage y Google | bucket `uploads` |
| `TEST_DATABASE_URL`, `E2E_LOGS` | e2e | — |

**`proxy.ts`** (literal):

```ts
export function confianzaProxy(valor: string | undefined, enVercel: boolean): number | string | false {
  const v = valor?.trim();
  if (!v) return enVercel ? 1 : false;
  if (/^(false|0)$/i.test(v)) return false;
  return /^\d+$/.test(v) ? Number(v) : v;
}
```

**`version.ts`**: `export const API_VERSION = '2.5.4';`. El test `version.spec.ts` comprueba que sea SemVer y que coincida con `package.json`, `package-lock.json`, `frontend/package.json` y la primera entrada `## [X.Y.Z] - AAAA-MM-DD` del CHANGELOG.md raíz (esta última comprobación se salta si el archivo no existe).

### A.20 `database/`: migraciones SQL-first

**`migrator.ts`**:

```ts
export const SQL_DIR = join(__dirname, 'sql');
export interface Migracion { nombre: string; sql: string; checksum: string; }
export function leerMigraciones(dir = SQL_DIR): Migracion[] {
  return readdirSync(dir).filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f)).sort()
    .map((nombre) => { const sql = readFileSync(join(dir, nombre), 'utf8');
      return { nombre, sql, checksum: createHash('sha256').update(sql).digest('hex') }; });
}
export async function migrar(ds: DataSource, log: (m: string) => void = () => undefined): Promise<string[]> {
  await ds.query('CREATE SCHEMA IF NOT EXISTS ops');
  await ds.query(`CREATE TABLE IF NOT EXISTS ops.migracion (
     mig_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, mig_nombre VARCHAR(120) NOT NULL UNIQUE,
     mig_checksum CHAR(64) NOT NULL, mig_aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const aplicadas: string[] = [];
  for (const m of leerMigraciones()) {
    const qr = ds.createQueryRunner(); await qr.connect();
    try {
      await qr.startTransaction();
      await qr.query(`SELECT pg_advisory_xact_lock(hashtext('ops.migracion'))`);
      const previa = await qr.query('SELECT mig_checksum FROM ops.migracion WHERE mig_nombre = $1', [m.nombre]);
      if (previa.length) { if (previa[0].mig_checksum !== m.checksum) log(`AVISO: ${m.nombre} cambió después de aplicarse. Crea una migración nueva en lugar de editarla.`);
        await qr.commitTransaction(); continue; }
      await qr.query(m.sql);
      await qr.query('INSERT INTO ops.migracion (mig_nombre, mig_checksum) VALUES ($1, $2)', [m.nombre, m.checksum]);
      await qr.commitTransaction(); aplicadas.push(m.nombre); log(`Migración aplicada: ${m.nombre}`);
    } catch (e) { if (qr.isTransactionActive) await qr.rollbackTransaction(); throw new Error(`Falló la migración ${m.nombre}: ${(e as Error).message}`); }
    finally { await qr.release(); }
  }
  return aplicadas;
}
```

- **Convención:** `src/database/sql/NNN_nombre.sql` (3 dígitos y guion bajo). Cada archivo se aplica una sola vez, en orden y en su propia transacción. Nunca se edita una migración ya aplicada; si cambia el checksum, el migrador solo lo avisa en el log. La `001` es **copia exacta** del esquema canónico (`database/01_esquema.sql`) y un test lo verifica comparando el texto con `\r\n` normalizado.
- **`migraciones.service.ts`**: `MigracionesService implements OnModuleInit`. Si `config.get('DB_MIGRATIONS_RUN', prod ? 'false' : 'true') === 'true'`, llama a `migrar(this.ds, m => this.logger.log(m))`.
- **`run-migrations.ts`**: es un script de línea de comandos.
  1. Hace `import 'dotenv/config'`.
  2. Si `VERCEL_ENV` existe y es distinto de `'production'`, no migra (los previews nunca tocan el esquema).
  3. Exige `DATABASE_URL`.
  4. Crea un `new DataSource({ type:'postgres', url, ssl })` y lo inicializa con `initialize()`.
  5. Llama a `migrar`. Después ejecuta tareas de storage (`configurarBucket`, `moverImagenesAStorage`, `privatizarUrls`).
  6. En `finally` hace `destroy()`. Si algo falla, `process.exit(1)`.
- **Seguridad de la base** (`002_seguridad.sql`): activa RLS en todas las tablas de `public` sin políticas, revoca todo a `anon`/`authenticated` si esos roles existen y pone `security_invoker` en las vistas (PG 15+). Todo va dentro de un bloque `DO $$ … $$`.

### A.21 Seed

- `seed/seed.service.ts`: `SeedService implements OnApplicationBootstrap`.
  - Solo siembra si `NODE_ENV !== 'production'` y `SEED_ON_START === 'true'` (por defecto `'true'` en dev).
  - `sembrar(): Promise<boolean>` se bloquea en producción, salvo con `SEED_DEMO_EN_PRODUCCION=true`. No hace nada si ya hay datos (`SELECT COUNT(*)`). Llama a `catalogos.precargar()` y después a `db.tx(tx => this.run(tx))`.
  - Usa un PRNG determinista mulberry32 (`prng(2026)`) y `must(v, que)` para fallar con un mensaje claro.
  - Reutiliza la lógica de los servicios reales para crear datos.
- `seed/seed-data.ts` contiene solo constantes exportadas (`USUARIOS`, `CATEGORIAS`, …) con las contraseñas demo.
- `seed/run-seed.ts`:
  ```ts
  async function main() { process.env.SEED_ON_START = 'false';
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error','warn','log'] });
    try { const cargo = await app.get(SeedService).sembrar(); console.log(cargo ? 'Datos de demostración cargados.' : '…no se cargó nada.'); }
    finally { await app.close(); } }
  main().catch((e: Error) => { console.error('Error al cargar los datos de demostración:', e.message); process.exit(1); });
  ```

### A.22 Patrón de módulo: controller, service y DTO

**Controller:**

```ts
@ApiTags('Identidad - Usuarios (Admin)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Scopes(SCOPES.ADMIN)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly auth: AuthService) {}
  @Get() @ApiOperation({ summary: 'Listar usuarios (paginado: page/limit; total en la cabecera X-Total-Count)' })
  async list(@Query() query: UsuariosQueryDto, @Res({ passthrough: true }) res: Response) {
    const { rows, total } = await this.auth.list(query); res.setHeader('X-Total-Count', String(total)); return rows; }
  @Post() create(@Body() dto: CreateUsuarioDto, @CurrentUser() user: AuthUser) { return this.auth.create(dto, user.sub); }
  @Patch(':id') update(@Param('id', ParseIdPipe) id: string, @Body() dto: UpdateUsuarioDto, @CurrentUser() user: AuthUser) { … }
}
```

Reglas de los controladores:

- Los controladores son delgados: solo validan, aplican guards, documentan y delegan en el service.
- Las rutas estáticas (`search`, `health`, `reservations`) se declaran **antes** de `:id`.
- `@HttpCode(HttpStatus.OK)` se pone en los POST que no crean (login, search, cancel).
- `@HttpCode(HttpStatus.NO_CONTENT)` se pone en logout, delete y cambio de contraseña.
- Cada operación lleva `@ApiOperation({summary})` y sus `@ApiResponse({status, description, type})`.
- Las rutas internas o de binarios llevan `@ApiExcludeController()`.

**Service:**

- `@Injectable()`, con `DbService`, `BitacoraService`, `CatalogosService` y `ConfigService` inyectados por constructor.
- Al principio del archivo van los SELECT reutilizables como constantes (`const SELECT_USUARIO = \`…\``).
- Un método privado convierte la fila en la vista pública (`toPublic(fila)`). Es una lista explícita de columnas y **nunca devuelve el hash**.
- Los errores se lanzan con las excepciones de Nest (`NotFoundException('Usuario no encontrado.')`, `ConflictException('Ya existe…')`, `BadRequestException`, `ForbiddenException`) con mensajes en español para el usuario final. El filtro los convierte a RFC 7807.
- Las reglas de negocio que dependen de concurrencia usan `db.tx` y `FOR UPDATE`. Ejemplo: “debe quedar al menos un administrador activo”.
- **Mapper:** cuando el contrato está en inglés y la tabla en español, una clase `@Injectable() XMapper` traduce las filas. `modelo.ts` guarda los mapas de enums entre la base y el contrato y las constantes SQL.

**DTO** con class-validator y swagger:

```ts
export class RegisterDto {
  @ApiProperty({ example: 'María' }) @Transform(trim) @IsString()
  @MinLength(2, { message: 'nombre debe tener al menos 2 caracteres' }) @MaxLength(120)
  @Matches(RE_NOMBRE_PERSONA, { message: 'nombre debe contener solo letras' }) nombre: string;
  @ApiProperty({ example: 'maria@correo.com' }) @Transform(lower) @IsEmail({}, { message: 'email no tiene un formato válido' }) @MaxLength(160) email: string;
  @ApiProperty() @IsString() @MinLength(8, { message: 'password debe tener al menos 8 caracteres' }) @MaxLength(72)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'password debe incluir al menos una letra y un número' }) password: string;
  @ApiPropertyOptional({ example: '0991234567' }) @IsOptional() @Transform(trim) @Matches(RE_TELEFONO, { message: `telefono ${MSG_TELEFONO_EC}` }) telefono?: string;
}
export class CreateUsuarioDto extends RegisterDto { @ApiProperty({ enum: Rol }) @IsEnum(Rol, { message: 'rol debe ser …' }) rol: Rol; }
export class UpdateUsuarioDto extends PartialType(OmitType(CreateUsuarioDto, ['password','telefono'] as const)) { … }
export class UpdateAtraccionDto extends PartialType(CreateAtraccionDto) {}   // PartialType/OmitType de @nestjs/swagger
```

- Los query DTO usan `@Type(() => Number)` para los números.
- Los mensajes **siempre empiezan con el nombre del campo**.
- Los objetos anidados usan `@ValidateNested() @Type(() => X)`.
- Los enums se declaran en el DTO (`export enum PaymentMethod {…}`).

### A.23 Endpoints transversales (todos con prefijo `/api/v1`)

- `GET /atracciones/health`: es el healthcheck del módulo principal. Devuelve:
  ```json
  { "status": "UP", "service": "atracciones", "version": "…", "timestamp": "…",
    "database": { "status": "UP", "latency_ms": 0, "model": "…", "tablas": 0, "migraciones": [], "…": "conteos" },
    "storage": {}, "instance": { "uptime_s": 0, "requests": 0, "errors_4xx": 0, "errors_5xx": 0, "slow_requests": 0 } }
  ```
  Si la base falla responde `status: 'DEGRADED'`. El error va al log, no a la respuesta.
- `GET /contracts` lista `[{ name, href }]`. `GET /contracts/:nombre` devuelve el YAML o el texto con `Cache-Control: public, max-age=300`. Usa un mapa `CONTRATOS` con `hasOwnProperty` y `leerContrato`, que busca en varias rutas base. `vercel.json` incluye `contracts/**` en la función.
- `GET /errores` y `GET /errores/:tipo`.
- `GET /eventos` y `GET /eventos/resumen` exigen `admin:full`.
- `GET /media/:archivo` y `/media/:carpeta/:archivo` sirven las fotos del bucket privado.

### A.24 Contratos y cómo se publican

- **REST:** `contracts/<dominio>-openapi.yaml` (OpenAPI 3.0.3).
  - `servers: [{ url: /api/v1 }]`.
  - Declara tags, scopes OAuth2, la cabecera Idempotency-Key, los errores `application/problem+json` y `_links`.
  - Es **normativo**: se escribe antes que el código (API-First).
- **Eventos:** `contracts/<dominio>-asyncapi.yaml` (AsyncAPI 2.6.0). Un canal por tipo de evento, con `subscribe.message.$ref` y un servidor `produccion-feed` (https) más uno `broker-futuro` (kafka).
- **Otros:** `.graphql` (Federation) y `.proto` (gRPC). Son opcionales y de diseño.
- **`operaciones-internas.json`:** `{ "descripcion": "…", "grupos": { "autenticacion_y_cuenta": ["POST /auth/login", …], … } }`. Lista las rutas implementadas que no pertenecen al contrato.
- **Test `src/contract-coverage.spec.ts`:**
  - Recorre `src/modules/**/*.ts` (sin specs) y hace `require` de cada archivo.
  - Por cada clase con metadata `__controller__` arma el conjunto `"METODO /ruta"` con `PATH_METADATA`/`METHOD_METADATA`. La ruta se normaliza con `norm = (p) => ('/'+p).replace(/\/+/g,'/').replace(/\/$/,'').replace(/:[\w]+/g,'{}').replace(/\{[\w]+\}/g,'{}') || '/'`.
  - Afirma cuatro cosas:
    1. Todo el contrato está implementado.
    2. Todo lo implementado está en el contrato o en internas.
    3. Internas no tiene entradas obsoletas ni repetidas del contrato.
    4. Hay más de 40 rutas implementadas y más de 10 en el contrato.
- **Cómo se publican:**
  - En runtime, con `GET /api/v1/contracts/:nombre`.
  - Redoc del contrato en `/api/redoc`, que se sirve desde `public/vendor/redoc-2.1.5`, sin CDN.
  - Swagger de la implementación en `/api/docs`, con los assets que copia `scripts/vendor-docs.js` en postinstall a `public/vendor/swagger-ui`. En Vercel, una reescritura sirve esos assets.
  - CI valida el OpenAPI con `npx --yes @redocly/cli@latest lint contracts/<x>-openapi.yaml`.

### A.25 Tests

**Unitarios** (Jest + ts-jest, `rootDir: src`, `*.spec.ts` junto al código). No usan `Test.createTestingModule`: instancian las clases **a mano** con dobles.

- Filtro: un `res` falso con `status()`, `type()` y `json()` encadenables, y un `host` falso con `switchToHttp`. Al filtro se le reemplaza `logger` por un no-op. Se prueba con `new QueryFailedError('SQL', [], Object.assign(new Error('pg'), { code, constraint }))` e `it.each` por código PG.
- Guards: un `ctx` falso con `switchToHttp().getRequest()`, `getHandler()` y `getClass()`. Se usa `new JwtService({ secret: randomBytes(32).toString('hex') })`. `SessionService` se reemplaza por `{ resolver: jest.fn().mockResolvedValue(u) }` y `Reflector` por `{ getAllAndOverride: () => scopes }`.
- IdempotencyService: `fakeDb()` en memoria que imita los SQL buscando substrings (`sql.includes('INSERT INTO idempotencia')`).
- Config: `validateEnv` se prueba con `{ JWT_SECRET: 'a'.repeat(48), DATABASE_URL: 'postgresql://u:p@db.example.com:5432/x' }` y `toThrow(/regex/)`.
- Migrador: comprueba el orden de nombres, que el checksum sea un hex de 64 caracteres y que la 001 sea copia exacta del esquema canónico.
- Además: validators, sql, scopes, dpop, media, storage, mapper, fechas, ics, dto-validation (con `plainToInstance` y `validateSync` para listar los campos con error), version y contract-coverage.
- Las claves de prueba siempre son aleatorias (`randomUUID()`, `randomBytes`), nunca literales que parezcan secretos.

**E2E** (`test/jest-e2e.json`):

```json
{ "moduleFileExtensions": ["js","json","ts"], "rootDir": "..", "testRegex": "test/e2e/.*\\.e2e-spec\\.ts$",
  "transform": { "^.+\\.ts$": "ts-jest" }, "testEnvironment": "node", "testTimeout": 60000, "maxWorkers": 1 }
```

Se ejecutan con `--runInBand`. `test/e2e/helpers.ts` contiene:

- `DB_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL` y `describeDb = DB_URL ? describe : describe.skip`. Sin base, las suites se omiten.
- `API = '/api/v1'`.
- `USERS` con las cuentas del seed.
- `createTestApp()`:
  1. Fija las variables: `DATABASE_URL`, `JWT_SECRET ??= randomBytes(32).toString('hex')`, `NODE_ENV='test'`, `ENABLE_DOCS='false'`, `SEED_ON_START='true'`, `DB_POOL_MAX='8'`, `TRUST_PROXY ??= '1'`.
  2. Llama a `Logger.overrideLogger(E2E_LOGS==='true' ? ['error','warn'] : false)`.
  3. Hace un import **dinámico** de `../../src/app.factory`, para que ConfigModule lea las variables ya fijadas.
  4. Ejecuta `createApp()` y `app.listen(0)`.
- `db(app) = app.get(DataSource)`, para consultar directo en las afirmaciones.
- `freshIp()` genera una IP distinta por petición, que se envía como `X-Forwarded-For` para no chocar con el throttler.
- `http(app)` devuelve `{get, post, put, patch, delete, raw}`, con supertest y el prefijo API.
- `login(app, who)` devuelve el `access_token`.
- `bearer(token)`, `idem()` (genera `{ 'Idempotency-Key': randomUUID() }`), `fechaEc(dias)` y `nombreUnico(base)` (un sufijo solo de letras).

Estructura de una suite:

```ts
describeDb('Autenticación y seguridad (E2E)', () => {
  let app: NestExpressApplication; let admin: string;
  beforeAll(async () => { app = await createTestApp(); admin = await login(app, USERS.admin); });
  afterAll(() => app?.close());
  it('…', async () => { const r = await http(app).post('/auth/register').send({...}); expect(r.status).toBe(201);
    expect(r.body).toMatchObject({...}); const [{ hash }] = await db(app).query('SELECT …', [x]); });
  it.each([['caso', {…}]])('rechaza %s con 400', async (_c, extra) => { … expect(r.body).toMatchObject({ code: 'VALIDATION_FAILED' }); });
});
```

### A.26 Despliegue

**`api/index.js`** (Vercel, CommonJS, literal):

```js
let serverPromise;
const tipoUnavailable = () => `${(process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/api/v1/errores/unavailable`;
function bootstrap() {
  serverPromise ??= (async () => {
    const { createApp } = require('../dist/app.factory');
    const app = await createApp(); app.enableShutdownHooks(); await app.init();
    return app.getHttpAdapter().getInstance();
  })().catch((err) => { serverPromise = undefined; throw err; });
  return serverPromise;
}
module.exports = async (req, res) => {
  try { const server = await bootstrap(); return server(req, res); }
  catch (err) {
    console.error('[bootstrap] No se pudo iniciar la API:', err?.message);
    res.statusCode = 503; res.setHeader('Content-Type', 'application/problem+json'); res.setHeader('Retry-After', '30');
    res.end(JSON.stringify({ type: tipoUnavailable(), title: 'Servicio no disponible', status: 503,
      detail: 'La API no pudo iniciar. Intenta de nuevo en unos segundos.',
      cause: String(err?.message ?? err).replace(/postgres(ql)?:\/\/\S+/g, '[DATABASE_URL]') }));
  }
};
```

**`vercel.json`**:

- `framework: null`, `regions: ['gru1']`, `fluid: true`.
- `buildCommand: 'npm run vercel-build'`, `outputDirectory: 'public'`.
- `functions['api/index.js'] = { maxDuration: 60, includeFiles: 'contracts/**' }`.
- Reescrituras: los assets de `/api/docs` se sirven desde `/vendor/swagger-ui/:archivo`, y `"/((?!img/|uploads/|vendor/).*)"` va a `/api`.
- Cabecera `Cache-Control` larga para `/img/(.*)`.

En el build de producción se aplican las migraciones (`vercel-build`). La base es Supabase y la conexión va por el transaction pooler (6543), con `DB_SSL=true` y `DB_POOL_MAX=1`.

### A.27 CI (`.github/workflows/ci.yml`)

- `on: push [main] + pull_request`, `permissions: contents: read`, `concurrency: ci-${{ github.ref }}` con cancel-in-progress.
- Job **backend** (`working-directory: backend`): `actions/checkout@v4`, `actions/setup-node@v4` con `node-version-file: backend/.nvmrc`, `cache: npm` y `cache-dependency-path` hacia el lockfile. Pasos: `npm ci`, `npm run lint`, `npx tsc --noEmit -p tsconfig.json`, `npm test -- --ci`, `npm run build` y `npm audit --audit-level=high`.
- Job **database**:
  - Usa `services.postgres` con `image: postgres:16`, `POSTGRES_PASSWORD=postgres`, `POSTGRES_DB=descubre_ec`, `ports 5432:5432` y health-cmd `pg_isready -U postgres`.
  - Variables: `DATABASE_URL` hacia ese servicio, un `JWT_SECRET` ficticio de 40 o más caracteres y `NODE_ENV=test`.
  - Pasos: `npm ci`, `npm run build`, `node dist/database/run-migrations.js`, `node dist/seed/run-seed.js`, `npm run db:verify`, `npm run test:e2e -- --ci` y `npx --yes @redocly/cli@latest lint contracts/…-openapi.yaml`.
- Jobs **frontend** y **frontend-movil**: lint, test, build con `VITE_API_URL`, Playwright y presupuesto de peso.
- Job **secrets**: `gitleaks/gitleaks-action@v2` con `fetch-depth: 0`.
- Job **codeql**: `github/codeql-action` init y analyze v3, `languages: javascript-typescript`, `queries: security-extended`.
- Job **dependency-review**: solo en PR, con `fail-on-severity: high`.
- **`keepalive.yml`**: cron `*/5 * * * *` más `workflow_dispatch`. Hace `curl` al `/health` de producción con 3 reintentos y valida con grep que `"database":{"status":"UP"` y `"storage":{"status":"UP"` estén presentes. Después hace curl al sitio web.

---

## PARTE B — Traducción a Sal y Canela (lo que debe implementar el siguiente agente)

### B.1 Ubicación y nombres

El nuevo backend NestJS vive en `migracion/backend/`, con la misma estructura que en A.4. El `migracion/server/` actual (Fastify) **no se modifica**: queda como referencia de reglas de negocio y del SQL ya probado, hasta que el reemplazo esté completo.

Datos del proyecto:

- `package.json`: `name: "sal-y-canela-api"`, `version: "1.0.0"`. `src/config/version.ts` contiene `API_VERSION = '1.0.0'`.
- Las dependencias son las mismas que en A.1. Se quitan `sharp` y `dpop`, salvo que hagan falta.
- Se añaden las dependencias que necesita el dominio actual de Fastify: `resend`, `web-push`, `xlsx-js-style`, y `@nestjs/websockets` + `@nestjs/platform-ws` + `ws` para el realtime que hoy hace `@fastify/websocket` (`realtime/hub.ts`, `ws.routes.ts`).
- El realtime **no existe en DescubreEC**. Se implementa como un `RealtimeModule` con un `@WebSocketGateway({ path: '/api/v1/ws' })` dentro de `src/modules/realtime/`, respetando el mismo patrón de módulo.

### B.2 Equivalencias de tablas (el modelo NO cambia)

| Pieza DescubreEC | Tabla DescubreEC | Equivalente Sal y Canela (`sql/BASE-DATOS-COMPLETA.sql`) |
|---|---|---|
| SessionService | `sesion` (ses_id, ses_token_hash, ses_revocada, ses_expira_en…) | **`sesion_jwt`** (ses_id, usu_id, token_hash, ip, user_agent, revocada, expira_en, creada_en). `jti = ses_id` |
| Roles | `rol`, `usuario_rol` | **`roles`** (rol_id text, rol_nombre) y **`usuario_rol`** (usu_id, rol_id) |
| Usuario | `usuario` (usu_correo…) | **`usuarios`** (usu_usuario UNIQUE, usu_email, usu_password = `crypt(…, gen_salt('bf'))`, usu_activo, usu_google, usu_ultimo_login, usu_created_at) |
| BitacoraService | `bitacora` | **`audit_log`** (usu_id, accion, entidad, entidad_id, detalle jsonb, ip). Mismo contrato `registrar(usuId, accion, entidad, entidadId, detalle?, sql?)`, que nunca lanza error |
| CatalogosService | estado, metodo_pago, rol | **`roles`** y **`metodos_pago`** (+ `categorias_gasto` si se necesita), con la misma caché en memoria y `precargar()` |
| Registro de peticiones | (solo log) | Opcional: además del JSON en stdout, INSERT en **`log_api`** (endpoint, http_metodo, http_status, latencia_ms, usu_id, ip, user_agent, request_id) en `res.on('finish')`, sin `await` y con `.catch(()=>{})` |
| Errores 500 | (solo log) | Opcional: INSERT en **`log_errores`** (codigo, mensaje, stack, endpoint, usu_id, ip) dentro de la rama 500 del filtro, sin bloquear la respuesta |
| IdempotencyService | `idempotencia` | **No existe la tabla.** No se crea. Se conserva `IdempotencyKeyGuard` (validación de cabecera UUID) y se implementa `IdempotencyService` con el **mismo API** (`execute(key, operacion, sujeto, payload, fn)`) respaldado en **memoria** (`Map` con TTL de 24 h y estado IN_PROGRESS/DONE, más el hash del payload). Se documenta en el código que en serverless es por instancia. Las operaciones críticas ya son idempotentes en la base (`cobrar_pedido` valida el estado del pedido) |
| Eventos (outbox) | `evento` | **No existe la tabla.** No se replica `eventos.ts` ni `EventosController`. El equivalente funcional es el WebSocket (B.1) |
| Migraciones | `ops.migracion` | Ver B.4 |

**IDs:** las PK son `text` con prefijo, generadas por `gen_prefijo('seq_x','x')` (`'usu000000001'`, `'ped000000123'`). Por eso:

- `ParseIdPipe` cambia el regex a `/^[a-z]{2,8}\d{9,18}$/` y lo documenta. Si hace falta, crear `ParseIdPipe` con un parámetro de prefijo: `new ParseIdPipe('ped')`.
- `SessionService.resolver` **no** debe exigir que `sub` sea numérico. Exige que `sub` y `jti` sean strings no vacíos.
- Las facturas usan `gen_fact_numero()` (`FACT-000011`). Nunca se genera el número en el código.

**Fechas:** conservar en el `DbService` el parser de `pg` del `server/` actual. Hay que ponerlo en `db.service.ts` o en `main.ts`/`app.factory.ts` antes de crear la app:

```ts
import { types } from 'pg';
types.setTypeParser(1082, (v) => v); // DATE llega como 'YYYY-MM-DD' (evita el corrimiento de un día por UTC-5)
```

Las fechas de negocio se calculan con `HOY_EC` (`America/Guayaquil`).

**Funciones SQL existentes:** la lógica transaccional ya está en funciones PL/pgSQL del esquema (`cobrar_pedido`, `dividir_pedido`, `anular_pedido`, `registrar_gasto`, `cerrar_caja`, `verificar_login`, `registrar_usuario`, `cambiar_password`, …). Los services las invocan con `db.one('SELECT * FROM cobrar_pedido($1,$2,…)', [...])`, igual que hace hoy `server/` con `pool`. Se siguen tres reglas:

- No se reescriben en TypeScript las reglas que ya viven en la base.
- Los parámetros `p_token` de esas funciones están pensados para `sesiones_staff`. Hay que revisar en el `server/` actual cómo se resolvió (por ejemplo, con un `*_staff` sin token, o pasando el usu_id) y replicarlo igual.
- Ante la duda, se replica exactamente el SQL que ya usa `migracion/server/src/modules/*/*.service.ts`.

**Contraseñas:** `usu_password` está en bcrypt de pgcrypto (`$2a$`). Se verifican con `bcryptjs.compare` o con `verificar_login()` en SQL, igual que el `server/` actual. Las nuevas se generan con `bcrypt.hash(p, 10)` o `crypt($1, gen_salt('bf'))`, manteniendo el criterio actual del server.

### B.3 Scopes y roles de Sal y Canela

Se copia `migracion/server/src/modules/auth/scopes.ts` a `src/common/auth/scopes.ts`, con el formato de DescubreEC:

- `enum Rol { ADMINISTRADOR='administrador', CAJERO='cajero', MESERO='mesero', COCINERO='cocinero', USUARIO='usuario' }`.
- `SCOPES`: `catalogo:leer|escribir`, `pedidos:leer|crear|cobrar|anular|gestionar`, `caja:gestionar`, `empleados:leer|gestionar`, `rrhh:gestionar`, `mensajes:leer`, `asistencia:propia`, `admin:full`.
- `SCOPES_POR_ROL`, `PRIORIDAD` y `rolPrincipal`.

Diferencias con DescubreEC que se mantienen:

- `AuthUser` añade `rolActivo: Rol`. Sal y Canela opera con un rol activo, que cambia con `POST /auth/switch-role`.
- `scopesDe(rolActivo)` NO es la unión de todos los roles. Esta regla de negocio se conserva.
- `cocinero` es un rol exclusivo.
- La duración de la sesión es `JWT_EXPIRES_IN=12h`, igual que hoy.

`JwtAuthGuard`, `OptionalJwtGuard`, `@Scopes`, `@CurrentUser` y `SessionService` se copian literal (A.13), cambiando solo el SQL de `estado()`:

```sql
SELECT u.usu_activo AS activo, (NOT s.revocada AND s.expira_en > now()) AS vigente,
       COALESCE((SELECT array_agg(r.rol_nombre ORDER BY r.rol_id) FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                  WHERE ur.usu_id = u.usu_id), '{}') AS roles
  FROM usuarios u JOIN sesion_jwt s ON s.usu_id = u.usu_id AND s.ses_id = $2
 WHERE u.usu_id = $1
```

`crear()` inserta en `sesion_jwt (ses_id, usu_id, token_hash, ip, user_agent, expira_en)`. `revocar` y `revocarTodas` hacen `UPDATE sesion_jwt SET revocada = true …`. La purga del 5 % borra `WHERE expira_en < now() - interval '7 days'`.

### B.4 Migraciones sin cambiar el modelo

- `src/database/sql/001_base_datos_completa.sql` es **copia exacta** de `sql/BASE-DATOS-COMPLETA.sql`. El test de `migrator.spec.ts` compara el texto con `\r\n` normalizado contra `../../../../sql/BASE-DATOS-COMPLETA.sql`; ajustar la ruta relativa y hacer `return` si el archivo no existe.
- **La producción ya tiene el esquema.** Por eso `migrar()` añade un **baseline**: antes del bucle, si `ops.migracion` está vacía y `to_regclass('public.usuarios')` no es NULL, inserta `001_*` como aplicada sin ejecutarla y lo informa con `log('Baseline: el esquema ya existía; 001 marcada como aplicada.')`.
- El schema `ops` y la tabla `ops.migracion` son de control. Viven fuera de `public` y no tocan el modelo del negocio. Se crean con `CREATE … IF NOT EXISTS`, igual que en A.20.
- **Si el orquestador prohíbe incluso eso**, se deja `DB_MIGRATIONS_RUN=false` y no se ejecuta `run-migrations` en el despliegue. El migrador y los scripts quedan solo para la base local de Docker y para CI.
- Por defecto `DB_MIGRATIONS_RUN` es `false` en producción y `true` en dev.
- No se añade un `002_seguridad.sql` con RLS salvo decisión explícita, porque cambiaría permisos en la base de producción. Si se hace, debe ser 100 % idempotente y quedar como opcional.
- `scripts/verificar-modelo.js` se adapta a un `sql/02_verificacion.sql` solo si existe. Si no existe, el script se omite y el job de CI correspondiente se quita.

### B.5 Variables de entorno de Sal y Canela (`.env.example`)

Son las mismas de A.19, con estos cambios:

- `PORT=3001`.
- `FRONTEND_URL=http://localhost:5173` (más la URL de producción).
- `DATABASE_URL` hacia Postgres local en Docker (puerto **5555**, base `salycanela`, como en `server/src/db/pool.ts`) o hacia Neon en producción.
- `DB_SSL=true` en Neon. Se puede derivar como hoy, con `connectionString.includes('neon.tech')`.
- `JWT_EXPIRES_IN=12h`.
- Se añaden `RESEND_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT=mailto:soporte@salycanela.lat`. `env.validation.ts` no las exige, pero si `VAPID_PUBLIC_KEY` o `VAPID_PRIVATE_KEY` están definidas, deben venir las dos juntas.
- La regla de `SEED_ON_START` es idéntica: debe ser `false` en producción. El seed solo crea datos demo en una base vacía (`SELECT COUNT(*) FROM usuarios`). Las cuentas de seed-data deben ser ficticias.

`docker-compose.yml` levanta `postgres:16` con `'${DB_PORT:-5555}:5432'`, `POSTGRES_DB=salycanela` y `POSTGRES_PASSWORD=salycanela_dev`.

### B.6 Lo que se replica y lo que no

- **Se replica literal:**
  - app.factory: X-Request-Id, helmet, CORS, body de 100 kB, ValidationPipe, ProblemDetailsFilter, Swagger `/api/docs` y Redoc `/api/redoc`.
  - main.ts, api/index.js, el ThrottlerModule de 120/min y el login a 5/min.
  - common/ completo, menos dpop y eventos.
  - config/, database/ con el baseline, seed/, el patrón de tests unitarios y e2e, contract-coverage, los scripts npm y el CI (sin los jobs de frontend-movil, que corresponden a otro spec).
- Cambios en `app.factory`:
  - En la CSP, `imgSrc` reemplaza `https://*.supabase.co` por los dominios de imágenes reales del sistema, si los hay. `connectSrc` añade `'self' ws: wss:` si el WebSocket comparte origen.
  - El título de Swagger es `'Sal y Canela - API del POS'`.
  - Redoc apunta a `/api/v1/contracts/salycanela-openapi.yaml`.
- **Contratos:**
  - `contracts/salycanela-openapi.yaml` es normativo y documenta los recursos del POS.
  - `contracts/salycanela-asyncapi.yaml` documenta los mensajes del WebSocket (pedido creado, estado de cocina, llamado al mesero) como canales.
  - `contracts/operaciones-internas.json` sigue el mismo formato. `.graphql` y `.proto` no se crean.
- **No se replica:**
  - DPoP: se aceptan `Bearer` y `DPoP` en extractToken por compatibilidad, pero sin `exigirPosesion`.
  - `eventos.ts`, `EventosController`, `imagenes-storage.ts` y `media.controller`, salvo que el dominio suba imágenes de platos.
  - sharp.
- **Despliegue:**
  - Hoy es Render (`migracion/render.yaml`, Docker).
  - Para replicar DescubreEC se añade `api/index.js` y `vercel.json` idénticos, cambiando `regions`.
  - Se **mantiene también** un `Dockerfile` (`node:20-alpine`, `npm ci && npm run build`, `CMD ["node","dist/main"]`) y `render.yaml` apuntando a `./backend`, con `healthCheckPath: /api/v1/health`, porque WebSocket no funciona en las funciones serverless de Vercel.
  - **Recomendación:** Render (Docker) es el despliegue principal y Vercel queda como opción documentada.
- **Health:** crear `GET /api/v1/health` en un `HealthController` dentro de `src/modules/sistema/sistema.module.ts`, junto con `ContratosController` y `ErroresController` (que equivale a `IntegracionModule`). Responde con el formato de A.23: `service: 'sal-y-canela'`, la `version`, `database: { status, latency_ms, tablas, migraciones, pedidos_hoy }` y `instance: metricas`.
- **Keepalive:** el workflow apunta a `/api/v1/health` y valida `"database":{"status":"UP"`.

### B.7 Módulos de dominio esperados (app.module)

`src/modules/` contiene `auth/` (AuthController + UsuariosController + dto), `pedidos/`, `caja/`, `catalogo/`, `empleados/`, `mensajes/`, `reportes/`, `push/`, `recetas/`, `realtime/` y `sistema/`. Es un módulo por cada `migracion/server/src/modules/*`, con las mismas rutas bajo `/api/v1`, para que el frontend no cambie de contrato.

Cada módulo sigue A.22:

- `@ApiTags('…')` en español.
- `@UseGuards(JwtAuthGuard)` + `@Scopes(SCOPES.X)`.
- DTOs con class-validator, mensajes que empiezan por el nombre del campo, y `@HttpCode` donde corresponda.
- Idempotency-Key obligatoria en `POST /pedidos/:id/cobrar`, `/dividir` y `/anular`, y en `POST /caja/cierre`.
- `@Throttle` en `auth/login` (5/min), `auth/register` (5/h) y en el formulario público de mensajes (5/10 min).

Los services usan `DbService`, `BitacoraService` (que escribe en `audit_log`) y `CatalogosService`, y llaman a las funciones SQL existentes.

### B.8 Checklist de aceptación del backend

1. `npm run lint`, `npx tsc --noEmit`, `npm test` y `npm run build` pasan.
2. `npm run test:e2e` con `TEST_DATABASE_URL` hacia un Postgres cargado con `001_base_datos_completa.sql` pasa.
3. Todo error devuelve `application/problem+json` con `type`, `title`, `status`, `detail`, `instance` y `request_id`, y la cabecera `X-Request-Id`.
4. `contract-coverage.spec.ts` está en verde.
5. La API no arranca con un `JWT_SECRET` débil ni con `SEED_ON_START` distinto de `false` en producción.
6. Al conectarse a la base de producción no se crea ni se altera ninguna tabla de `public`. Solo `ops.migracion`, y solo si se aprueba el baseline.
7. El logout, el cambio de contraseña y la desactivación de un usuario revocan las sesiones en `sesion_jwt` de inmediato.


---

### B.9 ADENDA del crítico de completitud (manda sobre B.1–B.8 si hay conflicto)

Verificado contra el código real de `DescubreEC/backend`, `migracion/server` y `backups/2026-10-09`. Las decisiones D1–D11 de 03 §17.1 aplican también aquí.

**B.9.1 Correcciones a B.2/B.3**

- **`ParseIdPipe`:** el regex `/^[a-z]{2,8}\d{9,18}$/` de B.2 es **incorrecto**, porque los IDs de producción tienen 3, 4, 6 o 9 dígitos y existe un `usu_id` con forma de UUID. El pipe usa `/^[A-Za-z0-9-]{3,64}$/` (03 §17.1 D9). El parámetro de prefijo opcional se elimina.
- **Funciones SQL:** se descarta la sugerencia de llamar a `cobrar_pedido`, `dividir_pedido`, `cerrar_caja` y similares. Se usa SQL directo, como en 03 (D3). Lo único que se reutiliza son las funciones de ID (`gen_prefijo`, `gen_fact_numero`).
- **`SessionService.resolver`:** el SQL de B.3 se conserva. El rol activo se toma del token si sigue asignado (D2):

```ts
async resolver(payload: AuthUser): Promise<AuthUser | null> {
  if (typeof payload?.sub !== 'string' || !payload.sub || typeof payload.jti !== 'string' || !payload.jti) return null;
  const e = await this.db.one<{ activo: boolean; vigente: boolean; roles: string[] }>(SQL_ESTADO_SESION, [payload.sub, payload.jti]);
  if (!e?.activo || !e.vigente || !e.roles?.length) return null;
  const roles = e.roles.filter(esRolValido);
  if (!roles.length) return null;
  const rolActivo = payload.rolActivo && roles.includes(payload.rolActivo) ? payload.rolActivo : rolPrincipal(roles);
  return { ...payload, roles, rolActivo, scope: scopesDe(rolActivo) };
}
```

- **`AuthUser`** de Sal y Canela es el de 03 §4.1, **literal**: `{ sub, nombre, email, roles, rolActivo, scope, jti }`. No se agregan `rol` ni `operador` de DescubreEC.
- **`esAdmin(u)`** pasa a ser `u.scope.includes(SCOPES.ADMIN)`.
- **Respuesta de emisión de token:** se mantiene la de Sal y Canela, `{ token, expiraEn, usuario }` (03 §4.4), y no se usa `{ access_token, user }` de DescubreEC. El frontend nuevo se ajusta a eso (02 §20.4).

**B.9.2 `createApp()`: lo que falta para Sal y Canela (en este orden, dentro de A.6)**

```ts
import { WsAdapter } from '@nestjs/platform-ws';
import { json } from 'express';
import { types } from 'pg';
types.setTypeParser(1082, (v: string) => v);           // DATE como 'YYYY-MM-DD' (va ANTES de NestFactory.create)
// …paso 1 (create) … paso 3 (X-Request-Id)…
app.use('/api/v1/pedidos/:id/email-receipt', json({ limit: '256kb' }));   // la nota HTML pasa de 100 kB (va ANTES del paso 4)
// …paso 4…
app.getHttpAdapter().get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));   // health simple, fuera de Nest
// paso 6 sin cambios: app.setGlobalPrefix('api/v1');
app.useWebSocketAdapter(new WsAdapter(app));            // realtime con la librería `ws` (sin socket.io)
```

- **CORS** (paso 7): `FRONTEND_URL` incluye `https://salycanela.lat,https://www.salycanela.lat,https://salycanela-web.onrender.com,http://localhost:5173`. En `allowedHeaders` se agrega `'Idempotency-Key'`, que ya está. `exposedHeaders` agrega `'Content-Disposition'`, porque la descarga de `export.xlsx` lee el nombre del archivo.
- **CSP** (paso 5): `imgSrc` agrega `'https://images.unsplash.com'`, que es el origen de las fotos de platos y del hero.
- **Swagger:** `setTitle('Sal y Canela - API del POS')`. Redoc apunta a `/api/v1/contracts/salycanela-openapi.yaml`.
- **Health (dos rutas):** la versión rica es `@Controller('health')` en `src/modules/sistema/sistema.module.ts`; con el prefijo queda en `GET /api/v1/health` (formato de B.6). La versión simple se registra directo en Express dentro de `createApp`, sin pasar por Nest: `app.getHttpAdapter().get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }))`. Con esto ya no hace falta el `exclude` de `setGlobalPrefix`: se usa `app.setGlobalPrefix('api/v1')` igual que en A.6.

**B.9.3 Throttling correcto para un restaurante (todas las tablets salen por una sola IP pública)**

Si se limita solo por IP, el mesero, la caja y la cocina comparten el mismo contador. Con 120 peticiones por minuto y el login a 5 por minuto, un turno normal se bloquearía. Por eso:

```ts
// src/common/guards/throttler-usuario.guard.ts
@Injectable()
export class ThrottlerUsuarioGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const auth: string | undefined = req.headers?.authorization;
    if (auth?.startsWith('Bearer ')) {
      try {
        const p = JSON.parse(Buffer.from(auth.slice(7).split('.')[1], 'base64url').toString());
        if (typeof p?.sub === 'string') return `u:${p.sub}`;   // solo para agrupar; la firma la valida JwtAuthGuard después
      } catch { /* token ilegible → cae a IP */ }
    }
    return `ip:${req.ip}`;
  }
}
```

- En `app.module`, `APP_GUARD` usa `ThrottlerUsuarioGuard` en lugar de `ThrottlerGuard`. El límite global es `{ ttl: 60_000, limit: 300 }`.
- Límites por ruta, con `@Throttle`:
  - `auth/login`: 10/min. Es el doble que en DescubreEC, porque en el arranque del turno varios empleados entran desde la misma IP.
  - `auth/register`: 5/h.
  - `auth/google`: 10/min.
  - `auth/change-password`: 5/min.
  - `POST /messages`: 5/10 min.
  - `POST /pedidos`: 30/5 min.
- El WebSocket no pasa por el throttler: hay que poner `@SkipThrottle()` en el gateway.
- `TRUST_PROXY=1` es **obligatorio** en Render. Sin él, `req.ip` sería la IP del balanceador y todos compartirían un mismo contador.

**B.9.4 Base de datos en Render (servidor persistente, no serverless)**

- `DB_POOL_MAX=10` en producción. El `'1'` por defecto de A.7 está pensado para Vercel. Se cambia el default a `c.get('DB_POOL_MAX', process.env.VERCEL ? '1' : '10')`.
- `DB_SSL`: si no está definido, se deriva así: `(c.get('DB_SSL') ?? (url.includes('neon.tech') ? 'true' : 'false')) === 'true'`.
- La zona horaria **no** se fija en la conexión. Se usa D10 de 03 §17.1, porque el pooler de Neon no conserva `SET` de sesión.
- La conexión a producción es la `DATABASE_URL` de Neon que ya usa `render.yaml`. No se crea nada en `public`, y `DB_MIGRATIONS_RUN=false` en producción.

**B.9.5 Seguridad, cabeceras y logs**

- `JsonLogger` y `registroPeticiones` se copian tal cual.
- La escritura opcional en `log_api` (B.2) va **desactivada por defecto**, detrás de `LOG_API_DB=true`, para no llenar Neon (plan gratis).
- `log_errores` sí se escribe en la rama 500 del filtro, sin `await` y con `.catch(() => {})`. Columnas: `codigo` = nombre de la clase del error, `mensaje` = `e.message` recortado a 500, `stack` recortado a 4000, `endpoint` = `req.originalUrl`, `usu_id` = `req.user?.sub`, `ip` = `req.ip`. Como el filtro no se construye por DI, recibe el `DataSource` así: `app.useGlobalFilters(new ProblemDetailsFilter(app.get(DataSource)))`.

**B.9.6 Decorador "cualquiera de estos scopes"**

Hace falta para `/recipes` (empleados:leer **o** pedidos:gestionar) y para `/tables/call-waiter` (caja:gestionar **o** pedidos:gestionar):

```ts
export const SCOPES_ANY_KEY = 'any_scopes';
export const ScopesAny = (...scopes: Scope[]) => SetMetadata(SCOPES_ANY_KEY, scopes);
// En JwtAuthGuard.canActivate, después del chequeo de @Scopes:
const any = this.reflector.getAllAndOverride<Scope[]>(SCOPES_ANY_KEY, [ctx.getHandler(), ctx.getClass()]);
if (any?.length && !any.some((s) => user.scope.includes(s)))
  throw new ForbiddenException(`No tienes permisos suficientes (requiere uno de: ${any.join(', ')}).`);
```

Los mensajes de los guards de Sal y Canela son los de 03 §4.3: `'Tu cuenta ya no está activa o la sesión fue cerrada.'` y los demás de esa sección. Reemplazan a los de DescubreEC.

**B.9.7 Realtime (no existe en DescubreEC; se diseña con el mismo estilo)**

```ts
// src/modules/realtime/realtime.service.ts
export type Canal = 'orders:changed'|'expenses:changed'|'stock:changed'|'products:changed'|'waiter:called'|'session:revoked'|'menu:changed';
@Injectable() export class RealtimeService {
  private readonly clientes = new Set<{ socket: WebSocket; usuId: string }>();
  registrar(socket: WebSocket, usuId: string) { const c = { socket, usuId }; this.clientes.add(c); socket.on('close', () => this.clientes.delete(c)); }
  difundir(canal: Canal, payload: unknown) { this.enviar(() => true, canal, payload); }
  avisarAUsuario(usuId: string, canal: Canal, payload: unknown) { this.enviar((c) => c.usuId === usuId, canal, payload); }
  sesionRevocada(usuId: string) { this.avisarAUsuario(usuId, 'session:revoked', { usuId }); }
  cerrarSesionesDe(usuId: string) { for (const c of this.clientes) if (c.usuId === usuId) c.socket.close(4001, 'Sesión revocada'); }
  private enviar(filtro: (c: { usuId: string }) => boolean, canal: Canal, payload: unknown) {
    const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
    for (const c of this.clientes) if (filtro(c) && c.socket.readyState === 1) c.socket.send(msg);
  }
}
// src/modules/realtime/realtime.gateway.ts
@SkipThrottle()
@WebSocketGateway({ path: '/api/v1/ws' })
export class RealtimeGateway implements OnGatewayConnection {
  constructor(private readonly jwt: JwtService, private readonly sessions: SessionService, private readonly rt: RealtimeService) {}
  async handleConnection(socket: WebSocket, req: IncomingMessage) {
    const token = new URL(req.url ?? '', 'http://x').searchParams.get('token');
    if (!token) return socket.close(1008, 'Falta token');
    let payload: AuthUser; try { payload = await this.jwt.verifyAsync<AuthUser>(token); } catch { return socket.close(1008, 'Token inválido o expirado'); }
    const user = await this.sessions.resolver(payload); if (!user) return socket.close(1008, 'Sesión no válida');
    this.rt.registrar(socket, user.sub);
    socket.send(JSON.stringify({ canal: 'connected', payload: { usuId: user.sub } }));
    const ping = setInterval(() => socket.readyState === 1 && socket.ping(), 30_000);   // NUEVO: el plan gratis de Render corta sockets inactivos
    socket.on('close', () => clearInterval(ping));
  }
}
```

- `RealtimeModule` es `@Global()` y exporta `RealtimeService`.
- Los servicios emiten **después** de que `db.tx(...)` resuelve.
- Al desactivar un usuario o empleado se llama a `sesionRevocada(usuId)` y luego a `cerrarSesionesDe(usuId)`. Esto es nuevo: el original solo avisaba y dejaba el socket abierto.
- El documento `contracts/salycanela-asyncapi.yaml` describe los 7 canales más `connected`.

**B.9.8 Despliegue definitivo (reemplaza A.26 para Sal y Canela)**

`migracion/backend/Dockerfile`:

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/contracts ./contracts
COPY --from=build /app/public ./public
COPY package.json ./
EXPOSE 3001
USER node
CMD ["node", "dist/main"]
```

- `--ignore-scripts` se pone porque `postinstall` (vendor-docs) no es necesario en la imagen. Si se quiere Swagger en producción, hay que correr `node scripts/vendor-docs.js` antes de `npm prune`.
- `.dockerignore` igual que en A.3.

`migracion/render.yaml` es **nuevo** y reemplaza al actual; el actual no se borra hasta que el corte esté aprobado:

```yaml
services:
  - type: web
    name: salycanela-api
    runtime: docker
    rootDir: backend
    dockerfilePath: ./Dockerfile
    plan: free
    healthCheckPath: /api/v1/health
    envVars:
      - { key: NODE_ENV, value: production }
      - { key: PORT, value: "3001" }
      - { key: TRUST_PROXY, value: "1" }
      - { key: DB_POOL_MAX, value: "10" }
      - { key: DB_SSL, value: "true" }
      - { key: DB_MIGRATIONS_RUN, value: "false" }
      - { key: SEED_ON_START, value: "false" }
      - { key: JWT_EXPIRES_IN, value: 12h }
      - { key: PUBLIC_URL, value: https://salycanela-api.onrender.com }
      - { key: FRONTEND_URL, value: "https://salycanela.lat,https://www.salycanela.lat,https://salycanela-web.onrender.com" }
      - { key: VAPID_SUBJECT, value: mailto:soporte@salycanela.lat }
      - { key: DATABASE_URL, sync: false }
      - { key: JWT_SECRET, generateValue: true }
      - { key: RESEND_API_KEY, sync: false }
      - { key: VAPID_PUBLIC_KEY, sync: false }
      - { key: VAPID_PRIVATE_KEY, sync: false }
      - { key: SUPABASE_URL, sync: false }
      - { key: SUPABASE_SERVICE_ROLE_KEY, sync: false }
  - type: web
    name: salycanela-web
    runtime: static
    rootDir: frontend
    buildCommand: npm ci && npm run build
    staticPublishPath: dist
    envVars:
      - { key: VITE_API_URL, value: https://salycanela-api.onrender.com/api/v1 }
      - { key: SITE_URL, value: https://salycanela.lat }
    headers:
      - { path: /*, name: X-Content-Type-Options, value: nosniff }
      - { path: /*, name: X-Frame-Options, value: DENY }
      - { path: /*, name: Referrer-Policy, value: strict-origin-when-cross-origin }
      - { path: /*, name: Permissions-Policy, value: "camera=(), microphone=(), geolocation=(), payment=()" }
      - { path: /assets/*, name: Cache-Control, value: "public, max-age=31536000, immutable" }
    routes:
      - { type: rewrite, source: /*, destination: /index.html }
```

- `api/index.js` y `vercel.json` (A.26) **no se crean**. Vercel no mantiene WebSockets y Render ya está en uso.
- El keepalive (`.github/workflows/keepalive.yml`) hace `curl` a `https://salycanela-api.onrender.com/api/v1/health` cada 10 minutos, igual que en A.27, para que el plan gratis no se duerma en horario de atención. Su cron es `*/10 11-23 * * 1-6`, que en UTC corresponde a las 6:00–18:59 de Ecuador, de lunes a sábado.
- `.github/workflows/` va en `migracion/.github/workflows/`, porque `migracion/` tiene su propio `.git`.
- El job `database` de CI usa `postgres:16`, carga `../sql/BASE-DATOS-COMPLETA.sql` con `psql -v ON_ERROR_STOP=1 -f` y luego corre `npm run test:e2e`.
  - **Ojo:** desde `migracion/.git` no se ve `../sql`. En CI hay que usar la copia `backend/src/database/sql/001_base_datos_completa.sql`.

**B.9.9 Archivos de la raíz `migracion/` que replican la raíz de DescubreEC**

| Archivo | Contenido |
|---|---|
| `migracion/README.md` | Se **actualiza** con las secciones de DescubreEC: "En la nube", "Cómo ejecutarlo" (docker compose → backend → frontend), "Control de versiones", "Reglas de negocio", "Páginas", "Decisiones y deuda técnica". |
| `migracion/CHANGELOG.md` | Formato Keep a Changelog. La primera entrada es `## [1.0.0] - AAAA-MM-DD`; `version.spec.ts` la verifica. |
| `migracion/docs/ARQUITECTURA.md` | Secciones 1 a 6, igual que en DescubreEC: arquitectura, modelo de datos (resumen de `BASE-DATOS-COMPLETA.sql`), APIs, integración futura, seguridad, despliegue y calidad. |
| `migracion/backend/` y `migracion/frontend/` | Carpetas nuevas. `server/` y `web/` **no se tocan** hasta el corte. |
| Copia del esquema | No se copia a `migracion/database/`. El esquema canónico sigue siendo `sql/BASE-DATOS-COMPLETA.sql`. La copia exacta vive en `backend/src/database/sql/001_base_datos_completa.sql`, como dice B.4. |

**B.9.10 Lo que NO se replica de DescubreEC (además de B.6)**

- No hay `StorageService`, `media.controller` ni subida de archivos. `plat_imagen` es una URL de texto que el admin pega, igual que hoy.
- No se usa `sharp` ni `MediaController`.
- No hay `contracts/*.graphql` ni `*.proto`.
- `CatalogosService` cachea solo `roles` (nombre→id) y `metodos_pago` (id→nombre), que usan `/reports/*` y la Nota de Venta.

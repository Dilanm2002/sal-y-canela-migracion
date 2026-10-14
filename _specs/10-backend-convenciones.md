# 10 · Convenciones del backend NestJS (guía corta para los agentes de módulos)

Base: `migracion/backend/` (NestJS 11, Express, `pg` sin ORM). La **API canónica** está en 03 §17 y manda sobre todo lo demás. Este documento solo dice **cómo** escribir el código con lo que ya existe en el scaffold. Rutas de import relativas a `src/modules/<modulo>/`.

Reglas duras: el esquema no cambia (nada de `CREATE`/`ALTER` sobre tablas de negocio), todo SQL parametrizado (`$1…`), textos al usuario en español, nada de `git commit`/`push` y pruebas solo contra la base de staging Neon (datos `qa_`/"QA").

## 1. Estructura de un módulo

Un módulo **grande** (pedidos, catálogo, caja, empleados, reportes, auth) tiene:

```
src/modules/pedidos/
  pedidos.module.ts      @Module({ controllers: [PedidosController], providers: [PedidosService] })
  pedidos.controller.ts  delgado: guards, DTOs, Swagger y delega en el service
  pedidos.service.ts     SQL + reglas; SELECT reutilizables como constantes al inicio
  pedido.mapper.ts       fila → respuesta (+ .spec.ts)
  dto/*.dto.ts
  reglas/reglas-pedido.ts   (ya existe; ver §9)
```

Un módulo **pequeño** (mensajes, recetas, push) va en **un solo archivo** `xxx.module.ts` con los DTOs, el controller y el service (ver `src/modules/sistema/sistema.module.ts`).

**No toques `app.module.ts`**: el integrador descomenta tu import en `// MÓDULOS DE DOMINIO`. `CommonModule` y `RealtimeModule` son `@Global`, así que **no los importes** en tu módulo: inyecta los servicios directamente.

Controladores (patrón DescubreEC 01 A.22):
- `@ApiTags('Pedidos')` en español, `@ApiBearerAuth()` y `@ApiOperation({ summary })` en cada ruta.
- Rutas estáticas (`activos`, `mios`, `cobrados`) **antes** de `:id`.
- `@HttpCode(HttpStatus.OK)` en los POST que no crean (login, cobrar…); `@HttpCode(HttpStatus.NO_CONTENT)` en logout, los DELETE y change-password.
- Montos `numeric` se devuelven como string ("12.50"), igual que hoy. Las fechas `date` llegan como `'YYYY-MM-DD'` (el parser 1082 ya está registrado).

## 2. DbService (`../../common/db/db.service`)

```ts
import { DbService, Sql, HOY_EC, Params, genId, num } from '../../common/db/db.service';

constructor(private readonly db: DbService) {}

await this.db.query<Fila>(sql, [a, b]);  // Fila[]
await this.db.many<Fila>(sql, params);   // alias de query
await this.db.one<Fila>(sql, params);    // Fila | null
await this.db.exec(sql, params);         // number (filas afectadas)
await this.db.ping();                    // latencia en ms

const r = await this.db.tx(async (tx) => {   // BEGIN … COMMIT, ROLLBACK si algo lanza
  await tx.one('SELECT ped_estado FROM pedidos WHERE ped_id = $1 FOR UPDATE', [id]);
  await tx.exec('UPDATE …', [...]);
  return algo;
});
```

- Dentro de `tx(...)` usa **siempre** `tx`, nunca `this.db`, o la consulta irá por otra conexión.
- `tx` tiene la misma API (`query/one/many/exec`). Si un helper debe funcionar dentro y fuera de una transacción, recibe `sql: Sql = this.db`.
- `HOY_EC` es el fragmento SQL `(now() AT TIME ZONE 'America/Guayaquil')::date`. Úsalo dentro del SQL; **nunca** `CURRENT_DATE`/`LOCALTIME` (D10).
- `genId(tx, 'seq_ped', 'ped')` llama a `gen_prefijo()`, así que nunca generes IDs en JS. Si la columna tiene `DEFAULT gen_prefijo(...)`, omítela y usa `RETURNING`.
- `num(v)` redondea a 2 decimales (acepta string numeric).
- WHERE dinámico: `const p = new Params(); where.push(\`p.ped_fecha >= ${p.add(desde)}\`); db.query(sql, p.values)`.
- Para LIKE: `escapeLike` de `../../common/utils/sql`.
- `CatalogosService` (`../../common/db/catalogos.service`) tiene `rolId(nombre)`, `metodoNombre(id)` y `metodos()` en caché. Si lo vas a usar dentro de una `tx`, llama a `precargar()` antes de abrirla.

## 3. Auth: decoradores y guards

```ts
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard, OptionalJwtGuard } from '../../common/auth/jwt-auth.guard';
import { Scopes, ScopesAny, Public, CurrentUser } from '../../common/auth/auth.decorators';
import { AuthUser, Rol, SCOPES, esAdmin, tieneScope, rolPrincipal, scopesDe } from '../../common/auth/scopes';
import { SessionService } from '../../common/auth/session.service';

@UseGuards(JwtAuthGuard)
@Controller('pedidos')
export class PedidosController {
  @Get('activos') @Scopes(SCOPES.PEDIDOS_LEER) activos() {…}
  @Get('mios') mios(@CurrentUser() u: AuthUser) {…}                 // auth sin scope
  @Post() @Public() @UseGuards(OptionalJwtGuard) crear(@CurrentUser() u?: AuthUser) {…}
}
```

| Guard 03 §17.2 | Cómo |
|---|---|
| `pub` | controller sin guard, o `@Public()` en un controller con `JwtAuthGuard` |
| `opt` | `@UseGuards(OptionalJwtGuard)`: `user` es `undefined` si no hay token o el token no es válido |
| `auth` | `@UseGuards(JwtAuthGuard)` sin `@Scopes` |
| scope | `@Scopes(SCOPES.X)` (exige todos) o `@ScopesAny(SCOPES.A, SCOPES.B)` (exige al menos uno) |

- `AuthUser = { sub (usu_id), nombre, email, roles, rolActivo, scope, jti }`. Los scopes son los del **rol activo** (D2).
- Mensajes 401/403: ya los ponen los guards (03 §4.3).
- `SessionService`:
  - `emitir(usuId, { rolActivo?, ip, userAgent })` → `{ token, expiraEn: Date, user }`. Firma el JWT y crea la fila en `sesion_jwt`. Lo usa auth en login, register, google y switch-role.
  - `resolver(payload)` y `rolesDe(usuId, sql?)`.
  - `revocar(jti)` para logout y switch-role.
  - `revocarTodas(usuId, excepto?, sql?)` para cambio de contraseña y desactivación.
- La respuesta de auth es `{ token, expiraEn: expiraEn.toISOString(), usuario }` (03 §4.4).
- Throttle por ruta: `import { Throttle, SkipThrottle } from '@nestjs/throttler'`, por ejemplo `@Throttle({ default: { limit: 10, ttl: 60_000 } })` (01 B.9.3). El global es 300/min por usuario.

## 4. Errores (D1: RFC 7807 automático)

Lanza las excepciones de Nest con el texto en español de la spec. El `ProblemDetailsFilter` global las convierte en `application/problem+json` con `type, title, status, detail, instance, request_id`:

```ts
throw new NotFoundException('Pedido no encontrado.');
throw new ConflictException('El pedido ya no está pendiente.');
throw new BadRequestException(`No se encontró la mesa ${mesa}.`);
throw new ForbiddenException('…');  throw new UnauthorizedException('Usuario o contraseña incorrectos.');
throw new BadGatewayException((e as Error).message);   // fallo de Resend / web-push (502)
throw new HttpException('Escribiste demasiados mensajes. Espera unos minutos.', HttpStatus.TOO_MANY_REQUESTS);
```

- Errores de Postgres sin capturar: `23505` → 409 duplicado, `23503` → 409 en uso, `23514/23502/22001/22003` → 400 y `22P02` → 400. Si la spec pide un texto propio (por ejemplo, 23505 → `'Esa categoría ya existe.'`), captúralo así: `catch (e) { if (esErrorPg(e) && e.code === '23505') throw new ConflictException('…'); throw e; }`. `esErrorPg` está en `../../common/filters/problem-details.filter`.
- Los demás errores responden 500 genérico y se guardan en `log_errores`. **No** devuelvas `{ error }` a mano.
- Catálogo de tipos: `src/common/errors/problem-types.ts` (`PROBLEMAS`, `tipoError(slug)`).

## 5. Idempotencia (D8)

```ts
import { Headers } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { IdempotencyKeyGuard } from '../../common/guards/idempotency-key.guard';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';

@Post(':id/cobrar') @HttpCode(HttpStatus.OK)
@Scopes(SCOPES.PEDIDOS_COBRAR) @UseGuards(IdempotencyKeyGuard)        // además del JwtAuthGuard de la clase
@ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })
cobrar(@Param('id', ParseIdPipe) id: string, @Body() dto: CobrarDto, @CurrentUser() u: AuthUser,
       @Headers('idempotency-key') key: string) {
  return this.idem.execute(key, `POST /pedidos/${id}/cobrar`, u.sub, dto, () => this.service.cobrar(id, dto, u));
}
```

- **Obligatoria** (`IdempotencyKeyGuard`) en: cobrar, dividir, anular, `POST /cash/close` y `POST /employees/:usuId/payroll`.
- **Opcional** en `POST /pedidos`: si llega la cabecera, usa `idem.execute(...)`; si no, ejecuta directo. El sujeto es `u?.sub ?? 'invitado:' + ip`.
- Una clave repetida con el mismo payload devuelve la respuesta guardada. Con otro payload responde 409. La protección vive en memoria y es por instancia.

## 6. Parámetros de ruta (D9)

```ts
import { ParseUUIDPipe } from '@nestjs/common';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
@Param('id', ParseIdPipe) id: string                                        // ped_id, usu_id, plat_id… (/^[A-Za-z0-9-]{3,64}$/)
@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string    // rec_id, catgast_id, asis_id, adel_id, sp_id, desc_id, pago_id, cierre_id, mendia_id
```

`:fecha` en la ruta (DELETE /menu-dia/:fecha): valida con `esFechaValida` y lanza `BadRequestException` si no es válida.

## 7. DTOs (class-validator)

Los mensajes **empiezan con el nombre del campo**, porque el filtro arma `errors[].field` con la primera palabra. `ValidationPipe` global con `whitelist + forbidNonWhitelisted + transform`: un campo que no está en el DTO responde 400.

```ts
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { trim, lower, vacioAUndefined, aBooleano, titleCase, sinAcentos } from '../../../common/utils/transform';
import { EsEmail, EsTelefonoEc, EsFecha, ContieneLetras, RE_EMAIL, RE_COLOR_HEX, RE_FECHA, esFechaValida } from '../../../common/utils/validators';

export class CrearGastoDto {
  @ApiProperty({ example: 12.5 }) @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(0.01, { message: 'monto debe ser al menos 0.01' }) @Max(999.99, { message: 'monto no puede superar 999.99' }) monto: number;
  @ApiProperty({ enum: ['efectivo', 'transferencia', 'externo'] })
  @IsIn(['efectivo', 'transferencia', 'externo'], { message: 'metodoPago debe ser efectivo, transferencia o externo' }) metodoPago: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(200, { message: 'descripcion no puede superar 200 caracteres' }) descripcion?: string;
}
export class ActualizarXDto extends PartialType(CrearXDto) {}
```

- Query DTOs: usa `@Type(() => Number)` para números y `@Transform(aBooleano)` para `?todos=true`. Para paginar, extiende `PaginationQueryDto` (`../../common/dto/pagination-query.dto`) y responde con `paginate()` de `../../common/utils/hateoas`.
- Correo: `@EsEmail()` (es `RE_EMAIL`). Teléfono EC: `@EsTelefonoEc()`. Fecha: `@EsFecha()`.
- Título de nombres: `titleCase(nombre)`. Comparar sin acentos: `sinAcentos(a) === sinAcentos(b)` (no hay `unaccent` en la base).

## 8. Fechas (D10) — `../../common/utils/fechas`

```ts
import { hoyEc, horaEc, sumarDias, inicioSemana, inicioMes } from '../../common/utils/fechas';
hoyEc()   // '2026-10-13' (America/Guayaquil)
horaEc()  // '20:30:00'
```

Los INSERT de `pedidos` pasan `ped_fecha = hoyEc()` y `ped_hora = horaEc()`, y los de `gastos` pasan `gast_fecha` y `gast_hora`. Los rangos por defecto de los reportes usan `hoyEc()`. **Nunca** uses `toISOString().slice(0,10)`.

## 9. Reglas del pedido — `src/modules/pedidos/reglas/reglas-pedido.ts`

```ts
import { calcularPrecioConExclusiones, precioConExclusiones, esSopa, esSegundo, tipoLinea, formatoExclusiones, clasificarLinea, subtotalLinea } from '../pedidos/reglas/reglas-pedido';
precioConExclusiones(plat_precio, cat_nombre, nombresExcluidos)   // −$0.50 si es 'Almuerzos' y se excluye la sopa
tipoLinea(cat_nombre, exclusiones)   // 'Almuerzo' | 'Segundo' | null
clasificarLinea({ producto, categoria, exclusiones, precio_catalogo, precio_linea, cantidad, valor })   // Consultas 05 §9.4
```

Las exclusiones pueden llegar como nombres sueltos o como `{ id, nombre }`. Pedidos (crear y editar) y reportes/consultas usan **estas** funciones; no copies la lógica.

## 10. Tiempo real — `RealtimeService` (`../realtime/realtime.service`)

```ts
constructor(private readonly rt: RealtimeService) {}
const r = await this.db.tx(...);                         // primero el COMMIT
this.rt.difundir('orders:changed', { pedId, tipo: 'creado' });
this.rt.difundir('stock:changed', { pedId });
this.rt.aUsuario(meseroId, 'waiter:called', { meseroId });   // dirigido (o difundir con { meseroId: null })
this.rt.sesionRevocada(usuId); this.rt.cerrarSesionesDe(usuId);   // al desactivar un usuario o empleado
```

Canales (tipo `Canal`): `orders:changed`, `expenses:changed`, `stock:changed`, `products:changed`, `waiter:called`, `session:revoked` y `menu:changed`. La tabla de payloads está en el comentario de `realtime.service.ts`. Emite **siempre después** de que `db.tx` resolvió, nunca dentro de la transacción.

## 11. Bitácora (D11) — `BitacoraService` (`../../common/db/bitacora.service`)

```ts
import { ACCIONES, BitacoraService } from '../../common/db/bitacora.service';
await this.bitacora.registrar(u.sub, ACCIONES.CIERRE_CAJA, 'cierres_caja', cierreId, { fecha }, req.ip);
await this.bitacora.registrar(null, ACCIONES.LOGIN_FALLIDO, 'usuarios', null, { usuario: dto.usuario }, req.ip);
```

Úsalo **solo** para `LOGIN`, `LOGIN_FALLIDO`, `LOGOUT`, `SWITCH_ROLE`, `CAMBIO_PASSWORD`, `CIERRE_CAJA` y `EMAIL_NOTA`. Los triggers `t_audit_*` ya auditan pedidos, facturas, pagos, gastos, usuarios, productos, empleados y reservas. El servicio nunca lanza error, y las claves sensibles (`password`, `token`, `html`…) se guardan como `(omitido)`. Para obtener la IP, usa `@Req() req: Request` y `req.ip` (TRUST_PROXY=1 en Render).

## 12. Correo — `EmailService` (`../../common/email/email.service`)

```ts
try { await this.email.enviarNotaVenta(dto.email, dto.html, dto.numNota); }
catch (e) { throw new BadGatewayException((e as Error).message); }
await this.bitacora.registrar(u.sub, ACCIONES.EMAIL_NOTA, 'pedidos', id, { email: dto.email });
```

`email.configurado()` dice si existe `RESEND_API_KEY`. El body de `POST /pedidos/:id/email-receipt` ya admite hasta 256 kB (registrado en `createApp`). Valida `html` con `@MaxLength(200000)`.

## 13. Otros utilitarios

- `@CachePublico(60)` (`../../common/http/cache-publico`) solo en `GET /categorias`, nunca en `/platos`.
- `link()` y `paginate()` (`../../common/utils/hateoas`) generan enlaces HATEOAS opcionales.
- Variables de entorno: `ConfigService` (`@nestjs/config`), por ejemplo `config.get('VAPID_PUBLIC_KEY')`. Si una variable nueva hace falta, agrégala a `.env.example` y a `env.validation.ts`.

## 14. Pruebas

**Unitarias:** `src/**/*.spec.ts` con Jest (`npm test`), para funciones puras, mappers y DTOs (`plainToInstance` + `validateSync`). No necesitan base.

**E2E:** `test/e2e/<modulo>.e2e-spec.ts` (`npm run test:e2e`). Levantan la app completa contra la base de **staging** Neon.

```bash
TEST_DATABASE_URL='<url Neon staging>' npx jest --config test/jest-e2e.json --runInBand --forceExit test/e2e/pedidos
```

```ts
import { NestExpressApplication } from '@nestjs/platform-express';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, db, describeDb, fechaEc, http, idem, limpiarQa, usuarioConToken } from './helpers';

describeDb('Pedidos (E2E)', () => {
  let app: NestExpressApplication;
  let cajero: string;
  beforeAll(async () => {
    app = await createTestApp();
    cajero = (await usuarioConToken(app, [Rol.CAJERO])).token;   // usuario qa_xxxx + token, sin pasar por /auth/login
  });
  afterAll(async () => {
    await db(app).exec(`DELETE FROM pedidos WHERE ped_nombre_invitado = 'QA'`);   // borra primero lo que creaste
    await limpiarQa(app);                                                         // luego los usuarios qa_
    await app.close();
  });

  it('activos exige pedidos:leer', async () => {
    const { token } = await usuarioConToken(app, [Rol.USUARIO]);
    expect((await http(app).get('/pedidos/activos').set(bearer(token))).status).toBe(403);
    expect((await http(app).get('/pedidos/activos').set(bearer(cajero))).status).toBe(200);
  });
  it('cobrar sin Idempotency-Key → 400', async () => {
    const r = await http(app).post('/pedidos/ped000000001/cobrar').set(bearer(cajero)).send({});
    expect(r.status).toBe(400);
    expect(r.headers['content-type']).toMatch(/problem\+json/);
  });
});
```

Funciones de `test/e2e/helpers.ts`:

| Función | Uso |
|---|---|
| `createTestApp()` | levanta la app (puerto libre, sin migraciones) |
| `http(app).get/post/put/patch/delete(ruta)` | ya lleva `/api/v1` y una IP distinta en cada petición; `raw()` sirve para rutas sin prefijo |
| `bearer(token)` | cabecera de autenticación |
| `idem()` | `Idempotency-Key` nueva |
| `crearUsuarioQa(app, roles)` | crea el usuario de prueba |
| `tokenDe(app, usuId, rolActivo?)` | token para un usuario existente |
| `usuarioConToken(app, roles, rolActivo?)` | crea el usuario y su token |
| `login(app, { usuario, password })` | login por HTTP; requiere AuthModule |
| `limpiarQa(app)` | borra los usuarios QA de la suite |
| `fechaEc(dias)` | fecha relativa a hoy en Ecuador |
| `wsUrl(app, token)` | URL del WebSocket de la suite |
| `db(app)` | `DbService` |

Todo dato de prueba lleva el prefijo `qa_` o el nombre "QA" y se borra en `afterAll`. **Nunca** se ejecutan migraciones ni se toca producción.

Checklist antes de entregar un módulo: `npm run build`, `npm test`, `npm run lint` y tu suite e2e en verde.

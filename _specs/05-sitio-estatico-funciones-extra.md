# 05 — Funciones de negocio del sitio estático que la migración aún no tiene (o tiene incompletas)

> Fuente de verdad del comportamiento: el sitio estático en producción
> `Sal-y-Canela/` (`index.html`, `js/vista-admin.js`, `js/vista-cajero.js`,
> `js/vista-menu.js`, `js/vista-cocina.js`, `js/logica-carrito.js`,
> `js/aplicacion.js`, `assets/styles.css`).
> Estado comparado: `migracion/server` (Fastify+TS) y `migracion/web` (React+Vite+TS) a fecha 2026-10-13.
> Destino: la arquitectura DescubreEC (backend NestJS 11 en `backend/src/modules/<modulo>/`, frontend React 18 JSX en
> `frontend/src/{admin,pages,components,api,utils,context}`). Las rutas de archivo destino de este documento siguen
> ese patrón; si los specs 01–04 fijan otros nombres de módulo/ruta, mandan ellos y aquí solo cambia el nombre.
>
> **Restricción dura:** el esquema `sql/BASE-DATOS-COMPLETA.sql` NO cambia. Todo lo de aquí se implementa con las
> tablas/columnas que ya existen. Ningún punto de este documento requiere migraciones SQL.

---

## 0. Convenciones que usan todas las funciones de abajo

| Tema | Regla del sitio estático (replicar igual) |
|---|---|
| Zona horaria | `America/Guayaquil` (UTC-5). Las fechas de negocio se calculan en **hora local**, nunca con `toISOString().slice(0,10)` (desfasa de noche). Helper literal: `const fechaLocalISO = (d = new Date()) => \`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}\`;` Ponerlo en `frontend/src/utils/format.js` como `fechaLocalISO`. En el backend usar `(now() AT TIME ZONE 'America/Guayaquil')::date`. |
| Fecha de un pedido | `pedidos.ped_fecha` (date local de creación) + `pedidos.ped_hora` (time). Reportes/Consultas/Cuadre filtran por **`ped_fecha`** y `ped_estado`, NO por `facturas.fact_fecha`. |
| IVA | `0` (RIMPE Negocio Popular). `ped_iva = 0`, `ped_subtotal = ped_total`. Textos legales: `RUC 0601335128001 · RIMPE Negocio Popular (exento de IVA)`, dirección `Villalengua y Jorge Drom, Quito`, teléfono `0984 870 280` (constantes `RUC_NEGOCIO`, `DIRECCION_NEGOCIO`, `TELEFONO_NEGOCIO` en `vista-admin.js` L9-11). Llevar a `frontend/src/utils/negocio.js`. |
| Métodos de pago | `metodos_pago`: `met001` Efectivo, `met002` Tarjeta de crédito, `met003` Tarjeta de débito, `met004` Transferencia. Mapa `METODO_NOMBRE` (vista-cajero.js L35-40). |
| Roles | `rol001` administrador, `rol002` cajero, `rol003` mesero, `rol004` usuario, `rol005` cocinero. Etiquetas de UI: `{ cajero:'Caja', mesero:'Mesero', usuario:'Cliente', administrador:'Admin', invitado:'Invitado' }`. |
| "Para llevar" | **En producción el pedido para llevar se reconoce por `ped_nombre_invitado`**: `'Para llevar'` o prefijo `'PL:<nombre>'`. El estático NO escribe `ped_para_llevar`. La migración debe: al LEER, `esParaLlevar = ped_para_llevar OR ped_nombre_invitado = 'Para llevar' OR ped_nombre_invitado LIKE 'PL:%'`; al ESCRIBIR un pedido para llevar, guardar `ped_nombre_invitado = 'PL:' || nombre` **y** `ped_para_llevar = true`. Nombre a mostrar = quitar el prefijo `PL:`. Además cada línea tiene su propio `detalle_pedidos.detped_para_llevar` (pedido de mesa con algún plato empacado). |
| Mesa | Mostrar `mesas.mes_numero` (JOIN), nunca `mes_id`. Texto: `Mesa N` o `Para llevar` si no hay mesa. Mesas físicas 1..12 (`MESAS_FISICAS = 12`, index.html L2730). |
| Cliente vs. quién creó | `nombreUsuario` = cuenta que creó el pedido (`usuarios.usu_nombre` por `usu_id`; si no hay `usu_id` → nombre invitado). `clienteNombre` = a nombre de quién es el pedido (solo si hay `usu_id`): para llevar → nombre sin `PL:`; de mesa → `ped_nombre_invitado`. Rol con que se creó: `ped_creado_rol` (fallback rol de perfil). Lógica literal en `_rowAPedido` (index.html L1694-1781) y `_pedClienteNombre` (vista-admin.js L204-209). |
| Pago mixto | Una factura con >1 fila en `pagos`. Neto de cada fila = `pago_monto - pago_cambio`. Texto: `Mixto (Efectivo $X.XX + Transferencia $Y.YY)`. |
| Moneda | `$` + `toFixed(2)`. En Excel formato `'"$"#,##0.00'`, enteros `'0'`. |

---

## 1. Inventario de brechas (priorizado por uso diario)

Leyenda estado migración: **NO** = no existe, **PARCIAL** = existe con faltantes/bugs, **OK** = equivalente.

| # | Función de negocio | Dónde está en el estático | Estado migración | Prioridad |
|---|---|---|---|---|
| 1 | Regla "Individual"/segundo y descuento sopa $0.50 en precio | `logica-carrito.js` L60-101 | **NO** (server cobra `plat_precio` sin descuento; UI no muestra "Individual") | P0 |
| 2 | Exclusiones por línea con nombre (`sin: X`) en caja/cocina/admin/notas | vista-cajero L504-507, vista-cocina L47-62, vista-admin L214-232 | **PARCIAL** (se guardan, no se muestran: `listarActivos` no trae exclusiones ni opciones) | P0 |
| 3 | Grupos de opciones "elige 1 de N" (catálogo + elección por línea) | index.html `_mapPlato` L1833-1843, `_guardarMenuItemDBInterno` L3232-3270, vista-menu `abrirModalProducto` L350-463 | **PARCIAL** (server inserta `det_opciones_elegidas`, pero `/platos` no devuelve grupos, el admin no los edita y la UI no los pide) | P0 |
| 4 | Para llevar (pedido completo `PL:` y por ítem) | index.html L2214, L2239; vista-menu L10-14, L553-557 | **PARCIAL** (usa solo `ped_para_llevar`; no escribe `PL:`) | P0 |
| 5 | Vista Mesero (mesas activas, agregar a mesa, editar ítems, prioridad, despachar, cambiar mesa) | vista-menu.js `renderMesasActivas` L496-790, `renderProductosMesero` L791+; index.html `actualizarPedido` L2465, `despacharPedido` L2587, `marcarPrioridad` L2605, `cambiarMesaPedido` L2624 | **NO** | P0 |
| 6 | Cobro: Efectivo / Transferencia / **Mixto** + correo opcional + post-cobro (recibo/nota) | vista-cajero L816-913, L1196-1430 | **PARCIAL** (sin mixto en UI, sin correo, sin post-cobro) | P0 |
| 7 | Dividir cuenta (UI) | vista-cajero L920-999, L1366-1381, L1488-1550 | **PARCIAL** (endpoint existe, UI no) | P0 |
| 8 | Cierre de caja del cajero (fondo inicial guardado, esperado, contado, editar cierre) | vista-cajero L637-780 | **PARCIAL** (endpoint existe; no hay UI en Caja) | P0 |
| 9 | "Cobrados hoy" + reimprimir/reenviar Nota de Venta | vista-cajero L560-635, L1069-1194 | **NO** | P0 |
| 10 | Cocina: exclusiones, opciones, Individual, cliente, quién tomó, DESPACHADO, prioridad primero | vista-cocina.js completo | **PARCIAL** | P0 |
| 11 | Admin › Reportes (Hoy con navegación día, "5 días" = semana laboral, Mes con navegación; KPIs; 3 gráficas con desglose en tooltip; tabla; Control de Caja; estado del cierre; Excel 5 hojas) | vista-admin L1754-2294, L2714-3155 | **PARCIAL** (tabs distintos, rango libre, sin gráficas, sin cuadre por pedido) | P0 |
| 12 | Admin › **Consultas** (rango libre, por producto/categoría, desglose expandible, Almuerzo vs Segundo, Precio Unit. catálogo, orden, filtro, KPIs, Excel) | vista-admin L2296-2710; index.html L862-910; styles.css L3037-3157 | **NO** | P0 |
| 13 | Admin › Pedidos: Activos + Historial por día (‹ ›) con método de pago, nota de venta, reenviar correo, motivo de anulación | vista-admin L180-503 | **PARCIAL** (solo activos, sin historial) | P1 |
| 14 | Menú del día: campo = plato del catálogo (FK `_id`) **o** texto libre; registro mensual agrupado por semana; días pasados bloqueados; borrar; tarjeta en Dashboard | vista-admin L563-835 | **PARCIAL** (solo `_texto`, solo un día) | P1 |
| 15 | Llamar mesero desde Caja/Cocina (elegir mesero, enfriamiento 8 s) | index.html L3941-3990, L5272-5312 | **PARCIAL** (endpoint push existe, sin UI ni canal en vivo) | P1 |
| 16 | Gastos: navegación por día, solo hoy editable, tope $999.99, categoría nueva en línea, método efectivo/transferencia/externo | vista-cajero L166-247, vista-admin L3157-3257 | PARCIAL (verificar contra Gastos.tsx) | P1 |
| 17 | Validación de stock al crear pedido + descuento de stock | index.html L2186-2200, L2316-2320 | **NO** (server no valida ni descuenta stock) | P0 |
| 18 | Productos: ingredientes por nombre (crea si no existe), grupos de opciones, `plat_codigo`, stock inicial 20, categorías estándar | index.html L3057-3280, vista-admin L1057-1540 | PARCIAL | P1 |

---

## 2. Reglas de dominio compartidas (P0) — `logica-carrito.js`

### 2.1 Código literal a portar

Crear **dos copias idénticas** (no hay paquete compartido en DescubreEC):
- Backend: `backend/src/modules/pedidos/reglas/reglas-pedido.ts`
- Frontend: `frontend/src/utils/reglasPedido.js`

```js
// Regla fija del negocio: un almuerzo (sopa + segundo) vale $0.50 menos si se
// pide SIN la sopa ("Individual" / "Segundo"). Aplica solo a platos de la
// categoría exacta 'Almuerzos' y a ingredientes excluidos cuyo nombre contenga
// "sopa" (sin importar mayúsculas ni acentos). NO usa plato_ingredientes.pi_descuento.
export const DESCUENTO_SOPA_ALMUERZO = 0.50;
export const CATEGORIA_ALMUERZOS = 'Almuerzos';

export const esSopa = (nombre) =>
  /sopa/i.test((nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, ''));

/** exclusiones: Array<string | {id?, nombre}> → { individual, resto } */
export function formatoExclusiones(exclusiones = []) {
  const nombres = (exclusiones || [])
    .map((e) => (typeof e === 'string' ? e : e?.nombre))
    .filter(Boolean);
  const individual = nombres.some(esSopa);
  const resto = individual ? nombres.filter((n) => !esSopa(n)) : nombres;
  return { individual, resto };
}

/** producto: { precio:number, categoria:string } */
export function calcularPrecioConExclusiones(producto, exclusiones = []) {
  const esAlmuerzo = producto?.categoria === CATEGORIA_ALMUERZOS;
  const descuento = (exclusiones || []).reduce((suma, excl) => {
    const nombre = typeof excl === 'string' ? excl : excl?.nombre;
    return suma + (esAlmuerzo && esSopa(nombre) ? DESCUENTO_SOPA_ALMUERZO : 0);
  }, 0);
  return Math.max(0, Math.round((producto.precio - descuento) * 100) / 100);
}

/** Clave de línea del carrito: mismo plato con distintas exclusiones/opciones/para-llevar = líneas distintas. */
export const exclKey = (ex = []) => [...ex].map((e) => (typeof e === 'string' ? e : (e?.id ?? e?.nombre ?? ''))).sort().join('|');
export const opcionesKey = (op = []) => [...op].map((o) => o?.opcionId ?? o?.opcionNombre ?? '').sort().join('|');
export const lineKey = (ex = [], paraLlevar = false, op = []) =>
  exclKey(ex) + (paraLlevar ? '::llevar' : '') + (op.length ? '::op:' + opcionesKey(op) : '');
```

Nota: en el original la clase del regex es `[̀-ͯ]` (caracteres combinantes U+0300–U+036F literales); `̀-ͯ` es equivalente.

### 2.2 Dónde se aplica (todas obligatorias)

| Lugar | Comportamiento |
|---|---|
| **Backend, crear pedido** (`PedidosService.crear`) | El precio unitario de la línea NO se toma del cliente: `precio = calcularPrecioConExclusiones({ precio: platos.plat_precio, categoria: categorias.cat_nombre }, nombresExcluidos)` donde `nombresExcluidos` = `ingredientes.ing_nombre` de los `ing_id` recibidos. `detped_precio_unit = precio`, `detped_subtotal = round(cantidad*precio, 2)`. Hoy la migración (`pedidos.service.ts` L405-411) usa `plat_precio` sin descuento → cobra $0.50 de más por cada segundo. |
| Backend, editar líneas de pedido (sección 4.2) | Misma fórmula. |
| Frontend, modal de producto / popover mesero | Precio en vivo al marcar/desmarcar ingredientes (`modal-price` / `epop-precio-<idx>`): `$${calcularPrecioConExclusiones(prod, exclusiones).toFixed(2)}`. |
| Carrito (`frontend/src/context/CartContext.jsx` o store equivalente) | `agregarItem(producto, exclusiones=[], paraLlevar=false, opcionesElegidas=[])`: si existe línea con mismo `id` y mismo `lineKey` → `cantidad += 1`; si no, push `{ id, nombre, precio: calcularPrecioConExclusiones(...), imagen, cantidad:1, exclusiones, paraLlevar, opcionesElegidas, lineId: id + (key ? '::'+key : '') }`. Operaciones por `lineId`: `eliminarItem`, `cambiarCantidad` (<=0 elimina), `cambiarParaLlevar(lineId, bool)` (recalcula `lineId`). Persistencia `localStorage['salycanela_orden']` + `localStorage['salycanela_last_updated']` (try/catch). Hoy `cart.store.ts` solo distingue exclusiones (sin opciones ni para llevar). |
| Mostrar una línea (caja, cocina, admin pedidos, resumen, dividir cuenta, recibo, nota de venta) | `const { individual, resto } = formatoExclusiones(nombresExcluidos)`. Render en este orden: nombre · `🥡 Para llevar` (solo si `detped_para_llevar && !pedidoEsParaLlevar`) · pastilla `Individual` (si `individual`) · opciones `Grupo: Opción, ...` · `sin: a, b` (solo `resto`). En recibo/nota: `(Individual)` en negrita itálica y `(sin: ...)`. |
| Consultas (sección 9) | Clasificación Almuerzo/Segundo y Precio Unit. |

Estilo de la pastilla (styles.css L2002-2008), llevar a CSS del frontend:
```css
.tag-individual{display:inline-flex;align-items:center;font-size:.68rem;font-weight:700;color:var(--cinnamon);
  background:#fef5eb;border:1px solid #f6d9b8;border-radius:999px;padding:.1rem .55rem;margin:.25rem .35rem 0 0;vertical-align:middle}
.cocina .tag-individual{font-size:.74rem;padding:.18rem .6rem}
```

Formato de opciones elegidas (vista-cajero L32-33): `opciones.map(o => o.grupoNombre ? \`${o.grupoNombre}: ${o.opcionNombre}\` : o.opcionNombre).join(', ')`.

---

## 3. Catálogo: grupos de opciones e ingredientes (P0/P1)

Tablas: `platos`, `categorias(cat_nombre, cat_color)`, `productos(prod_stock, prod_disponible)`, `plato_ingredientes(plat_id, ing_id)`, `ingredientes(ing_id, ing_nombre)`, `plato_grupos_opciones(grupo_id uuid, plat_id, grupo_nombre, grupo_orden)`, `grupo_opciones(opcion_id uuid, grupo_id, opcion_nombre, opcion_orden)`.

### 3.1 GET catálogo (público) — debe devolver por plato:
```ts
{ id: plat_id, nombre, categoria: cat_nombre ?? 'Sin categoría', descripcion, precio: Number(plat_precio), imagen, tag, codigo: plat_codigo,
  destacado, permiteExcluir: plat_permite_excluir, activo, createdAt: plat_created_at,
  stock: productos.prod_stock ?? 0, disponible: productos.prod_disponible ?? false,
  ingredientes: [{ id: ing_id, nombre: ing_nombre }],
  gruposOpciones: [{ id: grupo_id, nombre: grupo_nombre, opciones: [{ id: opcion_id, nombre: opcion_nombre }] }] } // ordenados por grupo_orden / opcion_orden
```
Más `GET categorias` con `cat_nombre, cat_color` (incluye categorías sin platos; el selector del admin las necesita). Colores se aplican como variable CSS inline `--cat-c`.
Hoy `CatalogoService.platos()` no devuelve ingredientes (hay endpoint aparte) ni grupos → agregar con `jsonb_agg` o 2 queries.

### 3.2 Guardar producto (admin) — `_guardarMenuItemDBInterno` (index.html L3110-3278)
1. Categoría por **nombre**: buscar `categorias.cat_nombre = $1`; si no existe, insertarla.
2. Ingredientes por **nombre** (lista de texto del form, únicos): `ingredientes` con `ilike(ing_nombre, nombre)`; si no existe, insertar. Luego `DELETE plato_ingredientes WHERE plat_id` + insertar uno por uno.
3. Insert nuevo: `plat_codigo = PREFIJO + '-' + String(Date.now()).padStart(3,'0')` con `_CAT_PREFIX = { Desayunos:'DES', Almuerzos:'ALM', 'Platos Fuertes':'PLA', 'Bebidas Calientes':'BEV', 'Bebidas Frías':'BEF', Postres:'POS', Entradas:'ENT', Bocaditos:'BOC', Sopas:'SOP' }` (fallback 3 primeras letras en mayúscula o `'PLT'`).
4. Stock: si el plato no tiene fila en `productos`, insertar `{prod_stock: stock_inicial ?? 20, prod_disponible: stock_inicial > 0}`; si tiene, ajustar a la diferencia.
5. Grupos: `DELETE plato_grupos_opciones WHERE plat_id` (cascada borra `grupo_opciones`), luego por cada grupo `{nombre, opciones:string[]}` **con ≥2 opciones**: insert grupo (`grupo_orden = i`) y sus opciones (`opcion_orden = j`). Form: filas "Nombre del grupo" + "opciones separadas por coma" (`_leerGruposOpcionesForm`, vista-admin L1338-1376).
6. Orden fijo de categorías en el selector: `['Desayunos','Entradas','Almuerzos','Platos Fuertes','Sopas','Bocaditos','Bebidas Calientes','Bebidas Frías','Postres']` (`_CATS_ORDER`, L126).
7. Validaciones: nombre normalizado Title Case (`_normalizarTitleCase`), duplicado de nombre bloquea solo si el nombre cambió (`_prodFormNombreOriginal`), comparación sin acentos.
Endpoint: `POST/PUT /platos` aceptan `{ nombre, categoria, descripcion, precio, imagen, tag, destacado, permiteExcluir, activo, stockInicial, ingredientes: string[], gruposOpciones: [{nombre, opciones: string[]}] }` y hacen todo en **una transacción**.

### 3.3 Modal de producto del menú (cliente) — `abrirModalProducto` (vista-menu L350-463)
Si `permiteExcluir && ingredientes.length` → checkboxes marcados (desmarcar = excluir). Por cada grupo → radios (`name="modal-grupo-<gi>"`), selección obligatoria por grupo. Al confirmar: `opcionesElegidas = [{ grupoId, grupoNombre, opcionId, opcionNombre }]`, `exclusiones = [{ id, nombre }]`. Si el plato no permite excluir ni tiene grupos, "Ordenar" agrega directo.

---

## 4. Pedidos (P0)

Tablas: `pedidos`, `detalle_pedidos`, `det_exclusiones(detped_id, ing_id)`, `det_opciones_elegidas(detped_id, grupo_id, grupo_nombre, opcion_id, opcion_nombre)`, `mesas`, `productos`.

### 4.1 Crear pedido — `enviarACaja` (index.html L2137-2322)
Body: `{ mesa?: number, paraLlevar?: boolean, nombre?: string (invitado o quien retira), clienteNombre?: string, items: [{ platId, cantidad, paraLlevar, exclusiones: ing_id[], opciones: [{grupoId, grupoNombre, opcionId, opcionNombre}] }] }`. Rol activo e id de usuario salen del JWT.
Pasos (en transacción):
1. Si no es para llevar y viene `mesa`: `SELECT mes_id FROM mesas WHERE mes_numero=$1`; si no existe → 400 `No se encontró la mesa N.`
2. **Reemplazo del pendiente previo**: si hay mesa → borrar pedidos `pendiente` de esa `mes_id` (primero `det_exclusiones`, `det_opciones_elegidas`, `detalle_pedidos`, luego `pedidos ... AND ped_estado='pendiente'`). Si no hay mesa y el creador tiene rol `usuario` → borrar su pendiente sin mesa (`usu_id=$1 AND mes_id IS NULL`). Nunca para mesero/cajero/admin sin mesa.
3. **Stock**: `SELECT plat_id, prod_stock, prod_disponible FROM productos WHERE plat_id = ANY($1) FOR UPDATE`; si `!prod_disponible || cantidad > prod_stock` → 409 con `"<nombre>" no se puede pedir: agotado | solo hay N disponibles`.
4. Insert `pedidos`: `ped_creado_rol = rolActivo`, `ped_nombre_invitado = paraLlevar ? 'PL:'+nombre : (clienteNombre || (usu_id ? null : nombre))`, `ped_para_llevar = paraLlevar`, `ped_fecha`/`ped_hora` locales, `ped_iva = 0`.
5. Por ítem: precio server-side (§2.2), `detped_para_llevar = paraLlevar || item.paraLlevar`; insertar exclusiones y opciones correlacionando por **la línea recién insertada** (no por `plat_id`).
6. `ped_subtotal = ped_total = Σ detped_subtotal`.
7. Descontar stock: `UPDATE productos SET prod_stock = prod_stock - $cant WHERE plat_id=$1` (y `prod_disponible=false` si llega a 0 — confirmar contra `actualizarStock` L2051-2064 al implementar).
8. Emitir evento en vivo `orders:changed` y `stock:changed`.

### 4.2 Editar líneas de un pedido pendiente — `actualizarPedido` (index.html L2465-2583)
`PUT /pedidos/:id/items` con la lista completa de líneas. Transacción: insertar las nuevas líneas (con exclusiones/opciones), luego borrar las previas **por `detped_id`** (primero sus exclusiones/opciones), recalcular totales y `ped_despachado = false`. Lista vacía → borrar el pedido (solo si `pendiente`). El mesero no puede dejarlo vacío desde su UI (vista-menu L665-668).

### 4.3 Flags del mesero
| Acción | Estático | Endpoint propuesto | Columna |
|---|---|---|---|
| Prioridad (cliente con urgencia) | `marcarPrioridad` L2605 | `PATCH /pedidos/:id/prioridad {prioridad:boolean}` | `ped_prioridad` |
| Despachado (recogido de cocina) | `despacharPedido` L2587 | `PATCH /pedidos/:id/despachado {despachado:boolean}` | `ped_despachado` |
| Cambiar número de mesa | `cambiarMesaPedido` L2624 | `PATCH /pedidos/:id/mesa {numero}` | `mes_id` |

Reglas de cambiar mesa: no aplica a para llevar (`'Un pedido "para llevar" no tiene número de mesa.'`); mesa inexistente → error; si otra mesa ya tiene un pedido `pendiente` → `La mesa N ya tiene un pedido activo.`
Mesas ocupadas para el grid 1..12: mesas con algún pedido `pendiente` (`_mesasOcupadas`, L2733). Endpoint `GET /mesas/ocupadas` → `number[]`.

### 4.4 Listar activos — forma de respuesta completa
`GET /pedidos/activos` (hoy) debe devolver por pedido: `ped_id, mes_numero, esParaLlevar, ped_nombre_invitado, nombreUsuario, clienteNombre, rol (ped_creado_rol || rol perfil || 'usuario' | 'invitado'), ped_estado, ped_fecha, ped_hora, ped_created_at, ped_total, ped_despachado, ped_prioridad` e `items: [{ detped_id, plat_id, plat_nombre, plat_imagen, cantidad, precio_unit, subtotal, para_llevar, exclusiones:[{id,nombre}], opciones:[{grupo_id, grupo_nombre, opcion_id, opcion_nombre}] }]` ordenados por `detped_id`. Filtro: `ped_estado='pendiente'` (`en_proceso` también en admin), `ped_fecha >= hoy`. Hoy la migración solo trae `plat_nombre, cantidad, para_llevar` y devuelve `mes_id` (la UI muestra "Mesa mes003").

---

## 5. Vista Mesero (P0) — `vista-menu.js`

Ruta frontend: `frontend/src/pages/Mesero.jsx` (o sección del menú cuando `rol === 'mesero'`).
- **Mesas activas** (`renderMesasActivas` L496-790): tarjetas de pedidos pendientes, **prioritarios primero**. Cada tarjeta: `🔥 Prioridad` (si aplica), `🍽️ Mesa N` / `🛍 Para llevar`, `👤 cliente`, `N ítems`, total, botón prioridad (toggle, `aria-pressed`) y botón despachar (toggle).
- Tocar una tarjeta la selecciona como **destino** (`meseroMesaTarget`): los productos que se toquen abajo se agregan a ESA mesa (snapshot `_meseroOriginalItems` para Cancelar/Guardar ✓; Guardar solo visible si hubo cambios → llama 4.2).
- Toggle "🥡 Los próximos ítems son para llevar" (`_meseroItemParaLlevar`) para pedidos de mesa; la clave de fusión de líneas incluye `'::llevar'|'::mesa'`.
- Detalle de la mesa: filas `cantidad× nombre [🥡] $subtotal` con − / + y botón ⚙ que abre popover para editar exclusiones/opciones de ESA línea con precio en vivo (`_popoverEdicionHtml` L141-183, `_editarItemPedido` L125-140).
- ✏️ cambiar número de mesa (4.3).
- Lista de productos por categoría colapsable, **"Almuerzos" primero**; productos con exclusiones/grupos abren popover antes de agregar.
- Toast al agregar: `"<nombre> (Individual)" agregado a Mesa N (para llevar)` según `formatoExclusiones`.
- Recibe "llamado" de caja (§7.6): sonido + Notification `🔔 Caja te está llamando` + toast, solo si `rolActivo === 'mesero'` y `payload.mesero_id === user.id`.

---

## 6. Cocina (P0) — `vista-cocina.js`

`frontend/src/pages/Cocina.jsx`. Solo lectura. Datos = 4.4 con `ped_estado='pendiente'`, `ped_fecha >= hoy`, orden por `ped_created_at` y luego **estable por prioridad** (`sort((a,b) => (b.ped_prioridad?1:0) - (a.ped_prioridad?1:0))`).
Tarjeta: banner `🔥 PRIORIDAD` (clase `cocina-prioridad-banner`), clase `--prioridad` (borde rojo 3px pulsante), marca de agua **DESPACHADO** si `ped_despachado` (clase `cajero-order-card--despachado`), `🍽️ Mesa N`/`🛍 Para llevar`, pastilla de rol + nombre de quien lo tomó, `👤 Pedido de: cliente`, hora `HH:MM`, ítems `N× nombre` + 🥡 + `Individual` + opciones + `sin:`. Contador `cocina-stat-pedidos`. Botón "Llamar mesero" (§7.6). Refresco por evento en vivo (fallback polling 10 s).

CSS a portar (styles.css L575-601):
```css
.cajero-order-card--prioridad{border-color:#dc2626;border-width:3px;box-shadow:0 0 0 3px rgba(220,38,38,.15),0 4px 18px rgba(220,38,38,.25);animation:prioridadPulso 1.8s ease-in-out infinite}
.cocina-prioridad-banner{background:#dc2626;color:#fff;text-align:center;font-weight:900;font-size:1rem;letter-spacing:.1em;padding:.4rem;animation:prioridadParpadeo 1.4s ease-in-out infinite}
@keyframes prioridadPulso{0%,100%{box-shadow:0 0 0 3px rgba(220,38,38,.15),0 4px 18px rgba(220,38,38,.25)}50%{box-shadow:0 0 0 7px rgba(220,38,38,.06),0 4px 26px rgba(220,38,38,.4)}}
@keyframes prioridadParpadeo{0%,100%{opacity:1}50%{opacity:.78}}
@media (prefers-reduced-motion:reduce){.cajero-order-card--prioridad,.cocina-prioridad-banner{animation:none}}
```

---

## 7. Caja (P0) — `vista-cajero.js`

`frontend/src/pages/Caja.jsx` + componentes `frontend/src/components/caja/{ModalPago,ModalDividirCuenta,ModalCorreoNota,CierreCaja,CobradosHoy}.jsx`.

### 7.1 Tarjetas de pedidos pendientes (`renderCajeroView` L451-555)
Orden por `createdAt` asc. Stats: `stat-pedidos` (cantidad), `stat-total` (Σ total por cobrar). Ítems con el formato §2.2 y `$precio*cantidad`. Botones: **Cobrado ✓** (flex 2), **✂️ Dividir** (solo si `items.length > 1 || items[0].cantidad > 1`), **Anular** (modal con motivo opcional; texto: `Se anulará el pedido de <Mesa N> (<nombreUsuario>) por $X y se repondrá el stock.`).

### 7.2 Modal de pago (L816-913, L1196-1406)
Radios: `met001` Efectivo (default), `met004` Transferencia, `mixto`. (El estático no ofrece tarjetas en UI; los ids `met002/003` existen solo en datos.)
- **Efectivo**: input "Monto recibido" con foco; cambio en vivo `Cambio: $X` verde/rojo; validar `monto >= total` y `monto <= 5000` (`_CC_MAX`). Enviar `{metodoId:'met001', monto, cambio: monto-total}`.
- **Transferencia**: `{metodoId:'met004', monto: total, cambio: 0}`.
- **Mixto**: un solo input "Efectivo"; transferencia = `max(0, round((total - efectivo)*100)/100)` calculada sola (pensado para cajeros mayores). Mensajes: si `efectivo >= total` → `Ya cubre todo — usa el método "Efectivo" en vez de mixto` (rojo, bloquea); si válido → `✓ Listo para cobrar` (verde). Enviar `pagos: [{metodo_id:'met001', monto: efectivo, cambio:0}, {metodo_id:'met004', monto: transferencia, cambio:0}]`.
- **Correo opcional**: checkbox. Si el pedido es de una cuenta con rol `usuario` y tiene email → checkbox marcado con texto `Enviar Nota de Venta a <email>`; si no, desmarcado y al marcar aparece input (regex `^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`). Se guarda en `facturas.fact_email`.
- Enter en inputs = confirmar. Botón muestra `Procesando…`.
- Tras cobrar: **modal post-cobro** con "Imprimir recibo" / "Nota de Venta" (L1409-1430) y, si hubo email, enviar la nota (§7.4).
Backend: `POST /pedidos/:id/cobrar` ya soporta `pagos[]` (validación de suma neta = total).

### 7.3 Dividir cuenta (L920-999, L1366-1381, L1488-1550)
Modal con una fila por línea: nombre, `$precio c/u · detalles · N en total`, stepper −/input/+ (0..cantidad). Resumen en vivo `dividir-cuenta-subtotal` y `dividir-cuenta-resto`. Botón confirmar deshabilitado si `subtotal <= 0 || subtotal >= total - 0.001` (no se divide el 100 %).
**Clave:** confirmar NO llama a dividir; abre el modal de pago con un pedido sintético `{ total: subtotal }` (`_divisionEnCurso = { padreId, seleccion:[{detpedId,cantidad}], subtotal, mesa, idUsuario, paraLlevar }`). Solo al pulsar "✓ Cobrar" se ejecuta `POST /pedidos/:id/dividir` → `nuevoPedId` → `POST /pedidos/:nuevoPedId/cobrar`. Cancelar no deja rastro. Si la división se creó y el cobro falla, refrescar (queda como pedido pendiente normal).

### 7.4 Nota de Venta y recibo (L1004-1194)
- `numNota = 'NV-' + factNumero.replace('FACT-','').padStart(6,'0')`.
- HTML de la nota (literal en L1077-1155): cabecera 3 columnas (Sal y Canela / Restaurante Artesanal / dirección | RUC, Régimen RIMPE — Negocio Popular, Dirección, Teléfono | NOTA DE VENTA, número en rojo, fecha y hora **del cobro** `ped_cobrado_en`), datos cliente (`nombreUsuario || 'Consumidor Final'`, Identificación `9999999999999`, Mesa), tabla `# | Descripción | Cant. | P. Unitario | Total` con anotaciones §2.2, `VALOR TOTAL`, `Forma de pago: <método o Mixto(...)> · Total pagado`. Imprimir: `window.open('', '_blank', 'width=900,height=700')` + `print()` a los 400 ms.
- Reenviar por correo: `POST /pedidos/:id/email-receipt { email, html, numNota }` (ya existe en migración; exige `caja:gestionar`). Modal `correo-nota` precargado con `fact_email` o email del cliente.
- Recibo POS 80 mm: `imprimirRecibo` L1004-1066 (ventana 380×650).
Ubicar el generador en `frontend/src/utils/notaVenta.js` (`construirNotaVentaHtml(pedido, factNumero, metodoPagoNombre, fechaCobro) → { numNota, html }`).

### 7.5 Cobrados hoy + Cierre de caja (L560-780)
- **Cobrados hoy**: tabla (desktop) / tarjetas (móvil): Mesa, Cliente (`clienteNombre || nombreUsuario`), Hora cobro, Método (pastilla azul `#5b7fa6` "Mixto" con title del desglose), Total, acciones 🖨️ Imprimir / ✉️ Enviar. Endpoint `GET /pedidos/cobrados?fecha=YYYY-MM-DD` (mismo shape 4.4 + `fact_numero, fact_email, pagos[{metodo_id, metodo_nombre, pago_monto, pago_cambio}], ped_cobrado_en`).
- **Cierre de caja (solo hoy)**:
  - `efectivoVentas` = Σ por pedido cobrado hoy de `Σ(pago_monto - pago_cambio)` de filas con método Efectivo (incluye la pierna efectivo de mixtos).
  - `gastosCaja` = Σ `gastos.gast_monto` de hoy con `gast_metodo_pago='efectivo'`.
  - Si ya existe `cierres_caja` de hoy → vista "CERRADO" (fondo, ventas efectivo, gastos informativo si >0, esperado, contado, diferencia verde si 0 / roja si ≠0 con formato `+$X`/`-$X`, `Cerrado por <nombre> a las HH:MM — "<notas>"`) + botón **Editar cierre** (reabre el form con valores previos).
  - Form: Fondo inicial (prefill: `localStorage['sc_fondo_inicial_hoy'] = {fecha, monto}` si es de hoy; si no, `cierre_fondo_inicial` del último cierre) con botón 💾 Guardar (solo localStorage); "Efectivo esperado" en vivo = `fondo + efectivoVentas - gastosCaja` + nota `Ya descuenta $X en gastos pagados desde la caja hoy`; "Efectivo contado"; notas (maxlength 200). Topes `_CC_MAX = 5000`.
  - Enviar `POST /cash/close { fecha, fondoInicial, efectivoContado, notas }` (ya existe, espejo de `cerrar_caja`).
  - El cuadro se recalcula al cambiar gastos.

### 7.6 Llamar mesero (index.html L3941-3990, L5254-5312)
Botón en Caja y en Cocina → modal con meseros activos (`listar_empleados` filtrado `emp_activo !== false && rol_ids incluye 'rol003'`; mostrar `usu_nombre usu_apellido` con avatar inicial). Al elegir: enfriamiento **8 s** (`_llamadoMeseroBloqueado`), evento en vivo `waiter:call { mesero_id }` por WebSocket + `POST /tables/call-waiter { meseroId }` (push, best-effort), toast `🔔 Llamando al mesero…`. Endpoint `GET /employees/meseros` (o reutilizar `/employees` filtrando en el front).

---

## 8. Admin › Reportes (P0) — `renderReportes` (vista-admin L1754-2294)

`frontend/src/admin/ReportesAdmin.jsx` (mismo nombre que DescubreEC), gráficas con **recharts** (`frontend/src/admin/charts.jsx`, como DescubreEC) en vez de Plotly, colores Sal y Canela.

### 8.1 Pestañas de período (`#rep-periodo-tabs`, `data-period`)
| Tab | Rango | Navegación | Etiquetas |
|---|---|---|---|
| `hoy` (default al entrar) | un día: `fechaConOffset(_repDiaOffset)` | ‹ › día a día (`rep-dia-ant/sig`), › deshabilitado en 0; label `Hoy`/`Ayer`/`lun 06 oct` (`toLocaleDateString('es-EC',{weekday:'short',day:'2-digit',month:'short'})`) | gráfico `Ventas por hora (hoy)`; tabla `Pedidos cobrados hoy` o `Pedidos cobrados — <label>` |
| `semana` ("5 días") | **semana laboral lun–vie** que contiene hoy: desde el lunes hasta hoy, o hasta el viernes si hoy es sáb/dom (`_rangoSemanaLaboral` L73-79) | sin navegación | `semana del 6 al 10 de octubre` (`_formatRangoFechas` L84-92: si cruza mes `del 29 de septiembre al 3 de octubre`) |
| `mes` | mes calendario `hoy.getMonth() + _repMesOffset`: del 1 a hoy (mes actual) o al último día (meses pasados) | ‹ › mes a mes (`rep-mes-ant/sig`), nunca futuro; label `Octubre 2026` | `Ventas de octubre de 2026` |

Mientras carga, deshabilitar "Exportar". Protección de carrera: contador `_reportesGen`; si cambió de pestaña antes de que termine, no dibujar.

### 8.2 Datos (un endpoint)
`GET /reports/periodo?desde&hasta` →
```ts
{
  cobrados: Array<{ ped_id, ped_total, ped_fecha, ped_cobrado_en, ped_nombre_invitado, usu_id, ped_creado_rol, mes_numero,
                    items: [{ cantidad, subtotal, plat_nombre, cat_nombre }],
                    fact_numero, pagos: [{ metodo_id, metodo_nombre, pago_monto, pago_cambio }] }>, // ped_estado='cobrado' AND ped_fecha BETWEEN, ORDER BY ped_cobrado_en DESC
  anulados: Array<{ ped_id, ped_total, ped_fecha, ped_anulado_en, ped_motivo_anulacion, ped_nombre_invitado, usu_id, ped_anulado_por, anulado_por_nombre, mes_numero }>, // ped_estado='anulado'
  gastos: { negocio: number /* efectivo+transferencia */, externos: number }  // gastos con gast_fecha BETWEEN
}
```
Nombres de usuario resueltos en SQL (`LEFT JOIN usuarios`) — el estático los resolvía en el cliente con `listar_usuarios`.

### 8.3 KPIs (`reportes-kpis`)
- **Ingresos (<periodoLabel>)** = Σ `ped_total` cobrados.
- **Gastos** = Σ gastos con método `efectivo` o `transferencia` (los `externo` NO restan).
- **Ganancia neta** = ingresos − gastos (verde `#16a34a` si ≥0, rojo `#dc2626` si <0).
- **Gastos externos** (solo si >0): `— informativo, no afecta la ganancia`.
- Mini KPIs (`resumen-kpis`): `Pedidos cobrados`, `Total vendido` (canela).

### 8.4 Gráfica 1 — ventas por hora / por día **con detalle de productos en el tooltip**
- `hoy`: 18 barras `06:00`…`23:00`; bucket = `new Date(ped_cobrado_en).getHours() - 6` (local); y = Σ `ped_total`.
- `semana`: una barra por día entre desde y hasta (`toLocaleDateString('es-EC',{weekday:'short',day:'2-digit'})`), agrupando por `ped_fecha`.
- `mes`: el estático hace **los últimos 30 días contados desde hoy** (L1999-2015) aunque se navegue a un mes pasado (las barras de un mes anterior salen vacías). **Implementar una barra por día del rango desde..hasta** (`dd/mm`) — corrige ese defecto sin cambiar datos; dejarlo anotado.
- Para cada barra, `detalle` = productos vendidos en ese bucket: mapa `plat_nombre → Σ cantidad`, ordenado desc, texto una línea por producto `Nombre: N`; vacío → `Sin ventas`.
- Tooltip: `<b>x</b> · Ventas: <b>$y</b>` + línea en blanco + detalle. Estilo tooltip: fondo `#3B1A08`, borde `#3B1A08`, texto `#FDF6EE`, 13px, alineado a la izquierda.
- Barras: `rgba(200,86,26,.85)` si >0, `rgba(200,86,26,.2)` si 0, borde `#a84515`, radio 6. Eje Y con prefijo `$`, 2 decimales. Si hay >10 etiquetas, mostrar 1 de cada `ceil(n/8)` con ángulo −40°. Sin zoom/pan.

### 8.5 Gráfica 2 — todos los productos vendidos (no solo top 5)
Barras horizontales, `rgba(59,26,8,.75)` borde `#3B1A08`, radio 4; x = unidades, tooltip `Unidades: N · Total vendido: $X`. Alto dinámico `max(260, n*34 + 40)` px; ticks enteros cada `max(1, ceil(max/6))`; nombres completos (margen izq. 90 px móvil ≤640 / 130 px).

### 8.6 Gráfica 3 — por categoría con desglose
Agrupa `cat_nombre || 'Sin categoría'`; unidades, ingresos, y desglose `Plato: N` por línea en el tooltip. Barras canela con etiqueta de valor afuera (`#3B1A08`). Alto `max(220, n*40 + 40)`.

### 8.7 Tabla de pedidos cobrados (`resumen-tabla-wrap`)
Columnas: `Fecha / Hora` (`ped_cobrado_en` → `dd/mm HH:MM`), `Mesa`, `Cliente` (regla §0: para llevar → nombre sin `PL:`; sin `usu_id` → invitado; con `usu_id` → `ped_nombre_invitado` o nombre de la cuenta), `Ítems` (Σ cantidad), `Total` (canela, negrita). Vacío: `No hay pedidos cobrados en este período.`

### 8.8 Desglose por método (compartido por Cuadre y Excel)
```js
const porMetodo = {}; let totalMixtos = 0, cantidadMixtos = 0;
for (const p of cobrados) {
  if (p.pagos.length > 1) {            // mixto: reparte el dinero real, NO suma cantidad
    cantidadMixtos++; totalMixtos += +p.ped_total;
    for (const pg of p.pagos) { const m = pg.metodo_nombre ?? 'Sin registrar';
      (porMetodo[m] ??= { total: 0, cantidad: 0 }).total += (+pg.pago_monto) - (+pg.pago_cambio); }
  } else { const m = p.pagos[0]?.metodo_nombre ?? 'Sin registrar';
    const b = (porMetodo[m] ??= { total: 0, cantidad: 0 }); b.total += +p.ped_total; b.cantidad += 1; }
}
if (cantidadMixtos) porMetodo['Mixto'] = { total: totalMixtos, cantidad: cantidadMixtos }; // informativo
```

### 8.9 Control de Caja (solo pestaña `hoy`, día seleccionado) — `_renderCuadreCaja` L2924-3115
Endpoint `GET /reports/cuadre?fecha=` → todos los pedidos de ese `ped_fecha` (cualquier estado) ordenados por `ped_hora`, con `ped_estado, ped_total, usu_id, creador_nombre, ped_creado_rol, ped_cobrado_por, cobrado_por_nombre, cobrado_por_rol, ped_anulado_por, anulado_por_nombre, ped_hora, mes_numero, pagos[]`; más gastos del día por método (`gast_monto, gast_metodo_pago`) y la fila de `cierres_caja` del día.
- Encabezado `Control de Caja — <label>`.
- KPIs: Pedidos creados; Cobrados por caja (verde); Pendientes de cobro (rojo si >0, verde si 0); Anulados (gris); **Diferencia** = creados − cobrados − anulados → `⚠ N` rojo si >0, `✓ 0` verde.
- Franja de píldoras (`cuadre-metodo-pill`, color vía `--pill-c`): `Efectivo en caja` (#16a34a), `Transferencia` (#5b7fa6), `Tarjetas` (crédito+débito combinadas, `var(--brown-dark)`), `Mixto (informativo)` (#a8441a, si hay), otros métodos, `Gastos de caja` (−efectivo, #dc2626, si hay) y `Gastos por transferencia` (−, si hay). Formato `Etiqueta: $X (n)`, negativos `−$X`.
- Tabla, una fila por pedido: `Pedido` (Mesa N / Para llevar + hora `HH:MM`), `Monto`, `Creado por` (pastilla de rol con `ped_creado_rol` + nombre; invitado), `Estado` (`✓ Cobrado` verde / `✕ Anulado` rojo / `⏳ Pendiente` canela), `Cobrado por`, `Método de pago` (color por método; mixto `#a8441a` texto "Mixto" con title del desglose), `Recibido en efectivo` (Σ `pago_monto` de filas Efectivo — lo que entregó el cliente, sin restar cambio; `—` si 0), `Anulado por`.
- Clic en el encabezado "Método de pago" alterna orden cronológico ↔ **agrupado por método** con prioridad `Efectivo 0, Transferencia 1, Tarjeta de crédito 2, Tarjeta de débito 3, Mixto 4, otros 99`, desempate por hora. Texto del th: `Método de pago ↕` / `Método de pago ▾ agrupado`.
- Debajo, **estado del cierre** (solo lectura para el admin; "lo hace el cajero desde su panel"): misma tarjeta "CERRADO" de §7.5 sin botón editar, o `Todavía no se ha cerrado la caja de este día`.

### 8.10 Exportar a Excel (5 hojas, estilo de marca) — `_exportarReporteExcel` L2714-2917
Generar en el **frontend** (reutiliza los datos ya cargados, como el estático) con **`xlsx-js-style@1.2.0`** (la `xlsx` comunitaria de DescubreEC no escribe estilos). Crear `frontend/src/admin/excelMarca.js` con la paleta y helpers:
```js
export const PALETA = { CINNAMON:'C8561A', BROWN_DARK:'3B1A08', CREAM:'FDF6EE', WHITE:'FFFFFF', BORDER:'E0C9B0', ROJO_ANULADO:'FDECEC', ROJO_TEXTO:'991B1B' };
const thin = { style:'thin', color:{ rgb: PALETA.BORDER } };
export const borderAll = { top:thin, bottom:thin, left:thin, right:thin };
export const S = {
  title:    { font:{ bold:true, sz:16, color:{ rgb:PALETA.WHITE } }, fill:{ fgColor:{ rgb:PALETA.BROWN_DARK } }, alignment:{ horizontal:'left', vertical:'center' } },
  subtitle: { font:{ sz:10, color:{ rgb:PALETA.WHITE } }, fill:{ fgColor:{ rgb:PALETA.BROWN_DARK } }, alignment:{ horizontal:'left', vertical:'center' } },
  seccion:  { font:{ bold:true, sz:11, color:{ rgb:PALETA.WHITE } }, fill:{ fgColor:{ rgb:PALETA.BROWN_DARK } }, alignment:{ horizontal:'left', vertical:'center' } },
  label:    { font:{ bold:true, color:{ rgb:PALETA.BROWN_DARK } }, fill:{ fgColor:{ rgb:PALETA.CREAM } }, border:borderAll },
  value:    { font:{ color:{ rgb:PALETA.BROWN_DARK } }, border:borderAll },
  valueBold:{ font:{ bold:true, color:{ rgb:PALETA.CINNAMON } }, border:borderAll },
  header:   { font:{ bold:true, color:{ rgb:PALETA.WHITE } }, fill:{ fgColor:{ rgb:PALETA.BROWN_DARK } }, alignment:{ horizontal:'center', vertical:'center' }, border:borderAll },
  cell:       (bg) => ({ font:{ color:{ rgb:PALETA.BROWN_DARK } }, fill:{ fgColor:{ rgb:bg } }, border:borderAll, alignment:{ vertical:'center' } }),
  cellRight:  (bg) => ({ ...S.cell(bg), alignment:{ horizontal:'right', vertical:'center' } }),
  cellCenter: (bg) => ({ ...S.cell(bg), alignment:{ horizontal:'center', vertical:'center' } }),
};
export const MONEY_FMT = '"$"#,##0.00'; export const INT_FMT = '0';
// z SIEMPRE explícito (evita heredar formato moneda de la celda vecina en algunos lectores)
export const cell = (v, s, z) => { const c = { v, s }; c.z = z || (typeof v === 'number' ? INT_FMT : 'General'); if (typeof v === 'number') c.t = 'n'; return c; };
export const merge = (ws, r1, c1, r2, c2) => { (ws['!merges'] ??= []).push({ s:{ r:r1, c:c1 }, e:{ r:r2, c:c2 } }); };
export const cargarXlsx = () => import('xlsx-js-style'); // carga diferida
```
Filas alternadas: `i % 2 === 0 ? WHITE : CREAM`.
Hojas:
1. **Resumen** (3 col, anchos 26/20/16, alto filas 26/16/16): título `Sal y Canela — Reporte de Ventas` (merge A1:C1), subtítulo `RUC 0601335128001 · RIMPE Negocio Popular (exento de IVA)` (merge), `Villalengua y Jorge Drom, Quito · 0984 870 280` (merge), vacía, `Período`, `Desde`, `Hasta`, `Generado` (`toLocaleString('es-EC')`), vacía, sección `Indicadores` (merge fila 10), `Total vendido` (valueBold, moneda), `Pedidos cobrados`, `Promedio por pedido`, `Pedidos anulados`, `Valor anulado (no vendido)`, vacía, sección `Desglose por método de pago` (merge fila 17), header `Método | Pedidos | Total`, filas `porMetodo` ordenadas por total desc.
2. **Pedidos**: `Fecha / Hora | Mesa | Cliente | Ítems | Método de pago | Total` (anchos 20/14/22/8/16/14), fecha `dd/mm/yyyy HH:MM`.
3. **Anulados**: `Fecha / Hora | Mesa | Cliente | Total | Motivo | Anulado por` todas con fondo `FDECEC`, total en `991B1B` negrita; si no hay: `Sin pedidos anulados en este período` en itálica.
4. **Top productos**: `Producto | Unidades vendidas | Ingresos` ordenado por ingresos desc (todos los productos).
5. **Por categoría**: `Categoría | Unidades vendidas | Ingresos`.
Archivo: `sal-y-canela-reporte-<periodo>-<desde>[_a_<hasta> si periodo≠hoy].xlsx`. Mientras genera: botón `Generando…` deshabilitado; error → toast `No se pudo generar el archivo Excel`.

> El export server-side actual (`ReportesService.exportarExcel`, 2 hojas con `json_to_sheet`) no equivale; reemplazarlo por este o eliminarlo.

---

## 9. Admin › Consultas (P0) — `vista-admin.js` L2296-2710

Ítem de sidebar **"Consultas"** en el grupo **ANÁLISIS**, debajo de "Reportes". Archivo `frontend/src/admin/ConsultasAdmin.jsx`, ruta `/admin/consultas`.

### 9.1 Estado del componente (equivalente a las variables de módulo L106-114)
```js
const [desde, setDesde] = useState(primerDiaDelMes);   // _consultasRangoPorDefecto: 1° del mes actual .. hoy (fechas locales)
const [hasta, setHasta] = useState(hoyLocal);
const [crudo, setCrudo] = useState([]);                // [{producto, categoria, tipo, precio, cantidad, valor}] una fila por línea
const [agrupar, setAgrupar] = useState('producto');    // 'producto' | 'categoria'
const [ordenCol, setOrdenCol] = useState('valor');     // 'nombre' | 'cantidad' | 'precio' | 'valor'
const [ordenDir, setOrdenDir] = useState('desc');      // 'asc' | 'desc'
const [filtro, setFiltro] = useState('');
const [expandidas, setExpandidas] = useState(new Set()); // nombres de categoría abiertas
```
Al **entrar al módulo** se busca siempre (datos frescos). La consulta al servidor **solo** se repite con "Buscar" (y al entrar); agrupar/filtrar/ordenar/expandir trabajan sobre `crudo` en memoria (`useMemo`). Cambiar de agrupación **cierra todas las categorías expandidas**.

### 9.2 Toolbar (index.html L866-906)
`Desde` (date) · `Hasta` (date) · **Buscar** (fondo canela, ícono lupa; deshabilitado mientras carga) · **Excel** (ícono descarga) · segmentado `Por producto | Por categoría` (activo = fondo `var(--brown-dark)` texto blanco) · búsqueda `Filtrar por nombre…` (input type=search) · **solo móvil** select "Ordenar por" con opciones:
`valor-desc` Valor: mayor a menor · `valor-asc` · `cantidad-desc` · `cantidad-asc` · `precio-desc` Precio unitario: mayor a menor · `precio-asc` · `nombre-asc` Nombre: A-Z · `nombre-desc`. El select refleja siempre `${ordenCol}-${ordenDir}`.
Validación: si `desde > hasta` → toast error `"Desde" no puede ser posterior a "Hasta"` y no busca.
Carga: `Cargando…`; error: `Error al cargar la consulta.` (rojo).

### 9.3 Endpoint
`GET /reports/consultas?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` (scope de reportes; solo admin en el estático). SQL (una fila por línea de detalle):
```sql
SELECT d.detped_id,
       d.detped_cantidad          AS cantidad,
       d.detped_subtotal          AS valor,
       d.detped_precio_unit       AS precio_linea,
       pl.plat_nombre             AS producto,
       pl.plat_precio             AS precio_catalogo,
       COALESCE(c.cat_nombre, 'Sin categoría') AS categoria,
       COALESCE(array_agg(i.ing_nombre) FILTER (WHERE i.ing_nombre IS NOT NULL), '{}') AS exclusiones
FROM pedidos p
JOIN detalle_pedidos d   ON d.ped_id = p.ped_id
JOIN platos pl           ON pl.plat_id = d.plat_id
LEFT JOIN categorias c   ON c.cat_id = pl.cat_id
LEFT JOIN det_exclusiones e ON e.detped_id = d.detped_id
LEFT JOIN ingredientes i    ON i.ing_id = e.ing_id
WHERE p.ped_estado = 'cobrado'
  AND p.ped_fecha BETWEEN $1 AND $2
GROUP BY d.detped_id, pl.plat_nombre, pl.plat_precio, c.cat_nombre;
```
(El estático omite líneas cuyo plato no tiene nombre; con `JOIN platos` ya queda igual.)

### 9.4 Clasificación por línea (servidor o cliente — hacerlo en el **servidor** con `reglas-pedido.ts` y devolver ya clasificado)
```js
const esAlmuerzo = categoria === 'Almuerzos';
const esSegundo  = esAlmuerzo && formatoExclusiones(exclusiones).individual;
// Precio Unit. = precio de CATÁLOGO actual (platos.plat_precio), NO un promedio ni el cobrado.
// Para un segundo: ese precio menos el descuento fijo de la sopa ($0.50).
// Solo si el plato no trae precio válido se cae al detped_precio_unit de la línea.
const pc = parseFloat(precio_catalogo);
const precio = Number.isFinite(pc) ? calcularPrecioConExclusiones({ precio: pc, categoria }, exclusiones) : (parseFloat(precio_linea) || 0);
fila = { producto, categoria, tipo: esAlmuerzo ? (esSegundo ? 'Segundo' : 'Almuerzo') : null, precio, cantidad: cantidad || 0, valor: parseFloat(valor) || 0 };
```
Respuesta: `Array<{ producto, categoria, tipo: 'Almuerzo'|'Segundo'|null, precio:number, cantidad:number, valor:number }>`.
Nota: `valor` es lo realmente cobrado (`detped_subtotal`); `precio` es referencia de catálogo, así que `cantidad*precio` puede diferir de `valor` si el precio cambió después.

### 9.5 Agregación (`_agregarYRenderConsultas` L2460-2487)
```js
const keyProducto = (r) => (r.tipo ? `${r.producto}::${r.tipo}` : r.producto); // un plato de Almuerzos = 2 renglones
const acumular = (mapa, key, base, r) => { mapa[key] ??= { ...base, cantidad: 0, valor: 0 }; mapa[key].cantidad += r.cantidad; mapa[key].valor += r.valor; return mapa[key]; };
const mapa = {};
for (const r of crudo) {
  if (agrupar === 'categoria') {
    const cat = acumular(mapa, r.categoria, { nombre: r.categoria, tipo: null, precio: null, detalle: {} }, r);
    acumular(cat.detalle, keyProducto(r), { nombre: r.producto, tipo: r.tipo, precio: r.precio }, r);
  } else {
    acumular(mapa, keyProducto(r), { nombre: r.producto, tipo: r.tipo, precio: r.precio, detalle: null }, r);
  }
}
const sumaTipo = (lista, tipo) => lista.filter((d) => d.tipo === tipo).reduce((s, d) => s + d.cantidad, 0);
const filas = Object.values(mapa).map((f) => {
  if (!f.detalle) return f;
  const detalle = Object.values(f.detalle).sort((a, b) => b.valor - a.valor);
  return { ...f, detalle, almuerzos: sumaTipo(detalle, 'Almuerzo'), segundos: sumaTipo(detalle, 'Segundo') };
});
```
Las categorías **no tienen precio unitario** (`precio: null` → se muestra `—`).

### 9.6 Filtro, orden y totales (`_consultasFilasVisibles` L2454, `_renderTablaConsultas` L2489-2605)
- Filtro (case-insensitive, `trim().toLowerCase()`): `\`${f.nombre} ${f.tipo || ''}\`.includes(filtro)` → escribir "segundo" lista solo segundos. Mismas filas visibles para tabla **y** Excel.
- Comparador:
```js
const dir = ordenDir === 'asc' ? 1 : -1;
const cmp = (col) => (a, b) => col === 'nombre'
  ? (a.nombre.localeCompare(b.nombre) || (a.tipo || '').localeCompare(b.tipo || '')) * dir
  : ((a[col] ?? -1) - (b[col] ?? -1)) * dir;
// Por categoría + orden por precio: las CATEGORÍAS se ordenan por valor y su DESGLOSE por precio.
const colFila = agrupar === 'categoria' && ordenCol === 'precio' ? 'valor' : ordenCol;
const visibles = filasVisibles.slice().sort(cmp(colFila))
  .map((f) => (f.detalle ? { ...f, detalle: f.detalle.slice().sort(cmp(ordenCol)) } : f)); // sub-filas siguen la columna elegida
```
- Clic en encabezado: misma columna → invierte dirección; columna nueva → `asc` si es `nombre`, si no `desc`. Flecha: `▲` asc / `▼` desc en la activa, `↕` en las demás; th activo con clase `ord-activo`.
- Totales **sobre lo visible (filtrado)**: `totalCantidad`, `totalValor`; `totalAlmuerzos`/`totalSegundos` = por categoría Σ `f.almuerzos`/`f.segundos`; por producto Σ cantidad de filas con ese `tipo`. `numItems` = por categoría `filas.length`; por producto **cantidad de nombres distintos** (`new Set(filas.map(f => f.nombre)).size`, un plato partido en almuerzo/segundo cuenta 1).

### 9.7 KPIs (`#consultas-resumen`, tarjetas `resumen-kpi-card`)
1. `numItems` — `Categorías` o `Productos`
2. `totalCantidad` — `Unidades vendidas`
3. y 4. **solo si `totalAlmuerzos || totalSegundos`**: `Almuerzos completos`, `Segundos`
5. `$totalValor.toFixed(2)` — `Total vendido` (color `var(--cinnamon)`)

### 9.8 Tabla (`.adm-tabla`)
Encabezados ordenables: `Producto|Categoría` (`nombre`), `Cant.` (center), `Precio Unit.` (right), `Valor` (right).
- Fila producto: `nombre` + insignia de tipo `<span class="consultas-tipo consultas-tipo--almuerzo|segundo">Almuerzo|Segundo</span>`; Cant.; Precio Unit. `$x.xx` (color `--text-muted`); Valor `$x.xx` (negrita canela).
- Fila categoría con desglose (`tr.consultas-fila-cat[data-cat]`): la celda entera es un `<button class="consultas-expandir" aria-expanded>` con `▸`/`▾` (`consultas-expandir__flecha`), nombre (`__nombre`) y conteo (`__cont`): si la categoría tiene almuerzos/segundos → `N almuerzo(s) · M segundo(s)`, si no → `K producto(s)` (singular/plural exacto). Precio Unit. `—`.
- Expandida: sub-filas `tr.consultas-fila-detalle` con `↳ nombre` + insignia, cantidad, precio, valor (texto gris, sangría 2.1rem; móvil 1.3rem).
- Fila final `tr.consultas-total`: `TOTAL | totalCantidad | — | $totalValor` (fondo `--cream-dk`, borde superior 2px canela, peso 800).
- Vacío: `No hay ventas que coincidan en este rango.` (itálica gris centrada).
- Todas las `td` llevan `data-label` (Producto/Categoría, Cant., Precio Unit., Valor; Total en la fila total).

CSS a portar literal desde `styles.css` L3037-3157 (toolbar, `.consultas-field` 150px con label en mayúsculas `.72rem`, `.consultas-input` con foco canela `box-shadow 0 0 0 3px rgba(200,86,26,.14)`, `.consultas-agrupar` fondo `rgba(59,26,8,.07)`, `.consultas-search`, `.consultas-orden-movil{display:none}` y visible en móvil, insignias:
```css
.consultas-tipo{display:inline-block;margin-left:.4rem;padding:.1rem .5rem;border-radius:999px;font-size:.68rem;font-weight:700;letter-spacing:.02em;vertical-align:middle;white-space:nowrap}
.consultas-tipo--almuerzo{background:rgba(200,86,26,.12);color:var(--cinnamon)}
.consultas-tipo--segundo{background:rgba(59,26,8,.1);color:var(--brown-dark)}
```
**Móvil (≤767px)**: a diferencia del resto del panel (tablas apiladas como tarjetas), en Consultas la tabla **sigue siendo tabla** de 4 columnas fijas (`table-layout:fixed`; anchos 40% / 13% / 22% (font .7rem) / 25%), el `thead` se oculta y se ordena con el select móvil; en `.consultas-expandir` la flecha y el nombre quedan en el **mismo renglón** (`flex-wrap:wrap; .consultas-expandir__nombre{flex:1 1 0;min-width:0}`) y el conteo baja a renglón propio (`flex-basis:100%; padding-left:1.5em; font-size:.64rem`). Campos de fecha `calc(50% - .25rem)`, botones `flex:1 1 calc(50% - .25rem)`.

### 9.9 Excel de Consultas (`_exportarConsultasExcel` L2610-2710)
Usa `excelMarca.js` (§8.10). Si no hay filas → toast `No hay datos para exportar`.
- Filas = **las visibles con el filtro actual**, ordenadas por **valor desc** (independiente del orden en pantalla). Por categoría el Excel trae **siempre** el desglose debajo de cada categoría (en pantalla es desplegable); sub-filas del desglose en el orden del agregado (valor desc).
- Nombre de fila: `nombre — tipo` si tiene tipo; categorías en negrita; sub-filas `    ↳ nombre — tipo` (4 espacios). Alternancia WHITE/CREAM continua contando también sub-filas.
- Estructura de la hoja **"Consulta"** (4 columnas, anchos 44/12/14/14, fila 1 alto 26):
  1. `Sal y Canela — Consulta de Ventas` (title, merge A1:D1)
  2. `RUC 0601335128001 · RIMPE Negocio Popular (exento de IVA)` (subtitle, merge A2:D2)
  3. vacía
  4. `Desde | <desde>` · 5. `Hasta | <hasta>` · 6. `Agrupado por | Producto|Categoría`
  7-8. **solo si hay almuerzos/segundos**: `Almuerzos completos | N`, `Segundos | M` (INT_FMT)
  9. `Generado | <new Date().toLocaleString('es-EC')>`
  10. vacía
  11. header `Producto|Categoría | Cantidad | Precio Unit. | Valor`
  12+. datos: cantidad centrada INT_FMT; precio derecha MONEY_FMT o `—` si null; valor derecha MONEY_FMT
  última: `TOTAL` (label) · totalCantidad (valueBold centrado) · `—` · totalValor (valueBold MONEY_FMT)
  (celdas de relleno de las filas label/value con estilo `value`)
- Archivo: `sal-y-canela-consulta-<desde>_a_<hasta>.xlsx`. Botón: `Generando…` mientras tanto; error → toast `No se pudo generar el archivo Excel`.

---

## 10. Admin › Pedidos (P1) — vista-admin L180-503

`frontend/src/admin/PedidosAdmin.jsx`, pestañas `Activos | Historial` (`#ped-tabs`, `data-ptab`).
- **Activos**: tarjetas (shape §4.4) de hoy no cobrados/anulados, ordenados por `ped_created_at`; pie `⏳ Pendiente de cobro`. Badge del sidebar = cantidad de activos de hoy (siempre, independiente de la pestaña).
- **Historial**: un día (`ped_fecha = día seleccionado`, ‹ › con `_pedHistDiaOffset`, vuelve a hoy al re-entrar), estados `cobrado` y `anulado`, orden por `ped_cobrado_en ?? ped_anulado_en` desc. Cobrado: `✓ Cobrado`, `💳 <método o Mixto(...)>`, botones `🖨️ Nota de Venta` y `✉️ Enviar por correo` (email default `fact_email` o email del cliente). Anulado: opacidad .75, `✕ Anulado`, `Motivo: ...` en `#991b1b`. Vacío: `No hay pedidos cobrados ni anulados <label>` + `Usa las flechas para ver otros días`.
- Endpoint: `GET /pedidos/historial?fecha=` (shape §7.5).

---

## 11. Menú del Día (P1) — vista-admin L563-835

Tabla `menu_dia`: por cada campo existe `<campo>_id` (FK `platos`) **y** `<campo>_texto`. Campos `_MD_CAMPOS`:
| input | idCol | textoCol | icono | etiqueta | datalist |
|---|---|---|---|---|---|
| md-sopa | mendia_sopa_id | mendia_sopa_texto | 🍲 | Sopa | todos los productos activos |
| md-plato-fuerte | mendia_plato_fuerte_id | mendia_plato_fuerte_texto | 🍽️ | Plato fuerte | solo categoría `Almuerzos` |
| md-ensalada | mendia_ensalada_id | mendia_ensalada_texto | 🥗 | Ensalada | todos |
| md-jugo | mendia_jugo_id | mendia_jugo_texto | 🥤 | Jugo | todos |

- Guardar: si el valor coincide (case-insensitive) con un `plat_nombre` → `_id = plat_id, _texto = null`; si no → `_id = null, _texto = TitleCase(valor)`. Al menos un campo. Upsert `ON CONFLICT (mendia_fecha)`. Tras guardar, **vaciar el formulario**. La fecha NO recarga los campos (solo "Editar" carga).
- Nombre a mostrar: `_texto || nombre actual del plato referenciado || null`.
- Registro: el **mes** seleccionado (‹ › con `_mdMesOffset`, nunca futuro), agrupado por semana laboral (`📅 Semana del 06 oct al 10 oct`), columnas Día (weekday largo + badge HOY), Fecha, 4 campos (`Sin definir` en gris), Acciones: días pasados `🔒 Registrado` (no editables ni borrables); hoy/futuros ✏️ Editar (carga en el editor, scroll + destello `md-editor--flash`, muestra "Cancelar") y 🗑️ Eliminar (confirmación).
- Dashboard: tarjeta "Menú de hoy" con 4 mini-tarjetas, o vacío `Próximamente — Todavía no se ha registrado el menú de hoy.` + botón `Registrarlo` que navega a Menú del Día.
- Backend: `GET /menu-dia?desde&hasta`, `PUT /menu-dia` acepta `{ fecha, sopa:{id?,texto?}, platoFuerte, ensalada, jugo }` (resolver id por nombre en el servidor), `DELETE /menu-dia/:fecha` (rechazar si `fecha < hoy`). Hoy `guardarMenuDia` solo escribe `_texto`.

---

## 12. Gastos (P1) — verificar contra `Gastos.tsx`
Estático: navegación por día (‹ › compartido con el resumen del cajero), formulario y botón 🗑️ **solo en el día de hoy** (días anteriores `🔒 Registrado`); tope `999.99`; categoría con opción `+ Nueva categoría…` que muestra fila inline (insert `categorias_gasto`); método `efectivo` (default) / `transferencia` (etiqueta `🔄 Transferencia`) / `externo` (`💳 Externo`, "no salió del dinero del negocio"); al agregar/borrar se recalcula el cierre de caja. Tablas `gastos`, `categorias_gasto`.

---

## 13. Defectos concretos de la migración actual detectados al comparar

1. `pedidos.service.ts` `crear`: precio sin descuento de sopa (§2.2); no valida ni descuenta stock (§4.1.3/7); no escribe `PL:`; no reemplaza el pendiente previo de la mesa; no fija `ped_fecha/ped_hora` locales explícitamente (depende de la TZ del servidor: fijar `SET TIME ZONE 'America/Guayaquil'` en el pool o pasar valores).
2. `listarActivos`: devuelve `mes_id` (UI muestra id, no número); no trae exclusiones/opciones/precios/cliente/despachado.
3. `CajaService.resumenDia` y la vista `v_ventas_diarias`: `sum(f.fact_total)` sobre `facturas LEFT JOIN pagos` **duplica el total de las facturas con pago mixto** (una fila por pago). No modificar la vista (esquema fijo): en el servicio calcular el total con subconsulta sin el join (`SELECT sum(fact_total) FROM facturas WHERE ...`) y los netos por método aparte. Mismo cuidado en cualquier reporte que use `v_ventas_diarias.total`/`v_resultado_diario`.
4. `reportes.routes.ts`: rango por defecto con `toISOString()` (UTC) → desfase nocturno; usar fecha local Guayaquil.
5. `ventasPorHora` agrupa por `fact_fecha`; el estático agrupa por `ped_cobrado_en` (equivalentes en la práctica) pero **no** devuelve el desglose de productos por hora que pide el tooltip (§8.4).
6. `exportarExcel` server: 2 hojas sin formato de marca completo (§8.10).
7. `cart.store.ts`: clave de línea ignora opciones y para llevar; precio sin descuento.
8. `PaymentModal`: sin mixto, sin correo, `recibido` default = total (el estático lo deja vacío con foco y exige ≥ total).
9. `Kitchen.tsx`/`Cashier.tsx`: `Mesa ${mes_id}`.
10. `MenuDia`: ignora las columnas `_id`.

---

## 14. Colores y tokens de marca (para todas las pantallas nuevas)

```css
:root{
  --brown-dark:#3B1A08; --brown-mid:#6B3015; --cinnamon:#C8561A; --cinnamon-lt:#E07B3A;
  --cream:#FDF6EE; --cream-dk:#F4E8D6; --text:#2C1505; --text-muted:#7A5640; --border:#E0C9B0; --white:#FFFFFF;
  --shadow:0 4px 24px rgba(59,26,8,.12); --radius:14px; --radius-sm:8px;
  --cat-desayunos:#C4890A; --cat-entradas:#B8720A; --cat-almuerzos:#7A2215; --cat-postres:#9B4520;
  --cat-bocaditos:#A0751A; --cat-bcalientes:#6B3A1F; --cat-bfrias:#2E7A5B; --cat-fuertes:#C4890A;
}
```
Colores semánticos usados en reportes/caja: éxito `#16a34a`, error `#dc2626`, transferencia `#5b7fa6`, mixto `#a8441a`, canela oscuro (borde barras) `#a84515`, anulado fondo `#fef2f2`/texto `#b91c1c`/borde `#f0b8b8`. Tipografías: `Inter` (UI) y `Dancing Script` (títulos de marca). Sidebar admin fondo `var(--brown-dark)`; en DescubreEC los acentos teal (`#0D9488`, paleta `SERIES`) se reemplazan por `--cinnamon`/`--brown-dark`; paleta de series para recharts: `['#C8561A','#3B1A08','#E07B3A','#6B3015','#2E7A5B','#C4890A']`.

---

## 15. Checklist de aceptación (probar contra la BD de producción en solo lectura)

- [ ] Un "Almuerzo X" sin "Sopa del día" se cobra `plat_precio − 0.50`, muestra pastilla **Individual** en caja, cocina, admin, recibo y nota, y aparece como **Segundo** en Consultas.
- [ ] Consultas por producto: un mismo almuerzo sale en 2 renglones (Almuerzo / Segundo) pero cuenta 1 en "Productos".
- [ ] Consultas por categoría: "Almuerzos" muestra `N almuerzos · M segundos`, se expande, Precio Unit. `—` en la categoría y precio en el desglose; ordenar por "Precio Unit." ordena categorías por valor y el desglose por precio.
- [ ] Filtro "segundo" deja solo segundos; los KPIs y el TOTAL reflejan lo filtrado; el Excel trae las mismas filas, por valor desc, con desglose siempre.
- [ ] Reportes Hoy: tooltip de cada hora lista `Producto: N`; ‹ › navega días; Control de Caja cuadra (Diferencia `✓ 0`) y agrupa por método al tocar el encabezado.
- [ ] Mixto: total por método reparte el dinero sin duplicar; "Ventas del día" no duplica facturas mixtas.
- [ ] Pedido para llevar queda con `ped_nombre_invitado='PL:<nombre>'` y se lee bien tanto en datos viejos (sin `ped_para_llevar`) como nuevos.
- [ ] Cocina muestra prioritarios primero con banner pulsante y marca DESPACHADO.
- [ ] Dividir cuenta → cancelar no escribe nada; confirmar crea el pedido hijo y lo cobra.
- [ ] Cierre de caja: esperado = fondo + efectivo neto (incluida pierna efectivo de mixtos) − gastos en efectivo.


---

## 16. ADENDA del crítico de completitud: ajustes para que 05 encaje con 01–04

1. **Rutas de archivo.** Los archivos `frontend/src/pages/{Mesero,Cocina,Caja}.jsx` y `frontend/src/components/caja/*` que propone este documento pasan a:
   - `frontend/src/admin/{MeseroAdmin,CocinaAdmin,CajaAdmin}.jsx`
   - `frontend/src/admin/caja/*.jsx`
   - `frontend/src/admin/mesero/PopoverLinea.jsx`

   El motivo es que son módulos del panel (02 §20.2–§20.3). Con este cambio las rutas quedan en `/admin/mesero`, `/admin/cocina` y `/admin/caja`. `utils/reglasPedido.js`, `utils/notaVenta.js`, `utils/negocio.js` y `admin/excelMarca.js` se mantienen como están.
2. **Nombres de campos.** Los cuerpos y las respuestas de §3.1, §4.1 y §4.4 están en camelCase (`platId`, `grupoId`, `esParaLlevar`, `nombreUsuario`). **Mandan los nombres snake_case de 03 §17** (`plat_id`, `grupo_id`, `es_para_llevar`, `nombre_usuario`, `cliente_nombre`, `grupos_opciones`). El frontend los convierte a camelCase en un solo lugar: el `CartContext` para el carrito y los mappers locales de cada módulo, por ejemplo `aPedidoUi(row)`. El comportamiento descrito en este documento no cambia.
3. **Evento de llamado.** El evento es `waiter:called` y su payload es `{ meseroId }` (03 §17.1 D6). El frontend **no** envía nada por el socket; el llamado sale de `POST /tables/call-waiter`. En §5 la condición pasa a ser `payload.meseroId === user.id || payload.meseroId === null`.
4. **Persistencia del carrito.** Se mantiene lo que dice §2.2: `localStorage['salycanela_orden']`. 02 §5.3 queda anulado en este punto (ver 02 §20.5).
5. **Stock.** §4.1.3 y §4.1.7 quedan confirmados como regla del rebuild (03 §17.1 D4). Al reemplazar el pendiente previo de una mesa se **repone** su stock antes de borrarlo. Esto corrige un descuadre del estático, que no lo reponía y no cambia el modelo.
6. **Scopes de los endpoints nuevos.** Están en la tabla 03 §17.2. Resumen:
   - Mesero (`/mesas/ocupadas`, `PUT /items`, prioridad, despachado, mesa): `pedidos:crear` y `pedidos:leer`.
   - Caja (`/pedidos/cobrados`, `/pedidos/historial`, `/cash/close` GET): `caja:gestionar`.
   - Reportes y Consultas: `caja:gestionar` en la API, pero el NAV solo los muestra con `admin:full`.
   - `/employees/meseros`: `pedidos:leer`.
7. **Menú del Día (§11).** El contrato de `PUT /menu-dia` sigue siendo de texto (`{ fecha, sopa, platoFuerte, ensalada, jugo }`). El servidor resuelve el `_id` comparando con `plat_nombre` (03 §17.6). El frontend no envía `{id, texto}`. El datalist del input sí sale de `Catalogo.platos()`: todos los platos activos, y para «Plato fuerte» solo los de la categoría `Almuerzos`.
8. **Funciones que faltaban en este inventario.** Se encontraron en el estático y se agregaron a 03 §17 y 02 §20:

   | Función | Dónde quedó |
   |---|---|
   | Botón «Marcar asistencia» del header (`index.html` L4536-4660) | 02 §20.9 |
   | Botón «Cambiar a Mesero/Caja» (`switch-role`) | 02 §20.9 |
   | Perfil del cliente con «Mis pedidos» pendientes y cobrados (`irAlPerfil`, L4330) | `GET /pedidos/mios` + `pages/MisPedidos.jsx` |
   | Pantalla de TV del Menú del Día (`pantalla-menu.html`) | `/pantalla-menu` |
   | Página de privacidad (`privacidad.html`) | `/privacidad` |
   | RRHH: registrar descuento, pago de nómina que marca asistencias y descuentos, aplica adelantos, salda pendientes y crea un saldo por pago parcial (`vista-admin.js` L4132-4175) | 03 §17.9 |
   | Activar/desactivar clientes (`cambiar_estado_usuario`) | `PATCH /customers/:id/estado` |
   | Service worker para el push del llamado (`sw.js`) | 02 §20.8 |
   | Clave VAPID servida por la API, en lugar de estar escrita en el HTML | 03 §17.2 |
9. **Excel.** Se confirma §8.10: `xlsx-js-style` en el frontend. 02 §20.13 adopta esa misma librería para todo, así que solo hay una dependencia de Excel.
10. **Defecto de la gráfica «mes» (§8.4).** Se implementa una barra por día del rango `desde..hasta`. Es una corrección intencional y queda documentada en `CHANGELOG.md` bajo «Corregido».

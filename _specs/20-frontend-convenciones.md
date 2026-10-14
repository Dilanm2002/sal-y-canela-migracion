# 20 · Convenciones del frontend (`migracion/frontend`) para los agentes de páginas

El scaffold ya compila: `npm run build`, `npm run lint` (0 errores) y `npm test`. Cada agente **reemplaza solo sus archivos placeholder** (sección 9). Puede crear subcarpetas propias, por ejemplo `pages/caja/ModalPago.jsx` o `admin/productos/PlatoModal.jsx`. No toques archivos compartidos (`api/`, `context/`, `components/ui.jsx`, `styles/*.css` base, `App.jsx`, `main.jsx`, `admin/nav.js`, `AdminLayout.jsx`). Si hace falta CSS nuevo, agrégalo **al final** de `public.css` (páginas públicas y de personal) o de `admin.css` (módulos del panel), en un bloque con el comentario `/* ── <Módulo> ── */`, y usa solo tokens (`var(--…)`).

Reglas comunes:

- Textos en español.
- Íconos solo de `lucide-react`, con `aria-hidden="true"`. Nada de emojis como íconos.
- Responsive, móvil primero en caja, mesero y cocina, sin scroll horizontal a 320 px.
- Accesibilidad: cada input dentro de `Field`, botones solo-ícono con `aria-label` y `data-tip`, foco visible.

## 1. Imports exactos (rutas relativas desde `src/pages/*.jsx` o `src/admin/*.jsx`)

```js
import { Pedidos, Catalogo, newIdempotencyKey, ApiError } from '../api/client';
import { useCanal, usePollingRespaldo, useRealtime } from '../context/RealtimeContext';
import { useAuth, ROL_LABEL } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCart, itemsParaPedido, platoParaCarrito } from '../context/CartContext';
import { Field, Modal, Drawer, Spinner, Alert, EmptyState, ErrorState, StatusBadge, Segmented, Switch, Qty,
         RequiredLegend, CardSkeleton, useConfirm, useAsync, useDebounce, usePageTitle, useFocusTrap } from '../components/ui';
import { useAdmin } from './AdminLayout';                       // solo módulos admin: { counts, refreshCounts }
import { exportXlsx } from './excel';                            // Excel simple con encabezado de marca
import { S, PALETA, cell, merge, filaBg, MONEY_FMT, cargarXlsx } from './excelMarca'; // Excel con estilo (05 §8.10)
import { ChartCard, ColumnChart, RankChart, CategoryBars, ChartTooltip, SERIES, BARRA, INK } from './charts';
import { fmtMoney, dinero, fmtDate, fmtDateLong, fmtHora, fmtDateTime, fmtFechaHoraCorta, todayEc, fechaLocalISO, horaEc,
         addDays, rangoMes, num, round2, STATUS, METODO_PAGO, METODO_ID, METODO_COLOR, GASTO_METODO, textoMetodoPago,
         textoMesa, sinPL, nombrePedido, initials } from '../utils/format';
import { calcularPrecioConExclusiones, formatoExclusiones, esSopa, esSegundo, tipoLinea, lineKey, textoOpciones } from '../utils/reglas-pedido';
import { validarContacto, correo, telefono, nombrePersona, usuario, password, numero, fecha, hora, texto, mascaraNumero,
         soloDigitos, soloNombre, mascaraCorreo, limpiar, LIMITES, PRECIO_MAX, GASTO_MAX, CAJA_MAX, RE_TELEFONO } from '../utils/validation';
import { SCOPES, INICIO_POR_ROL, STAFF_PANTALLAS } from '../utils/scopes';
import { RUC_NEGOCIO, DIRECCION_NEGOCIO, TELEFONO_NEGOCIO, CORREO_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO, MESAS_FISICAS, STOCK_BAJO, HERO_IMG } from '../utils/negocio';
import { CategoryIcon, iconoDeCategoria } from '../utils/icons';
import { activarPushMesero, beep } from '../utils/push';
import { DetalleLinea } from '../components/CartDrawer';         // «Individual · opciones · sin: …» de una línea
import { AsistenciaButton, CambiarRolButtons } from '../components/StaffTools';
import { BrandMark, BrandText } from '../components/PublicLayout';
```

## 2. `components/ui.jsx` (API exacta de DescubreEC)

| Pieza | Uso |
|---|---|
| `usePageTitle(t)` | `document.title = "t · Sal y Canela"`. Solo en páginas públicas y de personal; en el panel lo pone `AdminLayout`. |
| `useAsync(fn, deps)` | `{ data, loading, error, reload, setData }` |
| `useDebounce(v, ms=350)` | Valor con retraso. |
| `useFocusTrap(ref, active, onClose)` | Atrapa el foco; Esc llama a `onClose`. |
| `useConfirm()` | `const ok = await confirm({ title, message /* JSX */, confirmText, cancelText, danger })` |
| `<Field label required hint error className id>{(p) => <input {...p} className="input" />}</Field>` | **Render-prop**: `p` trae `id`, `aria-invalid` y `aria-describedby`. Clases: `.input`, `.select`, `.textarea`. |
| `<Modal open onClose title description footer size="" \| "modal-lg" \| "modal-xl" closeOnBackdrop>` | El `footer` lleva los botones. Si el form está en el body, usa `<button form="id">`. |
| `<Drawer open onClose label id side="right"\|"left" className>` | |
| `<Spinner label?/>`, `<Alert tone="info\|success\|warning\|danger" title>`, `<EmptyState icon title action>`, `<ErrorState error onRetry/>` | |
| `<StatusBadge status="pendiente\|en_proceso\|cobrado\|anulado"/>` | Usa `STATUS` de `format.js`. |
| `<Segmented options={[{value,label}]} value onChange label/>` | `role=group` + `aria-pressed` (nunca `role="tab"`). |
| `<Switch checked onChange label ariaLabel disabled/>`, `<Qty value onChange min max label/>`, `<RequiredLegend/>`, `<CardSkeleton/>` | |

## 3. Contextos

- **`useAuth()`** devuelve `{ user, loading, isAuth, isStaff, isAdmin, hasScope(s), login(usuario, password), register(d), switchRole(rol), refresh(), logout(silent?) }`.
  - Forma de `user`: `{ id, usuario, nombre, apellido, email, telefono, roles[], rolActivo, scope[], _provisional? }`.
  - Roles: `administrador | cajero | mesero | cocinero | usuario`. La etiqueta visible es `ROL_LABEL[rol]`.
  - El token vive en `sessionStorage.salycanela_token`.
- **`useToast()`** devuelve `toast(mensaje, 'success'|'error'|'warning'|'info', { action: { label, onClick }, duration })`.
- **`useCart()`** devuelve `{ items, count, total, abierto, abrir, cerrar, agregar(plato, exclusiones=[], paraLlevar=false, opcionesElegidas=[]), cambiarCantidad(lineId, n), eliminar(lineId), cambiarParaLlevar(lineId, bool), vaciar }`.
  - `agregar` acepta el plato tal como llega de la API (snake_case) y aplica la regla de la sopa.
  - `exclusiones` es `[{ id: ing_id, nombre }]`. `opcionesElegidas` es `[{ grupoId, grupoNombre, opcionId, opcionNombre }]`.
  - Persistencia en `localStorage.salycanela_orden`.
  - El drawer «Mi Orden» (`components/CartDrawer.jsx`) ya envía `POST /pedidos`. Las páginas solo llaman a `agregar` y `abrir`.
- **Tiempo real:**
  - `useCanal('orders:changed', (payload) => recargar())` se suscribe mientras el componente está montado.
  - `useRealtime()` devuelve `{ estado, conectado }`.
  - `usePollingRespaldo(recargar, 15000)` hace polling **solo** cuando el socket no está conectado: Caja y Pedidos 15 s, Cocina 10 s.
  - Canales: `orders:changed`, `stock:changed`, `products:changed`, `expenses:changed`, `menu:changed`, `waiter:called` (`{ meseroId }`) y `session:revoked`. Este último ya lo maneja el provider.
  - Uso fuera de React: `import { realtime } from '../api/realtime'`, luego `realtime.on(canal, fn)`.
  - El socket solo se conecta para el personal.

## 4. `api/client.js` por recurso (paths de 03 §17.2)

`Auth`, `Catalogo` (categorias, crearCategoria, ingredientes, mesas, mesasOcupadas, estadoMesa, platos(todos), ingredientesDePlato), `Platos` (list, create, update, remove, ajustarStock), `MenuDia` (dia, rango, guardar, eliminar), `Pedidos` (crear, activos, mios, cobrados, historial, editarItems, prioridad, despachado, cambiarMesa, estado, cobrar, dividir, anular, enviarNota), `Caja` (resumen, cierre, cerrar), `Gastos` (list, create, remove, categorias, crearCategoria), `Empleados` (list, meseros, create, update, remove), `Clientes` (list, estado), `Asistencia` (hoy, marcar, list), `Rrhh` (adelantos, crearAdelanto, saldos, crearSaldo, descuentos, crearDescuento, preview, pagar, pagos), `Mensajes` (send, list, leer, noLeidos), `Recetas` (list, get, create, remove), `Reportes` (periodo, cuadre, consultas, dashboard, ventas, gastos, topPlatos, utilidadMensual, conciliacion, ventasPorHora, exportXlsx), `Push` (clave, suscribir, llamarMesero). La forma de cada body está en los JSDoc de `client.js`. También se exportan `api(path, opts)`, `descargar(path, nombre)`, `qs(obj)` y `API_URL` (`VITE_API_URL`, por defecto `http://localhost:3001/api/v1`).

**Errores:** toda llamada que falla lanza `ApiError`, con estos campos:

- `e.message`: `detail ?? message ?? error` del problem+json.
- `e.status`
- `e.fieldErrors`: `{ campo: msg }`.

Patrón: `catch (e) { toast(e.message, 'error') }`. En formularios usa `setErr({ ...e.fieldErrors, api: e.message })` + `<Alert tone="danger">`. Un 401 dispara `auth:expired`, y `AuthContext` cierra la sesión con un aviso.

**Idempotency-Key:**

- **Obligatoria** en `Pedidos.cobrar`, `Pedidos.dividir`, `Pedidos.anular`, `Caja.cerrar` y `Rrhh.pagar`.
- **Opcional** en `Pedidos.crear`.
- Genera la clave **una vez por intento del usuario** y reutilízala si el mismo intento se reenvía:

```js
const idem = useRef(null);
idem.current ??= newIdempotencyKey();
try { await Pedidos.cobrar(id, body, idem.current); idem.current = null; }
catch (e) { if (e.status && e.status < 500) idem.current = null; toast(e.message, 'error'); }
```

**Montos:** la API devuelve `numeric` como string. Usa `num()` y `round2()`. Muestra con `fmtMoney` (Intl es-EC) o con `dinero()` (`$12.50`, el formato literal del estático para recibos, notas y Excel). **Fechas de «hoy»:** `todayEc()` o `fechaLocalISO()`. Nunca `toISOString().slice(0,10)`.

## 5. Módulos admin (plantilla de 02 §8.2)

Clases del panel:

- **Cabecera:** `adm-module-head` (`h2` + `p` resumen, con la acción a la derecha en `.row`).
- **Filtros:** `.tabs > button.tab[aria-pressed]` o `Segmented`.
- **Barra de herramientas:** `adm-toolbar`, con búsqueda `.input-icon` + `data-shortcut-search`, `select.select` y `.date-nav`.
- **Carga:** `ErrorState`, luego `div.skeleton`, luego `EmptyState`, luego el contenido.
- **Tabla:** `div.table-wrap[tabIndex=0][role=region][aria-label="Tabla desplazable"] > table.table > caption.sr-only`, con `th scope="col"`, números en `.num` y acciones en `div.actions` (`icon-btn sm` + `aria-label` + `data-tip`).
- **Tarjetas de catálogo:** `section.adm-group > .adm-group-title(.adm-group-count) > .adm-card-grid > article.adm-card` (`adm-card-img`, `adm-card-badges`, `adm-card-body`, `adm-card-price`, `adm-card-overlay` con `adm-ov-btn edit|ghost|del`).
- **Dashboard:** `adm-welcome`, `adm-kpi-grid > .adm-kpi.tone-{brand|info|ok|warn|cta}` (`adm-kpi-icon`, `adm-kpi-val`, `adm-kpi-lbl`), `adm-section-title`, `adm-quick-grid > .adm-quick-card` y `adm-two`.
- **Layouts y bloques:** `adm-split` (340 px + resto), `charts-grid` (`.wide`), `inline-form`, `form-section`, `list-editor`, `tag-input`, `.msg/.msg-head/.msg-body` y `.kbd`.

Reglas de comportamiento:

- Las acciones destructivas o con dinero pasan por `useConfirm()`.
- Si cambian pedidos, mensajes o stock, llama a `refreshCounts()`.
- El guard de scope lo pone `App.jsx` (`RequireScope` con el ítem de `admin/nav.js`).
  - El Dashboard se muestra solo con `admin:full`. Los demás roles se redirigen.
  - Para ocultar botones dentro de un módulo usa `hasScope(SCOPES.X)`.

## 6. Clases públicas y de personal

- **Público:** `container`, `section`, `page-head`, `section-title` (Dancing Script con subrayado canela), `menu-section`.
  - Hero: `hero` + `hero-corners` (4 `span`), `h1` con `em`, `hero-sep` (`__line`, `__gem`) y `hero-desc`.
  - Filtros de la carta: `filter-bar-wrap > filter-bar-scroll-wrap > filter-bar > button.filter-btn[aria-pressed]` con `--cat-c`.
  - Tarjeta de plato: `grid-cards > article.a-card` (`a-card--agotado`, `a-card-img`, `a-card-badges`, `stock-badge--agotado|--bajo`, `a-card-body`, `a-card-title`, `a-card-desc`, `a-card-foot`, `price`), con botón `btn btn-sm btn-cta` «Ordenar».
  - Contacto: `contacto-section`, `contacto-grid`, `contacto-info`, `ci-*`, `contacto-card` y `cf-success`.
  - Otras: `prose` (privacidad), `pantalla-menu__*` (TV), `auth-*` y `not-found`.
- **Personal** (Caja, Mesero y Cocina usan el header público y no tienen footer):
  - Estructura: `container staff-page > .staff-head` (`h1` en Dancing Script + `p`), y a la derecha `span.live-dot.on` cuando `conectado` es verdadero.
  - Contenido: `.staff-grid` de tarjetas `.card`, con `.prioridad` para el borde pulsante.
  - Detalle de líneas: `.cocina`, `.tag-individual` y `.linea-detalle`.
  - Selector de mesa: `.mesa-grid` con botones `[aria-pressed]` y `.ocupada`.
- **Botones:** `btn`, `btn-primary` (`#A9481A`), `btn-cta` (canela `#C8561A`), `btn-ghost`, `btn-danger`, `btn-outline-danger`, `btn-sm`, `btn-lg`, `btn-block` e `icon-btn` (`sm`).
- **Otros:** badges `badge badge-{primary|success|warning|danger|info|cta|dark}`, `card card-pad`, `form-grid` (`.span-2`), `stack`, `row`, `row-between`, `muted`, `small`, `tiny`, `nowrap` y `sr-only`.
- **Tokens de marca:** `--brown-dark #3B1A08`, `--brown-mid`, `--cinnamon #C8561A`, `--cinnamon-lt`, `--cream #FDF6EE`, `--primary #A9481A`, `--font-brand` (Dancing Script) y `--font-head`/`--font-body` (Inter).
- **Avatares:** `avatar rol-<roles[0]>`.

## 7. Rutas (`App.jsx`)

- **Públicas:**
  - `/` (Home, eager), `/menu`, `/contacto`, `/privacidad`, `/login`, `/registro`
  - `/mi-cuenta` (`RequireAuth`)
  - `/pantalla-menu` (sin layout)
- **Personal:** `/caja`, `/mesero` y `/cocina`, con `RequireAuth staff` + `STAFF_PANTALLAS.<x>.puede`.
- **Panel:** `/admin`, `/admin/{productos,pedidos,stock,menu-dia,recetas,empleados,clientes,rrhh,reportes,consultas,gastos,mensajes}`.
- **Redirecciones:** `/ingresar` → `/login`, `/mis-pedidos` y `/perfil` → `/mi-cuenta`, `/admin/{caja,mesero,cocina}` → `/{caja,mesero,cocina}`.
- **Inicio por rol** (`INICIO_POR_ROL`): administrador → `/admin`, cajero → `/caja`, mesero → `/mesero`, cocinero → `/cocina` y usuario → `/`.

## 8. Push y «Llamar mesero»

- **Mesero:**
  - Al montar, `activarPushMesero(user)`.
  - `useCanal('waiter:called', ({ meseroId }) => { if (meseroId == null || meseroId === user.id) { beep(); toast('Caja te está llamando: acércate al despacho', 'warning'); } })`.
- **Caja y Cocina:**
  - Un botón abre un `Modal` con `Empleados.meseros()`.
  - Al elegir un mesero llama a `Push.llamarMesero(usu_id)` y muestra el toast «Llamando al mesero…».
  - El botón queda bloqueado 8 s.

## 9. Archivos placeholder y agente que los reemplaza

| Agente | Archivos | Spec |
|---|---|---|
| **publico** | `src/pages/Home.jsx`, `src/pages/Menu.jsx`, `src/pages/Contacto.jsx`, `src/pages/Privacidad.jsx`, `src/pages/MiCuenta.jsx`, `src/pages/PantallaMenu.jsx`. Componentes nuevos sugeridos: `components/PlatoCard.jsx` y `components/ModalPlato.jsx` (05 §3.3) | 04 §6.1–6.3, 02 §20.12, 05 §3.3 |
| **caja** | `src/pages/Caja.jsx` (más `pages/caja/*`: ModalPago, ModalDividirCuenta, ModalAnular, CobradosHoy, CierreCaja, nota de venta) | 05 §7 |
| **mesero-cocina** | `src/pages/Mesero.jsx`, `src/pages/Cocina.jsx` | 05 §5, §6, 04 §6.6 |
| **admin-negocio** | `src/admin/Dashboard.jsx`, `ProductosAdmin.jsx`, `PedidosAdmin.jsx`, `StockAdmin.jsx`, `MenuDiaAdmin.jsx`, `RecetasAdmin.jsx` | 04 §7.3–7.8, 05 §3.2, §10, §11 |
| **admin-personas** | `src/admin/EmpleadosAdmin.jsx`, `ClientesAdmin.jsx`, `RrhhAdmin.jsx`, `MensajesAdmin.jsx` | 04 §7.9–7.11, §7.14, 03 §17.9 |
| **admin-analisis** | `src/admin/ReportesAdmin.jsx`, `ConsultasAdmin.jsx`, `GastosAdmin.jsx` | 05 §8, §9, §12, 04 §7.12–7.13 |

Ya implementados por el scaffold (no son placeholder):

- `pages/MiscPages.jsx` (Login, Register, NotFound)
- `components/AuthForms.jsx`, `PublicLayout.jsx`, `CartDrawer.jsx`, `Guards.jsx` y `StaffTools.jsx`
- `admin/AdminLayout.jsx` y `admin/nav.js`

Cada placeholder exporta `default` con el mismo nombre de componente. **Mantén el nombre del archivo y el `export default`**, porque `App.jsx` y `main.jsx` los importan así.

# 04 — Inventario funcional y visual del frontend actual de Sal y Canela (`migracion/web`)

> Fuente: lectura completa de `migracion/web/src/**`, `migracion/web/index.html`, `migracion/web/public/**`, `package.json`, `.env.example`, `vite.config.ts`, `tsconfig.app.json`.
> Objetivo: que quien reconstruya el frontend con la arquitectura de DescubreEC (React 18 JSX + Vite) conserve **todo** el comportamiento y **toda** la identidad visual de Sal y Canela. La sección 9 (identidad visual) reemplaza la paleta de DescubreEC.
> Los anexos A, B y C son copias **literales** de `tokens.css`, `menu.css` y `admin.css`, y el anexo D es el SVG real del favicon.

---

## 0. Resumen de stack actual (lo que se reemplaza)

| Aspecto | Valor actual |
|---|---|
| Framework | React 19.2 + TypeScript ~6.0 + Vite 8 (`@vitejs/plugin-react` 6) |
| Router | `react-router-dom` ^7.18 (`BrowserRouter`, `Routes`, `Route`, `Outlet`, `NavLink`) |
| Estado | `zustand` ^5 (2 stores: `useAuth`, `useCart`) |
| Íconos | `lucide-react` ^1.54 (solo en el panel admin) + SVG inline en el header/menú + emojis en vistas operativas |
| Estilos | 3 hojas globales importadas en `main.tsx` en este orden: `styles/tokens.css`, `styles/menu.css`, `styles/admin.css`. Las páginas operativas y del admin usan **inline styles** con variables CSS (`var(--cinnamon)`, etc.); admin centraliza los estilos inline en `pages/Admin/ui.ts`. |
| Lint | `oxlint` (`.oxlintrc.json`: plugins react/typescript/oxc; `react/rules-of-hooks: error`, `react/only-export-components: warn {allowConstantExport:true}`) |
| Config API | `VITE_API_URL` (por defecto `http://localhost:3001/api/v1`; producción `https://api.salycanela.lat/api/v1` según `.env.example`) |
| `vite.config.ts` | solo `plugins: [react()]` (sin proxy, sin alias) |

Árbol de `web/src`:

```
src/
  main.tsx                 # importa tokens.css, menu.css, admin.css y monta <App/> en #root (StrictMode)
  App.tsx                  # BrowserRouter + <Header/> + rutas; restaura sesión al montar
  api/client.ts            # fetch wrapper + token en memoria + ApiError
  components/Header.tsx    # header público (logo, buscador, links por scope, carrito, user-chip)
  stores/auth.store.ts     # zustand: sesión
  stores/cart.store.ts     # zustand: carrito
  styles/tokens.css | menu.css | admin.css
  pages/
    Auth/Login.tsx
    Menu/Menu.tsx, Menu/CartPanel.tsx, Menu/Contacto.tsx
    Cashier/Cashier.tsx, Cashier/PaymentModal.tsx
    Kitchen/Kitchen.tsx
    Admin/AdminLayout.tsx, Admin/ui.ts, Dashboard, Productos, Pedidos, Stock, MenuDia,
          Recetas, Empleados, Clientes, Rrhh, Reportes, Gastos, Mensajes (.tsx)
```

---

## 1. `index.html` y `public/`

`web/index.html` (literal relevante):

```html
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="Ordena en línea en Sal y Canela. Sabores auténticos con alma artesanal." />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
  <title>Sal y Canela</title>
</head>
<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>
```

**Metas del sistema estático (Sal-y-Canela/index.html) que conviene llevar al nuevo `index.html`** (solo lectura, no tocar el estático):

```html
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sal y Canela">
<meta property="og:title" content="Sal y Canela — Restaurante Artesanal">
<meta property="og:description" content="Ordena en línea en Sal y Canela. Sabores auténticos con alma artesanal.">
<meta property="og:url" content="https://salycanela.lat/">
<meta property="og:image" content="https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1200&h=630&fit=crop&q=80&fm=jpg">
<meta property="og:locale" content="es_EC">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Sal y Canela — Restaurante Artesanal">
<meta name="twitter:description" content="Ordena en línea en Sal y Canela. Sabores auténticos con alma artesanal.">
<meta name="twitter:image" content="https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1200&h=630&fit=crop&q=80&fm=jpg">
```

`public/`:
- `public/favicon.svg` — **DEFECTO**: hoy es el logo por defecto de Vite (rayo morado `#863bff`/`#7e14ff`, viewBox `0 0 48 46`), **no** el de Sal y Canela. El favicon real está en `Sal-y-Canela/assets/favicon.svg` (taza con vapor y canela, viewBox `0 0 64 64`, colores de marca). En el nuevo frontend `public/favicon.svg` debe ser el SVG del **Anexo D** (copiarlo, no mover el original). Se usa también como logo del header (`<img src="/favicon.svg" width=36 height=36>`).
- `public/icons.svg` — sprite de la plantilla de Vite (bluesky, discord, github, x, documentation, social). **No se usa**; no portar.

---

## 2. Rutas / páginas (`App.tsx`)

`App` al montar ejecuta `useAuth().restaurarSesion()`. Mientras `loading === true` muestra pantalla de carga:
- `div` 100vh centrado, `background: var(--brown-dark)`, `color: var(--cream)`, texto `Sal y Canela…` en `'Dancing Script', cursive` 2rem.

Luego `BrowserRouter` → `<Header/>` (siempre, también sobre /admin) → `Routes`:

| Ruta | Componente | Protección actual (en el componente, no en el router) |
|---|---|---|
| `/` | `Menu` (incluye `CartPanel` y `Contacto`) | pública |
| `/login` | `Login` | pública |
| `/caja` | `Cashier` | si `!user` → texto "Inicia sesión como cajero para ver esta vista." (no valida scope) |
| `/cocina` | `Kitchen` | si `!user` → "Inicia sesión para ver esta vista." (no valida scope) |
| `/admin` | `AdminLayout` (con `Outlet`) | si `!user?.scope.includes('admin:full')` → "No tienes acceso al panel de administración." |
| `/admin` (index) | `Dashboard` | |
| `/admin/productos` | `Productos` | |
| `/admin/pedidos` | `Pedidos` | |
| `/admin/stock` | `Stock` | |
| `/admin/menu-dia` | `MenuDia` | |
| `/admin/recetas` | `Recetas` | |
| `/admin/empleados` | `Empleados` | |
| `/admin/clientes` | `Clientes` | |
| `/admin/rrhh` | `Rrhh` | |
| `/admin/reportes` | `Reportes` | |
| `/admin/gastos` | `Gastos` | |
| `/admin/mensajes` | `Mensajes` | |

No hay ruta 404 ni ruta `/registro` (aunque el store tiene `register`).

Nota de port: `.adm-layout` es `position: fixed; inset: 0; z-index: 10`, pero el `Header` público (sticky, `z-index: 100`) sigue montado encima. En la arquitectura DescubreEC el admin debe ir en su propio layout **sin** el header público.

---

## 3. Cliente HTTP (`api/client.ts`) — contrato literal

```ts
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api/v1';
let token: string | null = null;
export function setToken(t: string | null) { token = t; }
export function getToken() { return token; }
export class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers = { 'Content-Type': 'application/json', ...opts.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  if (res.status === 204) return undefined as T;
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof body === 'object' && body?.message ? body.message
              : typeof body === 'object' && body?.error ? body.error : String(body);
    throw new ApiError(res.status, msg);
  }
  return body as T;
}
export const api = {
  get:    (path) => request(path),
  post:   (path, data?) => request(path, { method: 'POST',  body: data ? JSON.stringify(data) : undefined }),
  patch:  (path, data?) => request(path, { method: 'PATCH', body: ... }),
  put:    (path, data?) => request(path, { method: 'PUT',   body: ... }),
  delete: (path) => request(path, { method: 'DELETE' }),
};
```

- Mensaje de error mostrado en UI = `body.message` → `body.error` → texto plano. Patrón uniforme en todas las páginas: `catch (e) { setX(e instanceof ApiError ? e.message : 'No se pudo …') }`.
- No hay interceptor de 401 conectado (existe `manejarSesionExpirada()` en el store pero nadie lo llama). En el port: con axios/interceptor estilo DescubreEC, en 401 llamar a `logout()`.

---

## 4. Stores zustand — API literal

### 4.1 `stores/auth.store.ts` → `useAuth`

```ts
const TOKEN_KEY = 'salycanela_token';           // en sessionStorage (NO localStorage)
const tokenStore = {
  get: () => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch {} },
};

export interface Usuario {
  id: string; usuario: string; nombre: string; apellido: string;
  email: string | null; telefono: string | null; activo: boolean;
  roles: string[];        // ej. ['cajero','mesero']
  rolActivo: string;      // 'mesero' | 'cajero' | 'administrador' | 'cocinero' | 'usuario'
  scope: string[];        // ej. ['caja:gestionar','pedidos:gestionar','admin:full']
}

interface AuthState {
  user: Usuario | null;
  loading: boolean;        // inicial: true
  error: string | null;
  login(usuario: string, password: string): Promise<void>;
  register(dto: { usuario: string; nombre: string; apellido?: string; email?: string; telefono?: string; password: string }): Promise<void>;
  logout(): Promise<void>;
  switchRole(rol: string): Promise<void>;
  restaurarSesion(): Promise<void>;
  limpiarError(): void;
}
```

Comportamiento:
- `aplicarSesion(set, {token, usuario})`: guarda token en sessionStorage + `setToken(token)` + `set({ user: usuario, loading:false, error:null })`.
- `login`: `set({loading:true,error:null})` → `POST /auth/login {usuario,password}` → `{token, usuario}` → `aplicarSesion`. Error: `set({loading:false, error: msg || 'No se pudo iniciar sesión.'})` y **re-lanza**.
- `register`: `POST /auth/register dto` → igual; error por defecto `'No se pudo registrar.'`. (No hay UI que lo use.)
- `logout`: `POST /auth/logout` (errores ignorados) → borra token (storage + memoria) → `set({user:null})`.
- `switchRole(rol)`: `POST /auth/switch-role {rol}` → `{token, usuario}` → `aplicarSesion`. (No hay UI que lo use.)
- `restaurarSesion`: si no hay token → `loading:false`. Si hay: `setToken(t)`, `GET /auth/me` → `Usuario` → `set({user, loading:false})`; si falla, limpia token y `user:null`.
- `limpiarError()`: `set({error:null})`.
- Export extra: `manejarSesionExpirada() { useAuth.getState().logout(); }`.

Importante: el `loading` global del store se usa en `App` para la pantalla de carga; `login` lo pone en `true`, por lo que durante el login **toda la app** muestra la pantalla "Sal y Canela…" (efecto colateral; en el port separar `initializing` de `loading`).

### 4.2 `stores/cart.store.ts` → `useCart`

```ts
export interface ItemCarrito {
  platId: string; nombre: string; precio: number; cantidad: number;
  exclusiones: string[];   // ing_id[] de ingredientes excluidos
  imagen?: string;
}
interface CartState {
  items: ItemCarrito[];   // inicial []
  abierto: boolean;       // inicial false (drawer del carrito)
  agregar(item: Omit<ItemCarrito,'cantidad'>, cantidad = 1): void;
  quitar(platId: string, exclusiones: string[]): void;
  cambiarCantidad(platId: string, exclusiones: string[], cantidad: number): void; // <=0 ⇒ quitar
  vaciar(): void; abrir(): void; cerrar(): void;
}
const claveLinea = (platId, exclusiones) => `${platId}::${[...exclusiones].sort().join(',')}`;
export const totalCarrito = (items) => Math.round(items.reduce((s,i) => s + i.precio*i.cantidad, 0) * 100) / 100;
```

Regla "carrito por exclusiones": cada línea es única por `plat_id` + conjunto ordenado de exclusiones; el mismo plato "sin arroz" y "con todo" son líneas distintas; agregar uno idéntico suma cantidad. El carrito **no se persiste** (solo memoria).
Estado actual: `Menu` siempre agrega con `exclusiones: []` (todavía no hay UI para elegir exclusiones aunque existen `plat_permite_excluir` y `GET /platos/:id/ingredientes` con `pi_descuento`). En el port se puede añadir un modal de exclusiones usando esos datos sin cambiar el modelo.

---

## 5. Header público (`components/Header.tsx`)

Estructura (clases de `menu.css`):
```
header.site-header > div.wrap
  Link.logo to="/" aria-label="Sal y Canela – Inicio"
    div.logo-icon > img src="/favicon.svg" width=36 height=36
    div > span.logo-text "Sal <span>y</span> Canela" + span.logo-sub "Restaurante"
  div.header-search-wrap > span.header-search-icon (svg lupa) + input.menu-search type=search placeholder="Buscar platillo o bebida…" aria-label="Buscar en el menú"
  div (marginLeft: user ? 0 : 'auto', flex, gap .75rem, wrap)
    [scope 'caja:gestionar']   Link.caja-btn to="/caja"   (svg maletín) "Caja"
    [scope 'pedidos:gestionar'] Link.caja-btn to="/cocina" (svg reloj)   "Cocina"
    [scope 'admin:full']        Link.caja-btn to="/admin"  (svg engranaje) "Admin"
    button.cart-btn onClick=abrir  (svg bolsa) "Mi Orden" + span.cart-count (suma de cantidades, aria-live=polite)
    user ? div.user-chip
             span.user-chip__avatar.{rolActivo}  (inicial del nombre en mayúscula; clases mesero|cajero|administrador|cocinero|usuario)
             div.user-chip__info > span.user-chip__name {user.nombre}
             button.btn-logout title="Salir" (svg logout) → logout()
         : Link.btn-logout to="/login" "Iniciar Sesión"
```
- **Regla de scopes → links**: `caja:gestionar` muestra "Caja", `pedidos:gestionar` muestra "Cocina", `admin:full` muestra "Admin".
- Colores de avatar por rol: mesero `#2E7A5B`, cajero `#C4890A`, administrador `#7A2215`, cocinero `#2563A8`, usuario `var(--cinnamon)`.
- **DEFECTO**: el `input.menu-search` del header no está conectado a nada (Menu tiene su propio estado `busqueda` sin input visible). En el port: conectar el buscador del header al filtro del menú (estado compartido o query param `?q=`).
- `.header-search-wrap` y `.main-nav` se ocultan en ≤768px.

---

## 6. Páginas públicas y operativas

### 6.1 `/` — `Menu` (`pages/Menu/Menu.tsx`)

Tipos:
```ts
interface Plato { plat_id; cat_id: string|null; cat_nombre: string|null; plat_nombre; plat_descripcion: string|null;
  plat_precio: string /*numeric como string*/; plat_imagen: string|null; plat_tag: string|null; plat_destacado: boolean; stock: number; disponible: boolean; }
interface Categoria { cat_id; cat_nombre; cat_color: string|null; }
```
API al montar: `Promise.all([GET /platos, GET /categorias])`.

Estado: `platos`, `categorias`, `filtro` (inicial `'Destacados'`), `busqueda` (''), `cargando`.
Constantes: `TODOS='Todos'`, `DESTACADOS='Destacados'`.
- `colorPorCategoria`: `{[cat_nombre]: cat_color}` (solo si tiene color).
- `pestañas = [DESTACADOS, TODOS, ...categorias.map(c => c.cat_nombre)]`.
- `filtrados`: si hay búsqueda → `plat_nombre` incluye texto (case-insensitive) ignorando filtro; si no: Destacados → `plat_destacado`; Todos → todos; otra → `cat_nombre === filtro`.
- `titulo`: búsqueda → "Resultados de búsqueda"; Destacados → "Platos Destacados"; Todos → "Nuestro Menú"; categoría → su nombre.

Render:
1. **Hero** `section.hero` (aria-labelledby hero-title): `div.hero-corners` con 4 `span`; `div.wrap` > `h1#hero-title` = `Sabor que<em>enamora el alma</em>`; `div.hero-sep` (`span.hero-sep__line`, `span.hero-sep__gem`, `span.hero-sep__line`); `p.hero-desc` = "Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad."
2. **Barra de filtros** `div.filter-bar-wrap[role=group][aria-label="Filtrar menú"] > div.filter-bar-scroll-wrap > div.filter-bar` con un `button.filter-btn` por pestaña: `data-cat={cat}`, `style={{'--cat-c': color}}` si la categoría tiene color, clase `active` si `!busqueda && filtro===cat`, `aria-pressed`. Texto: Destacados se muestra como `⭐ Destacados`. Click: limpia búsqueda y fija filtro.
3. **Sección menú** `section.menu-section > div.wrap`: `h2.section-title#menu-titulo {titulo}`; "Cargando…" / "No hay platillos que coincidan." / `div.products-grid` de tarjetas.
   Tarjeta `article.product-card` (+ `product-card--agotado`), `animationDelay: idx*0.05s`:
   - `agotado = !p.disponible || p.stock <= 0`.
   - `div.product-card__img-wrap`: `img` (alt "Foto de {nombre}", lazy) o emoji `🍽️` (2.75rem, opacity .55); `span.product-card__badge` con `cat_nombre` y `--cat-c`; badge stock: agotado → `span.stock-badge.stock-badge--agotado` "Agotado"; `1..5` → `span.stock-badge.stock-badge--bajo` "Quedan {stock}".
   - `div.product-card__body`: `h3.product-card__name`, `p.product-card__desc`, `p.product-card__price` = `$X.XX <small>USD</small>`.
   - `div.product-card__footer`: `span.product-card__tag {plat_tag}` + `button.btn-add` (svg "+", texto "Ordenar" o "Agotado", disabled si agotado) → `agregar({platId, nombre, precio:Number(plat_precio), exclusiones:[], imagen})`.
4. `<Contacto/>` **solo** si `filtro === 'Destacados'` y sin búsqueda.
5. `<CartPanel/>` siempre montado (se muestra si `abierto`).

### 6.2 `CartPanel` (drawer "Mi Orden")

- Si `!abierto` → null. Overlay fijo `z-index:200`, backdrop `rgba(0,0,0,.4)` (click cierra), `aside` a la derecha `width: min(420px,100%)`, fondo `var(--cream)`, sombra `-8px 0 24px rgba(0,0,0,.15)`.
- Header: `h2` "Mi Orden" (Dancing Script 1.4rem, brown-dark) + botón ✕ (aria-label "Cerrar carrito").
- Lista: vacío → "Tu carrito está vacío."; cada línea: nombre, subtotal `$precio*cantidad` en cinnamon, botones circulares 26px `−`/`+` que llaman `cambiarCantidad` (−1 en 1 elimina).
- Footer: Total; **regla de invitado**: si `!user` muestra input "Tu nombre (para identificar el pedido)" (aria-label "Tu nombre"); `faltaNombre = !user && !nombreInvitado.trim()`.
- Botón "Confirmar pedido" (pill cinnamon, ancho total) deshabilitado si sin ítems, enviando o falta nombre; texto "Enviando…" al enviar.
- **API**: `POST /pedidos` body:
  ```json
  { "items": [{ "plat_id": "...", "cantidad": 2, "exclusiones": ["ing..."] }], "nombreInvitado": "Ana" }
  ```
  (`nombreInvitado` solo si no hay sesión). Éxito → `vaciar()` + mensaje "¡Pedido enviado! Te avisaremos cuando esté listo.". Validación previa: "Escribe tu nombre para continuar.". Error: mensaje API o "No se pudo enviar el pedido.".
- No se piden mesa, para llevar ni exclusiones en esta UI.

### 6.3 `Contacto` (sección `#contacto`)

Validación (literal, igual que js/vista.js del sistema estático):
```ts
const REGEX = {
  nombre: /^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/,
  email: /^[^\s@]+@(gmail|yahoo|outlook|hotmail)\.(com|es|ec|co|net|org)$/i,
  tel: /^(09\d{8}|0[2-7]\d{7})$/,
  mensaje: /^[\s\S]{10,500}$/,
};
const esTextoRepetitivo = (v: string) => /(.{1,4})\1{2,}/i.test(v);
```
Mensajes de error:
- nombre: "Ingresa un nombre válido (solo letras, mín. 2 caracteres)." / repetitivo: "Ese nombre no parece válido, ingresa tu nombre real."
- email: "Solo se aceptan correos de Gmail, Yahoo, Outlook o Hotmail."
- teléfono (opcional): "Teléfono inválido. Usa formato ecuatoriano (ej: 0991234567)."
- mensaje: "El mensaje debe tener entre 10 y 500 caracteres." / repetitivo: "Escribe un mensaje real, no texto repetido."

API: `POST /messages {nombre, email, telefono?: string, mensaje}`. Éxito: limpia campos y muestra `div.cf-success` "¡Mensaje enviado! Te responderemos a la brevedad.". Error general en rojo.

Textos fijos (bloque `div.contacto-info`, aria-hidden):
- Título sección `h2.section-title` "Contáctanos"; `p.contacto-desc` "¿Tienes sugerencias, reservas o algún comentario? Escríbenos y te responderemos a la brevedad."
- `div.ci-logo` "Sal <span>y</span> Canela"; `div.ci-tagline` "Restaurante · Quito, Ecuador".
- Ítems (`div.ci-item` con `div.ci-item__icon` emoji + `span.ci-item__label` + `span.ci-item__val`):
  - 📍 **Dirección**: "Villalengua y Jorge Drom, Quito"
  - 📞 **Teléfono**: "0984 870 280"
  - ✉️ **Correo**: "info@salycanela.ec"
  - 🕐 **Horario**: "Lun – Sáb · 7 am – 6 pm"
- `div.ci-sep`; `p.ci-quote` "\"Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad.\""

Formulario (`div.contacto-card > form.contacto-form noValidate aria-label="Formulario de contacto"`):
- `div.cf-row` con Nombre* (`#cf-nombre`, placeholder "Ej: María López", autocomplete given-name) y Correo electrónico* (`#cf-email`, "Ej: maria@gmail.com").
- Teléfono `<small>(opcional)</small>` (`#cf-tel`, maxLength 15, "Ej: 0991234567").
- Mensaje* (`#cf-msg` textarea rows 5, maxLength 500, "Escribe tu mensaje aquí… (mín. 10 caracteres)").
- Cada campo: clase `cf-invalid` si error; `span.cf-err#cf-*-err role=alert`. Asterisco `span.cf-req`.
- `button.cf-submit` (svg avión de papel) "Enviar mensaje" / "Enviando…".

### 6.4 `/login` — `Login`

- Contenedor `minHeight: calc(100vh - 64px)` centrado, padding 2rem.
- Tarjeta form: `background var(--white)`, `border-radius var(--radius)`, `box-shadow var(--shadow)`, padding 2.5rem, `maxWidth 380`, columna gap 1rem.
- `h1` "Sal <span cinnamon>y</span> Canela" (Dancing Script 1.8rem, brown-dark, centrado); subtítulo "Inicia sesión para continuar" (text-muted, .9rem).
- Campos: "Usuario o correo" (texto, required), "Contraseña" (password, required). Inputs: padding .6rem .8rem, `radius-sm`, borde `1.5px solid var(--border)`.
- Error del store en `#dc2626` `.85rem` (role alert).
- Botón pill cinnamon, peso 700: "Iniciar Sesión" / "Entrando…". Éxito → `navigate('/')`.
- API: vía `useAuth.login` → `POST /auth/login {usuario, password}` (el campo `usuario` acepta usuario o correo).

### 6.5 `/caja` — `Cashier` + `PaymentModal`

Tipos: `Pedido { ped_id; mes_id|null; ped_nombre_invitado|null; ped_estado; ped_subtotal; ped_total; ped_para_llevar; items: {detped_id; plat_nombre; cantidad; para_llevar}[] }`.
- Carga: `Promise.all([GET /pedidos/activos, GET /cash/summary])`; `cash/summary` → `{ ventas: { total, … }, gastos: … }`.
- **Auto-refresh cada 15 000 ms**.
- Título `h1` "💼 Pedidos en Caja" (Dancing Script 1.8rem).
- KPIs (tarjetas blancas): `{n}` "PEDIDOS PENDIENTES"; `$porCobrar` (suma `ped_total`, cinnamon) "POR COBRAR"; `$ventas.total` (brown-mid) "VENDIDO HOY"; botón "↻ Actualizar" (cream-dk, pill).
- Tarjeta por pedido (grid `minmax(320px,1fr)`): cabecera "🥡 Para llevar" o "🪑 Mesa {mes_id ?? '—'}"; si `ped_nombre_invitado`: "Pedido de: {nombre sin prefijo `PL:`}" (`.replace(/^PL:/, '')`); líneas `{cantidad}× {plat_nombre}`; Total en cinnamon.
- Acciones: "Cobrado ✓" (brown-dark, pill, flex 1) abre `PaymentModal`; "Anular" (borde/texto `#dc2626`) → `window.prompt('¿Motivo de la anulación? (opcional)')` → `POST /pedidos/:ped_id/anular {motivo}` → "Pedido anulado.".
- Mensajes de estado en cinnamon bold. Vacío: "No hay pedidos pendientes.".

**PaymentModal (cobro con cambio)**:
- Overlay `z-index:300`, backdrop `rgba(0,0,0,.45)`, caja `min(380px,92vw)`.
- Título "Cobrar pedido"; total grande cinnamon 1.5rem.
- `select` Método de pago: `met001` = "Efectivo" (default), `met004` = "Transferencia".
- Si efectivo: input "Recibido" (number step .01, inicial = total) y texto "Cambio: $X" con `cambio = Math.max(0, Number(recibido||0) - total)`.
- Confirmar → `POST /pedidos/:ped_id/cobrar`:
  ```json
  { "metodoId": "met001", "monto": <recibido si efectivo, si no total>, "cambio": <cambio si efectivo, si no 0> }
  ```
  Éxito → cierra y "Pedido cobrado ✓" + recarga. Botones "Cancelar" (cream-dk) / "Confirmar" ("Cobrando…").

### 6.6 `/cocina` — `Kitchen` (solo lectura)

- **Sin acciones**: el cocinero solo ve qué preparar.
- `GET /pedidos/activos`, **auto-refresh cada 10 000 ms**.
- Tipos extra: `ped_hora`, `ped_prioridad: boolean`, `ped_creado_rol: string|null`.
- Título "🔥 Cocina" + pill "{n} pendiente(s)".
- Tarjeta (grid `minmax(300px,1fr)`): si prioridad → borde `2px solid var(--cinnamon)` y banda superior cinnamon "🔥 PRIORIDAD"; cabecera "🥡 Para llevar"/"🪑 Mesa X" + "🕐 HH:MM" (`ped_hora.slice(0,5)`); "Tomado por: {ROL_LABEL}" con `ROL_LABEL = { cajero:'Caja', mesero:'Mesero', usuario:'Cliente' }`; "👤 {nombre invitado sin PL:}"; ítems `{cantidad}× {plat_nombre}` con borde inferior dashed, y 🥡 si `it.para_llevar && !p.ped_para_llevar`.

---

## 7. Panel de administración

### 7.1 `AdminLayout` (estructura portada de DescubreEC con paleta Sal y Canela)

Guard: requiere `user.scope.includes('admin:full')`.

Navegación agrupada (`NAV`, íconos `lucide-react`, size 18):

| Grupo | `to` | Label | Ícono | Badge |
|---|---|---|---|---|
| GENERAL | `''` (end) | Dashboard | `LayoutGrid` | — |
| NEGOCIO | `productos` | Productos | `ChefHat` | — |
| NEGOCIO | `pedidos` | Pedidos | `ClipboardList` | `pedidos` |
| NEGOCIO | `stock` | Stock | `Package` | — |
| NEGOCIO | `menu-dia` | Menú del Día | `CalendarClock` | — |
| NEGOCIO | `recetas` | Recetas | `BookOpen` | — |
| PERSONAS | `empleados` | Empleados | `Users` | — |
| PERSONAS | `clientes` | Clientes | `UserCog` | — |
| PERSONAS | `rrhh` | Recursos Humanos | `Coffee` | — |
| ANÁLISIS | `reportes` | Reportes | `BarChart3` | — |
| ANÁLISIS | `gastos` | Gastos | `Wallet` | — |
| ANÁLISIS | `mensajes` | Mensajes | `Mail` | `mensajes` |

Contadores (`refrescarContadores`, cada **30 000 ms**): `GET /pedidos/activos` → `.length` (badge Pedidos, aria "N pendientes"); `GET /messages/unread-count` → `{count}` (badge Mensajes, aria "N sin leer"). Se pasa `refrescarContadores` por `<Outlet context>` (ninguna página lo consume aún).

Markup:
```
div.adm-layout
  aside.adm-sidebar(.open)
    button.adm-icon-btn (X, solo visible si open; absoluto top/right 10, blanco sobre rgba(255,255,255,.1))
    Link.adm-brand to=/admin > span.adm-brand-mark (<Coffee size=18/>) + span > span.adm-brand-name "Sal y Canela" + span.adm-brand-sub "Panel Admin"
    nav.adm-nav > div.adm-nav-group > span.adm-nav-label {GRUPO} + NavLink.adm-nav-item(.active) [icon, label, span.adm-nav-badge]
    div.adm-sidebar-foot
      div.adm-user > span.avatar {inicial} + span.adm-user-name {nombre} + span.adm-user-rol {rolActivo}
      div.adm-side-links > Link.adm-side-btn to=/ (<Home/> "Ir al sitio") + button.adm-side-btn.logout (<LogOut/> "Cerrar sesión")
  button.adm-overlay(.open)  (cierra el sidebar móvil)
  div.adm-main
    header.adm-topbar > button.adm-icon-btn.adm-menu-toggle (<Menu/>) + h1 {label de la sección actual} + div.adm-topbar-right > span.adm-topbar-user "{primer nombre} · {rolActivo}" + Link.adm-icon-btn to=/ (<ExternalLink size=17/>)
    main.adm-content > <Outlet/>
```
Sidebar se cierra al cambiar de ruta. En ≤1024px el sidebar es off-canvas.

### 7.2 `ui.ts` — kit de estilos inline compartido (literal de valores)

| Clave | Valor |
|---|---|
| `h1` | Dancing Script, `var(--brown-dark)`, 1.8rem, margin `0 0 1.25rem` |
| `card` | blanco, radius 16, borde `1px solid var(--adm-line, rgba(59,26,8,.08))`, sombra `0 1px 3px rgba(59,26,8,.04), 0 4px 16px rgba(59,26,8,.07)`, padding 1.25rem |
| `kpiRow` | flex, gap 1rem, mb 1.5rem, wrap |
| `kpi` | como card, padding `1rem 1.5rem`, minWidth 160, `borderTop: 3px solid var(--cinnamon)` |
| `kpiVal` | 1.6rem, 800, brown-dark |
| `kpiLabel` | .72rem, 700, letterSpacing .04em, uppercase, text-muted |
| `toolbar` | flex, gap .75rem, center, mb 1.25rem, wrap |
| `input` / `select` | padding `.6rem .8rem`, radius 10, borde `1.5px solid var(--border)`, .9rem (select fondo blanco) |
| `label` | .85rem, 600, block, mb .75rem |
| `table` | 100%, collapse, blanco, radius 16, overflow hidden, borde adm-line, sombra `0 2px 12px rgba(59,26,8,.06)` |
| `th` | left, padding `.75rem 1rem`, .72rem uppercase, ls .03em, color `#e6d9cc`, **fondo `var(--brown-dark)`** |
| `td` | padding `.7rem 1rem`, .88rem, borde inferior `1px solid var(--border)` |
| `btn` (primario) | `linear-gradient(135deg, var(--cinnamon), var(--brown-mid))`, blanco, radius 10, padding `.6rem 1.2rem`, 700, .88rem, sombra `0 2px 10px rgba(200,86,26,.28)` |
| `btnGhost` | `var(--cream-dk)`, borde `1.5px solid var(--border)`, radius 10, padding `.55rem 1.1rem`, 600, brown-dark, .85rem |
| `btnDanger` | transparente, borde/texto `#dc2626`, radius 10, padding `.5rem .9rem`, 600, .82rem |
| `btnSm` | `var(--brown-dark)`, blanco, radius 10, padding `.4rem .9rem`, 600, .78rem |
| `badge` | inline-block, radius 999, padding `.2rem .6rem`, .72rem, 700 |
| `empty` | text-muted, centrado, padding 3rem |
| `error` | `#dc2626`, .85rem, 600 |
| `success` | cinnamon, 600, .9rem |
| `modalOverlay` | fixed inset 0, z 300, centrado |
| `modalBackdrop` | absolute inset 0, `rgba(0,0,0,.45)` |
| `modalBox` | blanco, radius 18, padding 1.75rem, `min(460px,92vw)`, maxHeight 88vh, scroll, sombra `0 20px 60px rgba(59,26,8,.25)` |
| `modalTitle` | margin `0 0 1rem`, brown-dark, Dancing Script 1.4rem |

Helpers: `money(v) = '$' + Number(v ?? 0).toFixed(2)`; `fecha(v) = v ? String(v).slice(0,10) : '—'`.
Colores semánticos usados en badges: activo/pagado `#dcfce7`/`#15803d` (o `#16a34a`), inactivo/pendiente `#fee2e2`/`#b91c1c` (o `#dc2626`); neto positivo `#16a34a`, negativo `#dc2626`.
Patrón de botón "↻ Actualizar" (btnGhost) en casi todos los módulos.

### 7.3 Dashboard (`/admin`)

- Banner `div.adm-welcome`: `h2` "Bienvenido, {primer nombre ?? 'Admin'}", `p` "Aquí tienes el resumen de tu negocio hoy", `span.adm-welcome-badge` "Panel de Administración".
- API: `Promise.all([GET /reports/dashboard?desde={hoy-7}&hasta={hoy}, GET /pedidos/activos, GET /platos, GET /messages/unread-count])`.
- `div.adm-kpi-grid` con 4 `div.adm-kpi` (`span.adm-kpi-icon` + `span.adm-kpi-val` + `span.adm-kpi-lbl`):
  - `tone-brand` `DollarSign` — Ventas hoy (`ventas` de la fila cuya `fecha.slice(0,10) === hoy`, money)
  - `tone-warn` `ClipboardList` — Pedidos pendientes (length activos)
  - `tone-ok` `UtensilsCrossed` — Productos activos (length platos)
  - `tone-info` `Mail` — Mensajes sin leer (count)
- `h3.adm-section-title` "Últimos 7 días" + tabla: Fecha | # Facturas | Ventas | Gastos | Neto (verde/rojo). Fila: `{fecha, num_facturas, ventas, gastos, neto}`. Vacío: "No hay datos de los últimos 7 días.".

### 7.4 Productos (`/admin/productos`)

- API carga: `GET /platos`, `GET /categorias` (`Categoria {cat_id, cat_nombre, cat_descripcion, cat_color}`).
- Toolbar: "+ Nuevo plato" (btn), "+ Nueva categoría" (ghost), buscar por nombre (minWidth 220), select "Todas las categorías"/categorías (filtra por `cat_id`), "↻ Actualizar".
- Tabla: Plato (botón ▸/▾ + nombre; badge `plat_tag` cream-dk) | Categoría ("Sin categoría") | Precio | Destacado (badge cinnamon "★ Destacado") | Stock | Disponible (badge `#16a34a` "Disponible" / `#dc2626` "No disponible") | Acciones (Editar btnSm, Eliminar btnDanger).
- Fila expandible: descripción + ingredientes de `GET /platos/:id/ingredientes` → `{ing_id, ing_nombre, pi_descuento}[]` (badge; sufijo " (excluible)" si `pi_descuento`); "Cargando ingredientes…" / "Sin ingredientes registrados." (cache por plato; errores ignorados).
- Eliminar: `confirm('¿Eliminar este plato?')` → `DELETE /platos/:id` → "Plato eliminado.".
- **PlatoModal** (Nuevo/Editar plato). Campos: Nombre; Categoría (select al crear con "Sin categoría"; al editar select deshabilitado + nota "La categoría no se puede cambiar desde aquí."); Descripción (textarea); Precio (number step .01 min 0); Imagen (URL); Tag (ej. Nuevo, Popular); Stock inicial (solo al crear, default '0'); checkbox Destacado (default false); checkbox Permite excluir ingredientes (default true).
  Validación: "El nombre es obligatorio."; "Ingresa un precio válido.".
  - Crear: `POST /platos {catId?, nombre, descripcion?, precio:number, imagen?, tag?, destacado, permiteExcluir, stockInicial?:number}`.
  - Editar: `PATCH /platos/:id {nombre, descripcion?, precio, imagen?, tag?, destacado, permiteExcluir}`.
  Éxito: "Plato guardado.".
- **CategoriaModal**: Nombre + Color (`input type=color`, default `#6b4423`) → `POST /categorias {nombre, color}` → "Categoría creada.".

### 7.5 Pedidos (`/admin/pedidos`)

- `GET /pedidos/activos`, auto-refresh **15 s**. KPI "PEDIDOS ACTIVOS" + Actualizar.
- Tarjetas como caja + badge "Prioridad", línea `{ped_fecha} — {ped_hora}`, "Pedido de: …".
- Acciones: "Cobrar ✓" (btn) → `POST /pedidos/:id/cobrar {metodoId:'met001'}` (sin monto/cambio; cobro rápido en efectivo) → "Pedido cobrado ✓"; "Anular" → prompt motivo → `POST /pedidos/:id/anular {motivo}`.

### 7.6 Stock (`/admin/stock`)

- `GET /platos`. Estado `ediciones: Record<plat_id,{stock:string, disponible:boolean}>`.
- `LIMITE_STOCK_BAJO = 5`: fila con fondo `rgba(220,38,38,0.08)` y badge rojo "Stock bajo" si `stock <= 5`.
- Tabla: Plato | Categoría | Stock actual | Nuevo stock (− input number + ; mínimo 0) | Disponible (checkbox) | Acción (Guardar / "Guardando…").
- Guardar: valida número ≥0 ("Stock inválido.") → `PATCH /platos/:id/stock {stock:number, disponible:boolean}` → `Stock de "{nombre}" actualizado.`.

### 7.7 Menú del Día (`/admin/menu-dia`)

- Fecha (date, default hoy) → `GET /menu-dia?fecha=YYYY-MM-DD` → `{mendia_id, mendia_fecha, mendia_sopa_texto, mendia_plato_fuerte_texto, mendia_ensalada_texto, mendia_jugo_texto} | null`.
- Campos: Sopa ("Ej. Sopa de verduras"), Plato fuerte ("Ej. Seco de pollo"), Ensalada ("Ej. Ensalada mixta"), Jugo ("Ej. Jugo de maracuyá").
- Guardar → `PUT /menu-dia {fecha, sopa|null, platoFuerte|null, ensalada|null, jugo|null}` (trim, vacío→null) → "Menú del día guardado ✓".

### 7.8 Recetas (`/admin/recetas`)

- `GET /recipes` → `{rec_id, rec_titulo, secciones: {seccion_id, seccion_nombre, seccion_orden, ingredientes: {ingrec_id, ingrec_nombre, ingrec_unidad, ingrec_cantidad, ingrec_orden}[]}[]}[]`.
- Lista de cards expandibles (▸/▾ título + "N sección/secciones"); secciones ordenadas por `seccion_orden`, ingredientes por `ingrec_orden`, formato "nombre — cantidad unidad".
- Eliminar: confirm "¿Eliminar esta receta? Se eliminarán también sus secciones e ingredientes." → `DELETE /recipes/:id`.
- Modal "Nueva receta" (ancho `min(640px,94vw)`): Título; secciones dinámicas (nombre + "Quitar" si >1); ingredientes dinámicos por sección (Ingrediente/Cantidad/Unidad, "×" si >1, "+ Agregar ingrediente"); "+ Agregar sección". Validación "El título es obligatorio.".
  `POST /recipes { titulo, secciones: [{ nombre, orden: idx+1, ingredientes: [{ nombre, cantidad?, unidad?, orden: j+1 }] }] }` (se descartan secciones/ingredientes sin nombre). Botón "Guardar receta".

### 7.9 Empleados (`/admin/empleados`)

- `GET /employees` → `{emp_id, usu_id, emp_cargo, emp_fecha_ingreso, emp_activo, emp_observaciones, emp_pago_dia, usu_nombre, usu_apellido, usu_email, usu_usuario, usu_telefono, usu_activo, roles: string[]}[]`.
- Toolbar: "+ Nuevo empleado", buscar por nombre o usuario.
- Tabla: Nombre | Usuario | Cargo | Roles (badges) | Teléfono | Estado (Activo/Inactivo) | Ingreso | Editar/Eliminar.
- `ROLES_DISPONIBLES = ['cajero','mesero','cocinero','administrador']`; `ROL_COLOR`: cajero `#fde8d7/#b45309`, mesero `#dcfce7/#15803d`, cocinero `#fee2e2/#b91c1c`, administrador `#ede9fe/#6d28d9`.
- **Regla de roles**: `cocinero` es excluyente (seleccionarlo deja `['cocinero']`; con cocinero marcado los demás se deshabilitan; con otros marcados cocinero se deshabilita). Nota "(cocinero es excluyente)".
- Modal: al crear → Usuario, Contraseña (mín. 4), Nombre, Apellido, Email, Teléfono, Cargo, Fecha de ingreso, Día de pago (1-31), Observaciones, Roles. Al editar → sin usuario/contraseña/email/teléfono, con checkbox Activo.
  Validación crear: "Usuario y nombre son obligatorios.", "La contraseña debe tener al menos 4 caracteres.", "Selecciona al menos un rol.".
  - Crear: `POST /employees {usuario, password, nombre, apellido?, email?, telefono?, roles, cargo?, fechaIngreso?, observaciones?, pagoDia?:number}`.
  - Editar: `PATCH /employees/:emp_id {cargo?, observaciones?, pagoDia?, nombre?, apellido?, roles?, activo}`.
- Eliminar: confirm `¿Eliminar al empleado "{nombre}"? Si tiene historial asociado, quedará inactivo en su lugar.` → `DELETE /employees/:emp_id`.
- Ojo: CRUD de empleado usa `emp_id`; los endpoints de RRHH usan `usu_id`.

### 7.10 Clientes (`/admin/clientes`) — solo lectura

- `GET /customers` → `{usu_id, usu_nombre, usu_apellido, usu_email, usu_telefono, usu_activo, usu_created_at, pedidos_total, gastado_total}[]`.
- Buscar por nombre o email. Tabla: Nombre | Email | Teléfono | Pedidos | Gastado (money) | Registrado (fecha) | Estado (badge Activo/Inactivo).

### 7.11 Recursos Humanos (`/admin/rrhh`)

Carga `GET /employees` para el mapa `usu_id → "nombre apellido"`. Tabs (botón activo = `ui.btn`, inactivo = `ui.btnGhost`): Asistencia | Adelantos | Saldos pendientes | Descuentos | Nómina.
- **Asistencia**: desde (hoy-7) / hasta (hoy) + "Filtrar" → `GET /attendance?desde&hasta` → `{asis_id, usu_id, asis_fecha, asis_entrada, asis_salida, asis_pagado}`. Tabla Empleado | Fecha | Entrada | Salida | Pagado (Pagado/Pendiente). Carga inicial solo al montar.
- **Adelantos**: `GET /employees/advances` → `{adel_id, usu_id, adel_fecha, adel_monto, adel_aplicado, adel_motivo}`. Tabla Empleado | Fecha | Monto | Aplicado | Pendiente (monto−aplicado) | Motivo. Modal "Nuevo adelanto" (Empleado select, Monto, Motivo) → `POST /employees/:usu_id/advances {monto, motivo?}`. Validación "Selecciona un empleado e ingresa un monto válido.".
- **Saldos pendientes**: `GET /employees/pending-balances` → `{sp_id, usu_id, sp_fecha, sp_monto, sp_pagado, sp_motivo}`. Modal "Nuevo saldo pendiente" → `POST /employees/:usu_id/pending-balances {monto, motivo?}`.
- **Descuentos**: select empleado + desde (hoy-30) / hasta + Filtrar → `GET /employees/:usu_id/discounts?desde&hasta` → `{desc_id, usu_id, desc_fecha, desc_monto, desc_motivo, desc_aplicado}`. Tabla Fecha | Monto | Motivo | Aplicado (Sí/No).
- **Nómina** (card maxWidth 560): Empleado, Desde, Hasta, Días trabajados, Subtotal, Descuentos (0), Adelanto (0), Saldo anterior (0), Monto entregado. Cálculo en vivo:
  `total = subtotal + saldoAnterior - descuentos - adelanto`; `diferencia = montoEntregado - total` (rojo si <0, cinnamon si ≥0), en caja `cream-dk`.
  Validación "Completa empleado, periodo, días, subtotal y monto entregado." → `POST /employees/:usu_id/payroll {desde, hasta, dias, subtotal, descuentos, adelanto, saldoAnterior, montoEntregado}` → "Pago de nómina registrado ✓" (resetea manteniendo empleado). Botón "Registrar pago de nómina".

### 7.12 Reportes (`/admin/reportes`)

- Rango desde (hoy-30) / hasta (hoy); recarga automática al cambiar.
- Rangeados (`Promise.all`, query `?desde&hasta`): `GET /reports/sales`, `/reports/expenses`, `/reports/dashboard`, `/reports/cash-reconciliation`, `/reports/sales-by-hour`. Fijos: `GET /reports/top-products`, `GET /reports/monthly-profit`.
- Export: botón "⬇ Exportar Excel" → `fetch(`${BASE}/reports/export.xlsx?desde&hasta`, {headers:{Authorization:`Bearer ${token}`}})` → blob → descarga `reporte_{desde}_{hasta}.xlsx`.
- Tabs y columnas:
  - **Ventas** (`{fecha, num_facturas, subtotal, iva, total, efectivo_neto, targeta_credito, tarjeta_debito, transferencia}` — ojo: `targeta_credito` con typo, viene así del backend/vista SQL): Fecha | # Facturas | Total | Efectivo | Tarjeta (crédito+débito) | Transferencia.
  - **Gastos** (`{fecha, efectivo, transferencia, externo, total}`).
  - **Resultado** (`{fecha, num_facturas, ventas, gastos, neto}`; neto verde/rojo).
  - **Top productos** (`{plat_id, plat_nombre, cat_nombre, cantidad_vendida, total_vendido}`).
  - **Utilidad mensual** (`{mes, ventas, gastos, utilidad}`; utilidad verde/rojo).
  - **Caja** (`{cierre_fecha, cierre_fondo_inicial, cierre_efectivo_ventas, cierre_gastos_caja, cierre_efectivo_esperado, cierre_efectivo_contado, cierre_diferencia, cierre_notas}`; diferencia ≠0 en rojo).
  - **Ventas por hora** (`{hora, num_facturas, total}`): Hora "H:00" | # Facturas | Total | Proporción (barra 160px fondo cream-dk, relleno cinnamon, ancho `max(2, total/max*100)%`, alto 10, radius 999).
  - Vacíos: "Sin datos en el rango seleccionado." / "Sin datos." / "Sin cierres en el rango seleccionado.".

### 7.13 Gastos (`/admin/gastos`)

- Rango desde (hoy-30)/hasta; `GET /gastos?desde&hasta` → `{gast_id, gast_descripcion, gast_monto, gast_fecha, gast_hora, gast_metodo_pago, usu_id, catgast_nombre}`; `GET /gastos/categorias` → `{catgast_id, catgast_nombre}`.
- KPIs: "TOTAL EN EL RANGO" (money), "GASTOS REGISTRADOS".
- Tabla: Fecha | Hora | Descripción | Categoría | Método (badge: color + fondo color+`22`) | Monto | Eliminar.
  `METODO_LABEL = {efectivo:'Efectivo', transferencia:'Transferencia', externo:'Externo'}`; `METODO_COLOR = {efectivo:'#16a34a', transferencia:'#2563eb', externo:'#9333ea'}` (fallback `#6b7280`).
- Eliminar: confirm "¿Eliminar este gasto?" → `DELETE /gastos/:id`.
- Modal "Nuevo gasto": Descripción, Monto, Categoría ("— Sin categoría —"), Método de pago (efectivo|transferencia|externo) → `POST /gastos {descripcion, monto:number, categoriaId?, metodoPago}`. Validación "Descripción y monto (mayor a 0) son obligatorios.". Botón "Guardar gasto".

### 7.14 Mensajes (`/admin/mensajes`)

- `GET /messages` → `{mens_id, mens_nombre, mens_email, mens_telefono, mens_mensaje, mens_leido, mens_enviado_en}`; ordenados por `mens_enviado_en` desc.
- KPI "SIN LEER". Cards con `borderLeft: 4px solid` cinnamon (no leído) o border (leído); nombre (800 si no leído) + badge "Nuevo"; email · teléfono; fecha `toLocaleString('es-EC')`; botón "Marcar leído" → `PATCH /messages/:id/read`.

---

## 8. Tabla consolidada de endpoints consumidos (base `/api/v1`)

| Método | Ruta | Body / query | Respuesta usada | Consumidor |
|---|---|---|---|---|
| POST | `/auth/login` | `{usuario, password}` | `{token, usuario: Usuario}` | auth.store |
| POST | `/auth/register` | `{usuario, nombre, apellido?, email?, telefono?, password}` | `{token, usuario}` | auth.store (sin UI) |
| POST | `/auth/logout` | — | — | auth.store |
| POST | `/auth/switch-role` | `{rol}` | `{token, usuario}` | auth.store (sin UI) |
| GET | `/auth/me` | — | `Usuario` | auth.store |
| GET | `/platos` | — | `Plato[]` (con `stock`, `disponible`, `cat_nombre`, `plat_activo`, `plat_permite_excluir`) | Menu, Dashboard, Productos, Stock |
| POST | `/platos` | `{catId?, nombre, descripcion?, precio, imagen?, tag?, destacado, permiteExcluir, stockInicial?}` | — | Productos |
| PATCH | `/platos/:id` | `{nombre, descripcion?, precio, imagen?, tag?, destacado, permiteExcluir}` | — | Productos |
| DELETE | `/platos/:id` | — | — | Productos |
| GET | `/platos/:id/ingredientes` | — | `{ing_id, ing_nombre, pi_descuento}[]` | Productos |
| PATCH | `/platos/:id/stock` | `{stock, disponible}` | — | Stock |
| GET | `/categorias` | — | `Categoria[]` | Menu, Productos |
| POST | `/categorias` | `{nombre, color}` | — | Productos |
| POST | `/pedidos` | `{items:[{plat_id, cantidad, exclusiones}], nombreInvitado?}` | — | CartPanel |
| GET | `/pedidos/activos` | — | `Pedido[]` con `items` | Cashier, Kitchen, Admin Pedidos, Dashboard, AdminLayout |
| POST | `/pedidos/:id/cobrar` | `{metodoId, monto?, cambio?}` | — | PaymentModal, Admin Pedidos |
| POST | `/pedidos/:id/anular` | `{motivo?}` | — | Cashier, Admin Pedidos |
| GET | `/cash/summary` | — | `{ventas:{total…}, gastos}` | Cashier |
| POST | `/messages` | `{nombre, email, telefono?, mensaje}` | — | Contacto |
| GET | `/messages` | — | `Mensaje[]` | Mensajes |
| GET | `/messages/unread-count` | — | `{count}` | Dashboard, AdminLayout |
| PATCH | `/messages/:id/read` | — | — | Mensajes |
| GET | `/menu-dia` | `?fecha=` | fila o `null` | MenuDia |
| PUT | `/menu-dia` | `{fecha, sopa, platoFuerte, ensalada, jugo}` | — | MenuDia |
| GET | `/recipes` | — | `Receta[]` anidada | Recetas |
| POST | `/recipes` | ver 7.8 | — | Recetas |
| DELETE | `/recipes/:id` | — | — | Recetas |
| GET | `/employees` | — | `Empleado[]` | Empleados, Rrhh |
| POST | `/employees` | ver 7.9 | — | Empleados |
| PATCH | `/employees/:empId` | ver 7.9 | — | Empleados |
| DELETE | `/employees/:empId` | — | — | Empleados |
| GET | `/employees/advances` | — | `Adelanto[]` | Rrhh |
| POST | `/employees/:usuId/advances` | `{monto, motivo?}` | — | Rrhh |
| GET | `/employees/pending-balances` | — | `SaldoPendiente[]` | Rrhh |
| POST | `/employees/:usuId/pending-balances` | `{monto, motivo?}` | — | Rrhh |
| GET | `/employees/:usuId/discounts` | `?desde&hasta` | `Descuento[]` | Rrhh |
| POST | `/employees/:usuId/payroll` | `{desde, hasta, dias, subtotal, descuentos, adelanto, saldoAnterior, montoEntregado}` | — | Rrhh |
| GET | `/attendance` | `?desde&hasta` | `Asistencia[]` | Rrhh |
| GET | `/customers` | — | `Cliente[]` | Clientes |
| GET | `/gastos` | `?desde&hasta` | `Gasto[]` | Gastos |
| GET | `/gastos/categorias` | — | `{catgast_id, catgast_nombre}[]` | Gastos |
| POST | `/gastos` | `{descripcion, monto, categoriaId?, metodoPago}` | — | Gastos |
| DELETE | `/gastos/:id` | — | — | Gastos |
| GET | `/reports/dashboard` | `?desde&hasta` | `{fecha, num_facturas, ventas, gastos, neto}[]` | Dashboard, Reportes |
| GET | `/reports/sales` | `?desde&hasta` | ver 7.12 | Reportes |
| GET | `/reports/expenses` | `?desde&hasta` | ver 7.12 | Reportes |
| GET | `/reports/cash-reconciliation` | `?desde&hasta` | ver 7.12 | Reportes |
| GET | `/reports/sales-by-hour` | `?desde&hasta` | ver 7.12 | Reportes |
| GET | `/reports/top-products` | — | ver 7.12 | Reportes |
| GET | `/reports/monthly-profit` | — | ver 7.12 | Reportes |
| GET | `/reports/export.xlsx` | `?desde&hasta` | blob xlsx | Reportes |

IDs de método de pago usados: `met001` = Efectivo, `met004` = Transferencia (vienen de la tabla de métodos de pago de la BD; no inventar otros).
Valores numéricos `numeric` llegan como **string** (`plat_precio`, `ped_total`, etc.) → siempre `Number(...)` antes de formatear.
Fechas por defecto se calculan con `new Date().toISOString().slice(0,10)` (UTC). En Ecuador (UTC−5) después de las 19:00 eso da el día siguiente; en el port usar fecha local.

---

## 9. Identidad visual de Sal y Canela (paleta que REEMPLAZA a la de DescubreEC)

### 9.1 Tokens de marca (`:root`, literal de `styles/tokens.css`)

| Token | Valor | Uso |
|---|---|---|
| `--brown-dark` | `#3B1A08` | títulos, fondo de `th`, botones oscuros, sidebar admin |
| `--brown-mid` | `#6B3015` | segundo color de gradientes, títulos de sección admin |
| `--cinnamon` | `#C8561A` | color primario de marca (botones, precios, acentos) |
| `--cinnamon-lt` | `#E07B3A` | hover/acento claro, "y" del logo, badges |
| `--cream` | `#FDF6EE` | fondo de la app (`body`), texto sobre oscuro |
| `--cream-dk` | `#F4E8D6` | fondos suaves, botones ghost, links del header |
| `--text` | `#2C1505` | texto principal |
| `--text-muted` | `#7A5640` | texto secundario |
| `--border` | `#E0C9B0` | bordes, separadores |
| `--white` | `#FFFFFF` | tarjetas |
| `--shadow` | `0 4px 24px rgba(59, 26, 8, 0.12)` | sombra de tarjeta |
| `--radius` | `14px` | radio de tarjeta |
| `--radius-sm` | `8px` | radio de inputs/botones pequeños |
| `--cat-desayunos` | `#C4890A` | color categoría |
| `--cat-entradas` | `#B8720A` | |
| `--cat-almuerzos` | `#7A2215` | |
| `--cat-postres` | `#9B4520` | |
| `--cat-bocaditos` | `#A0751A` | |
| `--cat-bcalientes` | `#6B3A1F` | bebidas calientes |
| `--cat-bfrias` | `#2E7A5B` | bebidas frías |
| `--cat-fuertes` | `#C4890A` | platos fuertes |

(Los colores de categoría que realmente pinta el menú vienen de `categorias.cat_color` en BD vía `--cat-c`; los `--cat-*` son respaldo/referencia.)

Base global: `* { box-sizing: border-box }`; `html, body, #root { height: 100% }`; `body { margin:0; font-family:'Inter', sans-serif; background: var(--cream); color: var(--text) }`; `button { font-family: inherit; cursor: pointer }`; `a { color: inherit }`.

### 9.2 Variables del panel admin (`.adm-layout`, literal)

```css
--adm-brand: var(--cinnamon);      /* #C8561A */
--adm-brand-2: var(--brown-mid);   /* #6B3015 */
--adm-accent: var(--cinnamon-lt);  /* #E07B3A */
--adm-dark: var(--brown-dark);     /* #3B1A08 */
--adm-dark-2: #220f05;
--adm-bg: var(--cream);            /* #FDF6EE */
--adm-line: rgba(59, 26, 8, 0.12);
```
Mapeo sugerido a DescubreEC: donde DescubreEC use su color de marca/acento/oscuro ("Andes y Selva"), sustituir por `--adm-brand`/`--adm-accent`/`--adm-dark`/`--adm-dark-2` respectivamente; KPIs: `tone-brand #C8561A`, `tone-info #1d4ed8`, `tone-ok #15803d`, `tone-warn #b45309`.

### 9.3 Colores adicionales literales (fuera de tokens)

- Header público: fondo `#2a1006`, sombra `0 2px 16px rgba(20,6,1,.5)`.
- Barra de filtros: fondo `#4a1e08`, sombra `0 4px 18px rgba(20,6,1,.4)`.
- Hero: overlay `linear-gradient(160deg, rgba(18,5,0,.92) 0%, rgba(38,12,3,.82) 45%, rgba(55,20,5,.88) 100%)` + radial `rgba(150,60,10,.3)`; acento dorado `#d4956a` (y `rgba(212,149,106,.3/.4/.5/.7)`).
- Contacto: sección `#F9F0E4`; tarjeta info `linear-gradient(145deg, #3B1A08, #5a2d0c)`, radio 18px; inputs fondo `#fdfaf7`, radio 10px; submit hover `#a8441a`; éxito `#d1fae5`/`#065f46`; error `#dc2626`.
- Admin: sidebar `linear-gradient(180deg, #220f05 0%, #3B1A08 60%, #220f05 100%)`; welcome `linear-gradient(135deg, #220f05 0%, var(--brown-dark) 45%, #6b2f12 100%)`; textos claros `rgba(253,246,238,.5/.68/.75/.78/.9)`; acentos `rgba(224,123,58,…)` y `rgba(200,86,26,…)`; logout hover `rgba(220,38,38,.16)`/`#fecaca`; overlay móvil `rgba(6,20,18,.55)` (heredado de DescubreEC; puede cambiarse a `rgba(34,15,5,.55)`).
- Stock: agotado `#dc2626`, bajo `#f59e0b`.
- Avatares por rol: ver §5.

### 9.4 Tipografía

- Google Fonts: `Dancing Script` 600/700 y `Inter` 400/500/600 (URL literal en §1).
- **Dancing Script** (`'Dancing Script', cursive`): logo (`.logo-text` 1.6rem), hero h1 (`clamp(2.2rem, 4.5vw, 3.4rem)`, 700, line-height 1.02; 2.3rem en ≤600px), `.section-title` 1.7rem, `.ci-logo` 2rem, h1 de páginas operativas/admin 1.8rem, títulos de modal/drawer 1.4rem, `.adm-brand-name` 1.2rem, `.adm-welcome h2` 1.8rem, pantalla de carga 2rem.
- **Inter**: todo lo demás (body). Topbar admin h1 1.4rem 700 (Inter). KPIs admin 2.1rem 800 tabular-nums.
- Patrón de marca en logos: "Sal **y** Canela" con la "y" en `--cinnamon-lt` (header, contacto) o `--cinnamon` (login).

### 9.5 Radios y sombras recurrentes

- Radios: 14px (`--radius`), 8px (`--radius-sm`), 10px (inputs/botones admin, inputs contacto), 16px (cards/tablas admin), 18px (modales, contacto), 20px (KPI admin), 22px (welcome), 999px (pills: botones de carrito, filtros, badges).
- Sombras: `--shadow`; hover tarjeta producto `0 12px 36px rgba(59,26,8,.18)`; carrito `0 2px 8px rgba(200,86,26,.35)` → hover `0 4px 14px rgba(200,86,26,.45)`; nav activo admin `0 4px 16px rgba(200,86,26,.4)`; topbar admin `0 3px 0 0 rgba(200,86,26,0.3), 0 4px 16px rgba(59,26,8,0.08)`; modal `0 20px 60px rgba(59,26,8,.25)`.

### 9.6 Animaciones

- `@keyframes heroUp` (opacity 0 + translateY(22px) → 0): h1 `.8s ease both .25s`, separador `.6s … .5s`, descripción `.7s … .7s`.
- `@keyframes fadeUp` (translateY(18px)): tarjetas `.4s both`, delay escalonado `idx * 0.05s`.
- Hover tarjeta: `translateY(-4px)` + imagen `scale(1.06)` (.4s). Hover KPI admin `translateY(-4px)`.

### 9.7 Imágenes / URLs

- Hero: `https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1600&h=700&fit=crop&q=80&fm=webp` (`center/cover no-repeat`, min-height 340px).
- OG/Twitter image: misma foto `?w=1200&h=630&fit=crop&q=80&fm=jpg`.
- Favicon/logo: SVG del Anexo D (taza café con vapor, platillo y palito de canela) servido como `/favicon.svg`.
- Imágenes de platos: `plat_imagen` (URL desde BD); fallback emoji 🍽️.
- Dominio: `https://salycanela.lat/`; API prod `https://api.salycanela.lat/api/v1`.

### 9.8 Textos clave de marca

- `<title>`: "Sal y Canela"; OG title: "Sal y Canela — Restaurante Artesanal".
- Meta description: "Ordena en línea en Sal y Canela. Sabores auténticos con alma artesanal."
- Logo sub: "Restaurante". Admin sub: "Panel Admin".
- Hero: "Sabor que" + `<em>`"enamora el alma"`</em>` (em en bloque, color `#d4956a`); descripción "Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad."
- Botón carrito: "Mi Orden". Botón agregar: "Ordenar". Login: "Iniciar Sesión".
- Contacto: dirección "Villalengua y Jorge Drom, Quito"; teléfono "0984 870 280"; correo "info@salycanela.ec"; horario "Lun – Sáb · 7 am – 6 pm"; tagline "Restaurante · Quito, Ecuador".
- Moneda: `$X.XX` con `<small>USD</small>` en tarjetas; locale de fechas `es-EC`.

### 9.9 Responsive (breakpoints)

- ≤600px: hero compacto (padding 2.8rem, h1 2.3rem, desc .88rem, esquinas inset .6rem).
- ≤768px: contacto en 1 columna, `.cf-row` 1 columna, oculta `.header-search-wrap` y `.main-nav`. ≥769px: `.contacto-info` sticky top 5rem.
- ≤1024px (admin): sidebar off-canvas (`translateX(-100%)`, `.open` lo muestra, z 200), overlay z 199, aparece `.adm-menu-toggle`, topbar padding 0 16px y h1 1.15rem, contenido padding `20px 16px 32px`.
- Barra de filtros: sticky `top: 64px` (altura del header), scroll horizontal con fade a la derecha.

---

## 10. Reglas de UI que el port DEBE conservar (checklist)

1. Pedido de invitado: sin sesión se exige nombre (`nombreInvitado`) y se puede pedir igual; con sesión no se pide.
2. Carrito por exclusiones: clave de línea `platId::exclusiones ordenadas`; total redondeado a 2 decimales.
3. Producto agotado si `!disponible || stock <= 0` (botón deshabilitado, badge "Agotado", tarjeta opacity .75); "Quedan N" si 1..5.
4. Filtro inicial "Destacados"; la sección Contacto solo aparece en Destacados sin búsqueda; búsqueda ignora la categoría.
5. Cobro con cambio: efectivo `met001` con recibido y `cambio = max(0, recibido - total)`; transferencia `met004` manda `monto = total`, `cambio = 0`.
6. Anulación con motivo opcional vía prompt.
7. Cocina solo lectura, refresco 10 s, prioridad destacada, "Tomado por" con `ROL_LABEL`, nombre invitado sin prefijo `PL:`.
8. Caja refresco 15 s; admin Pedidos 15 s; contadores admin 30 s.
9. Links del header por scope: `caja:gestionar` → Caja, `pedidos:gestionar` → Cocina, `admin:full` → Admin. Panel admin exige `admin:full`.
10. Token en `sessionStorage['salycanela_token']`, validado con `/auth/me` al cargar.
11. Rol `cocinero` excluyente al asignar roles de empleado.
12. Stock bajo admin: `stock <= 5`.
13. Validaciones del formulario de contacto (regex y textos literales de §6.3).

## 11. Defectos / huecos detectados (para corregir en el port, sin cambiar el modelo de datos)

- `public/favicon.svg` es el de Vite → usar Anexo D.
- `public/icons.svg` sobrante de la plantilla → no portar.
- Buscador del header sin conectar al menú.
- Header público se renderiza sobre el panel admin.
- `useAuth.loading` compartido entre arranque y login (pantalla completa de carga al iniciar sesión).
- Sin interceptor 401 (`manejarSesionExpirada` sin uso).
- `/caja` y `/cocina` no validan scope (solo sesión).
- Sin UI para `register`, `switchRole`, exclusiones de ingredientes, mesa/para llevar en el carrito.
- Fechas por defecto en UTC.
- `refrescarContadores` del Outlet no se usa tras cobrar/leer mensajes.

---

## Anexo A — `styles/tokens.css` (literal)

```css
/* Tokens de diseño — copiados EXACTOS de assets/styles.css del sistema
   actual (Sal-y-Canela/assets/styles.css :root), para que el frontend nuevo
   se vea igual, no "parecido". Si cambian allá, hay que sincronizar acá. */
:root {
  --brown-dark: #3B1A08;
  --brown-mid: #6B3015;
  --cinnamon: #C8561A;
  --cinnamon-lt: #E07B3A;
  --cream: #FDF6EE;
  --cream-dk: #F4E8D6;
  --text: #2C1505;
  --text-muted: #7A5640;
  --border: #E0C9B0;
  --white: #FFFFFF;
  --shadow: 0 4px 24px rgba(59, 26, 8, 0.12);
  --radius: 14px;
  --radius-sm: 8px;

  --cat-desayunos: #C4890A;
  --cat-entradas: #B8720A;
  --cat-almuerzos: #7A2215;
  --cat-postres: #9B4520;
  --cat-bocaditos: #A0751A;
  --cat-bcalientes: #6B3A1F;
  --cat-bfrias: #2E7A5B;
  --cat-fuertes: #C4890A;
}

* {
  box-sizing: border-box;
}

html,
body,
#root {
  height: 100%;
}

body {
  margin: 0;
  font-family: 'Inter', sans-serif;
  background: var(--cream);
  color: var(--text);
}

button {
  font-family: inherit;
  cursor: pointer;
}

a {
  color: inherit;
}
```

## Anexo B — `styles/menu.css` (literal)

```css
/* Porteado 1:1 desde Sal-y-Canela/assets/styles.css (sistema actual) para
   que el frontend nuevo se vea IDÉNTICO, no "parecido". Mismas clases,
   mismos valores — si cambia allá, hay que sincronizar acá. Ver también
   styles/tokens.css para las variables de marca. */

.wrap { max-width: 1200px; margin: 0 auto; padding: 0 1.5rem; }

/* ── Header ── */
.site-header {
  position: sticky; top: 0; z-index: 100;
  background: #2a1006;
  box-shadow: 0 2px 16px rgba(20,6,1,.5);
  overflow-x: clip;
}
.site-header .wrap {
  display: flex; align-items: center; gap: .75rem;
  padding-block: .8rem; flex-wrap: wrap;
}
.logo { display: flex; align-items: center; gap: .6rem; text-decoration: none; flex-shrink: 0; color: inherit; }
.logo-icon { width: 42px; height: 42px; border-radius: 50%; background: transparent; display: flex; align-items: center; justify-content: center; font-size: 1.3rem; overflow: hidden; }
.logo-text { font-family: 'Dancing Script', cursive; font-size: 1.6rem; color: var(--cream); line-height: 1; }
.logo-text span { color: var(--cinnamon-lt); }
.logo-sub { font-size: .6rem; letter-spacing: .12em; color: var(--cream-dk); opacity: .7; text-transform: uppercase; display: block; margin-top: 2px; }

.main-nav { display: flex; gap: .25rem; }
.main-nav a { color: var(--cream-dk); font-size: .875rem; font-weight: 500; text-decoration: none; padding: .45rem .9rem; border-radius: var(--radius-sm); transition: background .2s, color .2s; }
.main-nav a:hover { background: rgba(255,255,255,.12); color: #fff; }

.user-chip { display: flex; align-items: center; gap: .6rem; padding: .3rem .65rem .3rem .35rem; border: 1.5px solid transparent; border-radius: 999px; background: transparent; flex-shrink: 0; }
.user-chip__avatar { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: .82rem; font-weight: 700; color: #fff; flex-shrink: 0; }
.user-chip__avatar.mesero { background: #2E7A5B; }
.user-chip__avatar.cajero { background: #C4890A; }
.user-chip__avatar.administrador { background: #7A2215; }
.user-chip__avatar.cocinero { background: #2563A8; }
.user-chip__avatar.usuario { background: var(--cinnamon); }
.user-chip__info { display: flex; flex-direction: column; line-height: 1.2; }
.user-chip__name { font-size: .84rem; font-weight: 700; color: var(--cream); }

.btn-logout { display: flex; align-items: center; gap: .35rem; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15); color: var(--cream-dk); border-radius: var(--radius-sm); padding: .35rem .7rem; font-size: .75rem; cursor: pointer; transition: background .2s; flex-shrink: 0; text-decoration: none; }
.btn-logout:hover { background: rgba(255,255,255,.18); color: #fff; }
.btn-logout svg { width: 15px; height: 15px; flex-shrink: 0; }

.caja-btn { display: flex; align-items: center; gap: .4rem; background: rgba(255,255,255,.1); color: var(--cream-dk); border: 1.5px solid rgba(255,255,255,.25); border-radius: var(--radius-sm); padding: .45rem .9rem; font-size: .875rem; font-weight: 500; cursor: pointer; transition: background .2s; flex-shrink: 0; text-decoration: none; }
.caja-btn:hover { background: rgba(255,255,255,.2); color: #fff; }
.caja-btn svg { width: 16px; height: 16px; }

.cart-btn { display: flex; align-items: center; gap: .5rem; background: var(--cinnamon); color: #fff; border: none; border-radius: 999px; padding: .45rem 1.1rem .45rem .75rem; font-size: .85rem; font-weight: 600; letter-spacing: .01em; cursor: pointer; transition: background .2s, box-shadow .2s, transform .15s; flex-shrink: 0; box-shadow: 0 2px 8px rgba(200,86,26,.35); }
.cart-btn svg { width: 17px; height: 17px; flex-shrink: 0; }
.cart-btn:hover { background: var(--cinnamon-lt); box-shadow: 0 4px 14px rgba(200,86,26,.45); transform: translateY(-1px); }
.cart-count { background: #fff; color: var(--cinnamon); font-size: .7rem; font-weight: 800; min-width: 19px; height: 19px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; padding: 0 3px; }

.header-search-wrap { position: relative; flex: 1; max-width: 420px; margin: 0 0 0 auto; }
.header-search-icon { position: absolute; left: .9rem; top: 50%; transform: translateY(-50%); color: rgba(255,255,255,.5); pointer-events: none; display: flex; }
.menu-search { width: 100%; background: rgba(255,255,255,.1); border: 1.5px solid rgba(255,255,255,.18); border-radius: 999px; padding: .52rem 1.1rem .52rem 2.5rem; color: #fff; font-size: .92rem; outline: none; transition: border-color .2s, background .2s, box-shadow .2s; box-sizing: border-box; }
.menu-search:focus { border-color: rgba(212,149,106,.7); background: rgba(255,255,255,.15); box-shadow: 0 0 0 3px rgba(212,149,106,.15); }
.menu-search::placeholder { color: rgba(255,255,255,.42); }

/* ── Hero ── */
@keyframes heroUp { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: translateY(0); } }
.hero {
  background:
    linear-gradient(160deg, rgba(18,5,0,.92) 0%, rgba(38,12,3,.82) 45%, rgba(55,20,5,.88) 100%),
    url('https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1600&h=700&fit=crop&q=80&fm=webp') center/cover no-repeat;
  padding: 4rem 0 0; position: relative; overflow: hidden; min-height: 340px;
}
.hero::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse 65% 120% at 50% 40%, rgba(150,60,10,.3) 0%, transparent 70%); }
.hero-corners { position: absolute; inset: 1.25rem; pointer-events: none; }
.hero-corners span { position: absolute; width: 32px; height: 32px; border-color: rgba(212,149,106,.3); border-style: solid; }
.hero-corners span:nth-child(1) { top:0; left:0; border-width: 1.5px 0 0 1.5px; }
.hero-corners span:nth-child(2) { top:0; right:0; border-width: 1.5px 1.5px 0 0; }
.hero-corners span:nth-child(3) { bottom:0; left:0; border-width: 0 0 1.5px 1.5px; }
.hero-corners span:nth-child(4) { bottom:0; right:0; border-width: 0 1.5px 1.5px 0; }
.hero .wrap { position: relative; display: flex; flex-direction: column; align-items: center; text-align: center; padding-bottom: 3rem; }
.hero h1 { font-family: 'Dancing Script', cursive; font-size: clamp(2.2rem, 4.5vw, 3.4rem); color: var(--cream); line-height: 1.02; margin: 0; font-weight: 700; animation: heroUp .8s ease both .25s; }
.hero h1 em { color: #d4956a; font-style: normal; display: block; }
.hero-sep { display: flex; align-items: center; gap: .75rem; margin: 1.3rem 0; animation: heroUp .6s ease both .5s; }
.hero-sep__line { width: 52px; height: 1px; background: rgba(212,149,106,.4); }
.hero-sep__gem { width: 7px; height: 7px; background: #d4956a; transform: rotate(45deg); border-radius: 1px; }
.hero-desc { color: var(--cream-dk); font-size: .97rem; opacity: .85; line-height: 1.8; max-width: 460px; margin: 0; letter-spacing: .01em; animation: heroUp .7s ease both .7s; }
@media (max-width: 600px) {
  .hero { padding: 2.8rem 0 0; }
  .hero h1 { font-size: 2.3rem; }
  .hero-desc { font-size: .88rem; }
  .hero-corners { inset: .6rem; }
}

/* ── Filtros ── */
.filter-bar-wrap { position: sticky; top: 64px; z-index: 90; background: #4a1e08; border-top: 1px solid rgba(255,255,255,.06); border-bottom: 2px solid rgba(255,255,255,.07); box-shadow: 0 4px 18px rgba(20,6,1,.4); }
.filter-bar-scroll-wrap { position: relative; overflow: hidden; }
.filter-bar-scroll-wrap::after { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 48px; pointer-events: none; background: linear-gradient(to left, #4a1e08 0%, transparent 100%); z-index: 1; }
.filter-bar { display: flex; flex-wrap: nowrap; overflow-x: auto; gap: .5rem; padding: .5rem 1.5rem .35rem; scrollbar-width: thin; scrollbar-color: rgba(212,149,106,.5) transparent; }
.filter-bar::-webkit-scrollbar { height: 3px; }
.filter-bar::-webkit-scrollbar-thumb { background: rgba(212,149,106,.5); border-radius: 999px; }
.filter-btn { padding: .4rem 1.1rem; border-radius: 999px; border: 2px solid rgba(255,255,255,.25); background: rgba(255,255,255,.10); color: var(--cream-dk); font-size: .82rem; font-weight: 600; cursor: pointer; transition: all .2s; white-space: nowrap; }
.filter-btn:hover { background: rgba(255,255,255,.20); border-color: rgba(255,255,255,.45); color: #fff; }
.filter-btn[data-cat="Todos"].active { background: var(--cinnamon); border-color: var(--cinnamon-lt); color: #fff; }
.filter-btn[style*="--cat-c"] { border-color: var(--cat-c); }
.filter-btn.active { background: var(--cat-c, var(--cinnamon)); border-color: var(--cat-c, var(--cinnamon)); color: #fff; }

/* ── Menú ── */
section.menu-section { padding: 3.5rem 0 5rem; }
.section-title { font-family: 'Dancing Script', cursive; font-size: 1.7rem; color: var(--brown-dark); margin: 0 0 1.25rem; position: relative; padding-bottom: .6rem; width: fit-content; }
.section-title::after { content: ''; position: absolute; bottom: 0; left: 0; width: 100%; height: 3px; background: var(--cinnamon); border-radius: 2px; }
.products-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1.5rem; align-content: start; grid-auto-rows: max-content; }

@keyframes fadeUp { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
.product-card { background: var(--white); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; display: flex; flex-direction: column; height: 100%; transition: transform .25s, box-shadow .25s; animation: fadeUp .4s both; cursor: default; }
.product-card:hover { transform: translateY(-4px); box-shadow: 0 12px 36px rgba(59,26,8,.18); }
.product-card__img-wrap { position: relative; height: 180px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: var(--cream-dk); }
.product-card__img-wrap img { width: 100%; height: 100%; object-fit: cover; transition: transform .4s; }
.product-card:hover .product-card__img-wrap img { transform: scale(1.06); }
.product-card__badge { position: absolute; top: .7rem; left: .7rem; color: #fff; font-size: .7rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; padding: .3rem .75rem; border-radius: 999px; box-shadow: 0 2px 8px rgba(0,0,0,.25); background: var(--cat-c, var(--cinnamon)); }
.product-card__body { padding: 1rem 1.1rem .5rem; flex: 1; }
.product-card__name { font-size: 1rem; font-weight: 700; color: var(--brown-dark); margin: 0 0 .35rem; }
.product-card__desc { font-size: .82rem; color: var(--text-muted); line-height: 1.55; margin: 0; }
.product-card__price { font-size: 1.25rem; font-weight: 700; color: var(--cinnamon); margin-top: .65rem; }
.product-card__price small { font-size: .7rem; color: var(--text-muted); font-weight: 400; }
.stock-badge { position: absolute; top: .5rem; right: .5rem; z-index: 2; border-radius: 999px; padding: .2rem .65rem; font-size: .72rem; font-weight: 700; }
.stock-badge--agotado { background: #dc2626; color: #fff; }
.stock-badge--bajo { background: #f59e0b; color: #fff; }
.product-card--agotado { opacity: .75; }
.product-card--agotado .btn-add { background: var(--border); color: var(--text-muted); cursor: not-allowed; pointer-events: none; }
.product-card__footer { display: flex; align-items: center; justify-content: space-between; padding: .75rem 1.1rem 1rem; border-top: 1px solid var(--border); }
.product-card__tag { font-size: .75rem; color: var(--text-muted); }
.btn-add { display: flex; align-items: center; gap: .35rem; background: var(--cinnamon-lt); color: #fff; border: none; border-radius: var(--radius-sm); padding: .5rem 1rem; font-size: .82rem; font-weight: 600; cursor: pointer; transition: background .2s, transform .15s; }
.btn-add svg { width: 14px; height: 14px; flex-shrink: 0; }
.btn-add:hover { background: var(--cinnamon); transform: scale(1.03); }

/* ── Contacto ── */
.contacto-section { padding: 4rem 0 5rem; background: #F9F0E4; border-top: 1.5px solid var(--border); }
.contacto-desc { color: var(--text-muted); font-size: .97rem; margin: -.5rem 0 2rem; max-width: 560px; }
.contacto-grid { display: grid; grid-template-columns: 1fr 1.4fr; gap: 2rem; align-items: start; }
.contacto-info { background: linear-gradient(145deg, #3B1A08, #5a2d0c); border-radius: 18px; padding: 2rem 1.75rem; color: #fff; position: relative; overflow: hidden; isolation: isolate; }
.contacto-info::before { content: ''; position: absolute; bottom: -40px; right: -40px; width: 180px; height: 180px; border-radius: 50%; background: rgba(255,255,255,.06); pointer-events: none; }
.contacto-info::after { content: ''; position: absolute; bottom: 60px; right: -20px; width: 90px; height: 90px; border-radius: 50%; background: rgba(255,255,255,.04); pointer-events: none; }
.ci-logo { font-family: 'Dancing Script', cursive; font-size: 2rem; font-weight: 700; line-height: 1; margin-bottom: .3rem; }
.ci-logo span { color: var(--cinnamon-lt); }
.ci-tagline { font-size: .8rem; color: rgba(255,255,255,.6); margin-bottom: 1.75rem; letter-spacing: .04em; text-transform: uppercase; }
.ci-items { display: flex; flex-direction: column; gap: 1.1rem; }
.ci-item { display: flex; gap: .85rem; align-items: center; }
.ci-item__icon { font-size: 1.1rem; line-height: 1; flex-shrink: 0; width: 38px; height: 38px; border-radius: 50%; background: rgba(0,0,0,.25); display: flex; align-items: center; justify-content: center; }
.ci-item__text { display: flex; flex-direction: column; gap: .1rem; }
.ci-item__label { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: rgba(255,255,255,.55); font-weight: 600; }
.ci-item__val { font-size: .9rem; color: rgba(255,255,255,.92); line-height: 1.4; }
.ci-sep { height: 1px; background: rgba(255,255,255,.15); margin: 1.5rem 0; }
.ci-quote { font-size: .85rem; color: rgba(255,255,255,.65); line-height: 1.6; font-style: italic; margin: 0; }
.contacto-card { background: #fff; border-radius: 18px; padding: 2rem 1.75rem; box-shadow: 0 4px 24px rgba(59,26,8,.08); }
.contacto-form { display: flex; flex-direction: column; gap: 1.1rem; }
.cf-row { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
.cf-field { display: flex; flex-direction: column; gap: .35rem; }
.cf-field label { font-size: .85rem; font-weight: 600; color: var(--text); }
.cf-field small { font-weight: 400; color: var(--text-muted); }
.cf-req { color: #dc2626; margin-left: .15rem; }
.cf-field input, .cf-field textarea { width: 100%; padding: .6rem .85rem; border: 1.5px solid var(--border); border-radius: 10px; font-family: inherit; font-size: .9rem; color: var(--text); background: #fdfaf7; transition: border-color .15s, box-shadow .15s; box-sizing: border-box; resize: vertical; }
.cf-field input:focus, .cf-field textarea:focus { outline: none; border-color: var(--cinnamon); box-shadow: 0 0 0 3px rgba(200,86,26,.12); }
.cf-field input.cf-invalid, .cf-field textarea.cf-invalid { border-color: #dc2626; box-shadow: 0 0 0 3px rgba(220,38,38,.1); }
.cf-err { font-size: .78rem; color: #dc2626; line-height: 1.3; min-height: 1em; }
.cf-actions { margin-top: .5rem; }
.cf-submit { display: inline-flex; align-items: center; gap: .5rem; background: var(--cinnamon); color: #fff; border: none; border-radius: 10px; padding: .7rem 1.6rem; font-size: .92rem; font-weight: 600; font-family: inherit; cursor: pointer; transition: background .15s, transform .1s; }
.cf-submit:hover { background: #a8441a; }
.cf-submit:active { transform: scale(.97); }
.cf-submit:disabled { opacity: .65; cursor: not-allowed; }
.cf-success { padding: .8rem 1rem; border-radius: 10px; background: #d1fae5; color: #065f46; font-size: .88rem; font-weight: 500; }

@media (min-width: 769px) { .contacto-info { position: sticky; top: 5rem; } }
@media (max-width: 768px) {
  .contacto-grid { grid-template-columns: 1fr; }
  .contacto-info::before, .contacto-info::after { display: none; }
  .cf-row { grid-template-columns: 1fr; }
  .header-search-wrap { display: none; }
  .main-nav { display: none; }
}
```

## Anexo C — `styles/admin.css` (literal)

```css
/* Panel de administración — estructura portada 1:1 de DescubreEC
   (Proyecto Ecommerce, frontend/src/styles/admin.css: sidebar fijo de alto
   completo + topbar + contenido con scroll propio), con la paleta de marca
   de Sal y Canela en vez de la "Andes y Selva" de DescubreEC. */
.adm-layout {
  --adm-brand: var(--cinnamon);
  --adm-brand-2: var(--brown-mid);
  --adm-accent: var(--cinnamon-lt);
  --adm-dark: var(--brown-dark);
  --adm-dark-2: #220f05;
  --adm-bg: var(--cream);
  --adm-line: rgba(59, 26, 8, 0.12);
}
.adm-layout { position: fixed; inset: 0; z-index: 10; display: flex; overflow: hidden; background: var(--adm-bg); }

/* ── Sidebar ── */
.adm-sidebar {
  width: 250px; min-width: 250px; height: 100%;
  background: linear-gradient(180deg, var(--adm-dark-2) 0%, var(--adm-dark) 60%, var(--adm-dark-2) 100%);
  box-shadow: 4px 0 20px rgba(0, 0, 0, 0.18);
  display: flex; flex-direction: column; overflow-y: auto;
}
.adm-brand {
  display: flex; align-items: center; gap: 12px;
  height: 64px; min-height: 64px; padding: 0 20px;
  text-decoration: none; position: relative; color: inherit;
  background: linear-gradient(135deg, rgba(224, 123, 58, 0.18), rgba(224, 123, 58, 0.03));
}
.adm-brand::after { content: ''; position: absolute; bottom: 0; left: 20px; right: 20px; height: 1px; background: linear-gradient(90deg, var(--adm-accent), transparent); opacity: 0.45; }
.adm-brand-mark { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: var(--cinnamon); color: #fff; flex-shrink: 0; box-shadow: 0 3px 10px rgba(200, 86, 26, 0.35); }
.adm-brand-name { display: block; font-family: 'Dancing Script', cursive; font-weight: 700; color: #fff; font-size: 1.2rem; line-height: 1.15; }
.adm-brand-sub { display: block; font-size: 0.62rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: rgba(224, 123, 58, 0.8); }

.adm-nav { flex: 1; padding: 12px 0 16px; }
.adm-nav-group { padding: 10px 0 6px; }
.adm-nav-group + .adm-nav-group { border-top: 1px solid rgba(255, 255, 255, 0.05); margin-top: 4px; }
.adm-nav-label { display: block; padding: 4px 20px 6px; font-size: 0.64rem; font-weight: 700; letter-spacing: 0.14em; color: rgba(253, 246, 238, 0.5); }
.adm-nav-item {
  display: flex; align-items: center; gap: 11px;
  margin: 2px 10px; padding: 10px 14px; min-height: 42px;
  border-radius: 10px; text-decoration: none;
  color: rgba(253, 246, 238, 0.68); font-size: 0.88rem; font-weight: 500;
  transition: background 0.15s, color 0.15s, box-shadow 0.15s;
}
.adm-nav-item svg { flex-shrink: 0; opacity: 0.75; }
.adm-nav-item:hover { background: rgba(224, 123, 58, 0.16); color: #fff; }
.adm-nav-item.active {
  background: linear-gradient(135deg, var(--adm-brand) 0%, var(--adm-brand-2) 100%);
  color: #fff; font-weight: 600;
  box-shadow: 0 4px 16px rgba(200, 86, 26, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
.adm-nav-item.active svg { opacity: 1; }
.adm-nav-badge { margin-left: auto; min-width: 20px; height: 20px; padding: 0 7px; border-radius: 999px; background: var(--cinnamon-lt); color: #fff; font-size: 0.7rem; font-weight: 800; display: grid; place-items: center; }
.adm-nav-item.active .adm-nav-badge { background: #fff; color: var(--adm-brand); }

.adm-sidebar-foot { padding: 14px 16px 18px; border-top: 1px solid rgba(255, 255, 255, 0.06); background: rgba(0, 0, 0, 0.16); display: grid; gap: 10px; }
.adm-user { display: flex; align-items: center; gap: 11px; padding: 4px 2px; }
.adm-user .avatar { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 0.85rem; background: linear-gradient(135deg, var(--adm-accent), var(--adm-brand)); color: #fff; box-shadow: 0 2px 8px rgba(200, 86, 26, 0.4); flex-shrink: 0; }
.adm-user-name { display: block; font-weight: 600; color: #fff; font-size: 0.86rem; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 140px; }
.adm-user-rol { display: block; font-size: 0.64rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(224, 123, 58, 0.85); }
.adm-side-links { display: grid; gap: 6px; }
.adm-side-btn { display: flex; align-items: center; gap: 9px; width: 100%; padding: 9px 13px; min-height: 40px; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.04); color: rgba(253, 246, 238, 0.75); font-size: 0.84rem; font-weight: 600; text-decoration: none; cursor: pointer; transition: all 0.15s; }
.adm-side-btn:hover { background: rgba(224, 123, 58, 0.18); border-color: rgba(224, 123, 58, 0.4); color: #fff; }
.adm-side-btn.logout:hover { background: rgba(220, 38, 38, 0.16); border-color: rgba(220, 38, 38, 0.38); color: #fecaca; }

/* ── Área principal ── */
.adm-main { flex: 1; min-width: 0; display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.adm-topbar { display: flex; align-items: center; gap: 14px; height: 64px; min-height: 64px; padding: 0 28px; background: var(--adm-bg); position: relative; z-index: 5; box-shadow: 0 3px 0 0 rgba(200, 86, 26, 0.3), 0 4px 16px rgba(59, 26, 8, 0.08); }
.adm-topbar h1 { flex: 1; margin: 0; font-size: 1.4rem; font-weight: 700; color: var(--adm-dark); letter-spacing: -0.01em; }
.adm-topbar-right { display: flex; align-items: center; gap: 10px; }
.adm-topbar-user { font-size: 0.82rem; font-weight: 600; color: var(--brown-dark); background: rgba(200, 86, 26, 0.1); border: 1px solid rgba(200, 86, 26, 0.22); padding: 5px 14px; border-radius: 999px; white-space: nowrap; }
.adm-icon-btn { width: 36px; height: 36px; border-radius: 10px; display: inline-grid; place-items: center; border: 1px solid var(--border); background: #fff; color: var(--brown-dark); cursor: pointer; transition: background .15s, color .15s; text-decoration: none; }
.adm-icon-btn:hover { background: rgba(200, 86, 26, 0.1); color: var(--cinnamon); }
.adm-content { flex: 1; overflow-y: auto; padding: 28px 32px 40px; }
.adm-content > * { max-width: 1400px; }

@media (max-width: 1024px) {
  .adm-sidebar { position: fixed; left: 0; top: 0; bottom: 0; z-index: 200; transform: translateX(-100%); visibility: hidden; transition: transform 0.25s, visibility 0s 0.25s; }
  .adm-sidebar.open { transform: none; visibility: visible; transition: transform 0.25s; }
  .adm-overlay { display: none; }
  .adm-overlay.open { display: block; position: fixed; inset: 0; width: 100%; height: 100%; background: rgba(6, 20, 18, 0.55); z-index: 199; border: 0; padding: 0; cursor: pointer; }
  .adm-menu-toggle { display: inline-grid !important; }
  .adm-topbar { padding: 0 16px; }
  .adm-topbar h1 { font-size: 1.15rem; }
  .adm-content { padding: 20px 16px 32px; }
}
.adm-menu-toggle { display: none; }

/* ── Dashboard ── */
.adm-welcome {
  position: relative; overflow: hidden;
  display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;
  padding: 28px 36px; border-radius: 22px; margin-bottom: 24px;
  background: linear-gradient(135deg, #220f05 0%, var(--brown-dark) 45%, #6b2f12 100%);
  box-shadow: 0 6px 32px rgba(59, 26, 8, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.04);
}
.adm-welcome::before { content: ''; position: absolute; top: -50px; right: -50px; width: 220px; height: 220px; border-radius: 50%; background: radial-gradient(circle, rgba(224, 123, 58, 0.28) 0%, transparent 70%); }
.adm-welcome > * { position: relative; z-index: 1; }
.adm-welcome h2 { color: #fff; margin: 0 0 4px; font-family: 'Dancing Script', cursive; font-size: 1.8rem; }
.adm-welcome p { margin: 0; color: rgba(253, 246, 238, 0.78); }
.adm-welcome-badge { padding: 7px 15px; border-radius: 999px; white-space: nowrap; background: rgba(224, 123, 58, 0.22); border: 1px solid rgba(224, 123, 58, 0.45); color: rgba(253, 246, 238, 0.9); font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }

.adm-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 18px; margin-bottom: 30px; }
.adm-kpi {
  --tone: var(--cinnamon);
  position: relative; overflow: hidden;
  display: flex; align-items: center; gap: 18px; padding: 22px 24px;
  background: #fff; border-radius: 20px; border: 1px solid rgba(59, 26, 8, 0.08);
  box-shadow: 0 1px 3px rgba(59, 26, 8, 0.04), 0 4px 16px rgba(59, 26, 8, 0.07);
  transition: box-shadow 0.25s, transform 0.25s, border-color 0.25s;
}
.adm-kpi::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--tone); }
.adm-kpi:hover { transform: translateY(-4px); box-shadow: 0 2px 6px rgba(59, 26, 8, 0.04), 0 12px 36px rgba(59, 26, 8, 0.13); }
.adm-kpi.tone-brand { --tone: #C8561A; }
.adm-kpi.tone-info { --tone: #1d4ed8; }
.adm-kpi.tone-ok { --tone: #15803d; }
.adm-kpi.tone-warn { --tone: #b45309; }
.adm-kpi-icon { width: 54px; height: 54px; border-radius: 16px; display: grid; place-items: center; flex-shrink: 0; background: color-mix(in srgb, var(--tone) 14%, #fff); color: var(--tone); }
.adm-kpi-val { display: block; font-size: 2.1rem; font-weight: 800; line-height: 1; letter-spacing: -0.03em; color: var(--adm-dark); font-variant-numeric: tabular-nums; }
.adm-kpi-lbl { display: block; margin-top: 7px; font-size: 0.72rem; line-height: 1.35; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }

.adm-section-title { font-size: 0.74rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--brown-mid); margin: 0 0 14px; }
```

## Anexo D — favicon real (`Sal-y-Canela/assets/favicon.svg`, copiar a `public/favicon.svg`)

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- Fondo circular café oscuro -->
  <circle cx="32" cy="32" r="32" fill="#3B1A08"/>

  <!-- Vapor (3 líneas onduladas) -->
  <path d="M22 18 Q21 14 22 10" fill="none" stroke="#FDF6EE" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M32 16 Q31 12 32 8"  fill="none" stroke="#FDF6EE" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M42 18 Q41 14 42 10" fill="none" stroke="#FDF6EE" stroke-width="2.2" stroke-linecap="round"/>

  <!-- Taza: cuerpo -->
  <path d="M16 22 L20 42 Q20 44 32 44 Q44 44 44 42 L48 22 Z" fill="#C8561A"/>
  <path d="M16 22 L48 22" stroke="#FDF6EE" stroke-width="2" stroke-linecap="round"/>

  <!-- Asa de la taza -->
  <path d="M44 28 Q54 28 54 35 Q54 42 44 42" fill="none" stroke="#FDF6EE" stroke-width="2.5" stroke-linecap="round"/>

  <!-- Platillo -->
  <ellipse cx="32" cy="46" rx="20" ry="3.5" fill="#6B3015"/>

  <!-- Palito de canela cruzado -->
  <line x1="20" y1="52" x2="44" y2="56" stroke="#C8561A" stroke-width="3.5" stroke-linecap="round"/>
  <line x1="23" y1="56" x2="47" y2="52" stroke="#E07B3A" stroke-width="2"   stroke-linecap="round"/>
</svg>
```


---

## 12. ADENDA del crítico de completitud: cómo se usa este inventario en el rebuild

1. **Qué manda.** Este documento describe el frontend **actual** (`migracion/web`) y es la fuente de los textos, colores, reglas y contratos que no pueden perderse. La estructura nueva sale de 02, y en caso de conflicto manda 02 §20. La API sale de 03 §17.
   - Los endpoints de §8 siguen existiendo con el mismo nombre.
   - Cambia la forma de algunas respuestas: `/pedidos/activos` ahora trae `mes_numero`, `items[].exclusiones` y otros campos (03 §17.7).
   - Los errores llegan como `application/problem+json`. Hay que leer `detail`.
2. **Destino de los anexos CSS:**

   | Anexo | Destino |
   |---|---|
   | A (`tokens.css`) | Los tokens `--brown-dark` … `--cat-fuertes` se copian **tal cual** al `:root` de `styles/base.css`, junto a los tokens semánticos de 02 §15.1. Se mantienen los dos juegos: los semánticos (`--primary`, `--bg`…) alimentan los componentes de DescubreEC y los de marca (`--cinnamon`…) se usan en las piezas propias de SC. |
   | B (`menu.css`) | Solo pasan a `styles/public.css` las piezas que no tienen equivalente en DescubreEC: `.hero*` de SC, `.filter-bar*` / `.filter-btn`, `.stock-badge*`, `.contacto-*` / `.cf-*` / `.ci-*`, `.tag-individual` (05 §2.2) y `.pantalla-menu__*`. **No** se copian `.site-header`, `.logo*`, `.products-grid` ni `.product-card*`, porque las reemplazan `.site-header` (con los colores de 02 §20.12) y `.a-card`. |
   | C (`admin.css`) | **No se copia.** Se usa el `admin.css` de DescubreEC con las variables de 02 §15.2. El Anexo C sirve de referencia visual: los degradados `#220f05 → #3B1A08` del sidebar y del welcome coinciden con 02 §15.2/§15.3. |
   | D (favicon) | Se usa literal (`public/favicon.svg`) y también es el `BrandMark`. |

3. **El kit `ui.ts` (§7.2) desaparece.** Cada valor tiene su clase equivalente en `components.css`/`admin.css`:

   | `ui.ts` | Clase |
   |---|---|
   | `ui.card` | `.card` |
   | `ui.table` | `.table-wrap > .table` |
   | `ui.btn` | `.btn.btn-primary` |
   | `ui.btnGhost` | `.btn` |
   | `ui.btnDanger` | `.btn.btn-outline-danger` |
   | `ui.btnSm` | `.btn.btn-sm` |
   | `ui.kpi` | `.adm-kpi` |
   | `ui.modal*` | `<Modal>` |
   | `ui.badge` | `.badge` |

   **No se usan estilos inline** salvo valores dinámicos (`--cat-c`, `--pill-c`, ancho de barras).
4. **Diferencias de colores entre 04 §9.2 y 02 §15.2.**
   - **`--adm-bg`:** 04 usa `#FDF6EE` y 02 usa `#F3E6D4`. Se elige **`#F3E6D4`**, porque las tarjetas blancas necesitan contraste con el fondo del panel; con cream puro las tarjetas casi no se distinguen.
   - **`--adm-brand`:** se elige **`#B04E1A`** (02). Es la canela oscurecida para AA con texto blanco. Los degradados de botón usan `linear-gradient(135deg, var(--adm-brand), var(--adm-brand-2))`, que en pantalla se ve como el `#C8561A → #6B3015` de §7.2.
5. **`window.prompt` y `window.confirm`** (Caja §6.5, Productos, Recetas, Gastos) se reemplazan por `useConfirm()` y `<Modal>`. La anulación usa un modal con `textarea` de motivo opcional (05 §7.1). Los textos de confirmación de este documento se conservan literales.
6. **Reglas de §10 que cambian por decisión de 03 §17 o 05:**
   - **Regla 5:** el cobro en efectivo exige `recibido >= total` y no precarga el total (05 §7.2). Se agrega el pago mixto.
   - **Regla 7:** Cocina ya no es solo lectura de ítems. Muestra exclusiones, opciones, la pastilla Individual y la marca de DESPACHADO (05 §6), y suma «Llamar mesero».
   - **Regla 9:** los links del header pasan a ser el NAV del panel (02 §20.2). El panel ya no exige `admin:full`: exige rol staff más el scope de cada sección.
   - **Regla 10:** la clave `salycanela_token` se conserva (02 §20.5).
   - **Reglas que siguen igual:** 1, 2 (ampliada con opciones y para llevar), 3, 4, 6, 8 (ahora con WebSocket y el polling como respaldo), 11, 12 y 13.

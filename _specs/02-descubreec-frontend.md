# 02 · Especificación de la arquitectura FRONTEND de DescubreEC (para replicarla en Sal y Canela)

> Fuente analizada (solo lectura): `C:/Users/nickb/Desktop/DescubreEC-Proyecto-Integrador/DescubreEC/frontend`
> Destino: `C:/Users/nickb/Desktop/5to Semestre/DesarrolloPlataformas/Ejercicios/Sal-y-Canela-actualizado (1)/migracion/` (nuevo frontend, p. ej. `migracion/frontend/`)
>
> Regla de oro para quien implemente: **la estructura, los patrones, los nombres de componentes, las clases CSS y los contratos de API de componentes se copian tal cual**. Lo que cambia es: (1) el dominio (restaurante en vez de turismo), (2) los endpoints, (3) los textos y (4) **los valores de los tokens de color/tipografía** (ver §15 «Tokens a re-mapear»). Cuando una sección dice «literal», el código debe copiarse exactamente (cambiando solo nombres de marca/rutas indicados).
>
> Si el implementador tiene acceso al disco, la forma más segura es **copiar el archivo fuente indicado y adaptar**; este documento dice qué se adapta.

---

## 0. Resumen de la arquitectura

| Aspecto | DescubreEC (a replicar) |
|---|---|
| Lenguaje | **JavaScript + JSX** (no TypeScript). Archivos `.jsx` para componentes, `.js` para utilidades. |
| Framework | React **18.3** + `react-dom` 18.3, `StrictMode` |
| Bundler | Vite 8 (`@vitejs/plugin-react` 6) |
| Router | `react-router-dom` **7** con `<BrowserRouter>` + `<Routes>`/`<Route>` anidadas y `<Outlet>` (NO data routers) |
| Estado global | **React Context** (AuthContext, ToastContext, FavoritesContext, ConfirmProvider, AdminCtx). Sin Redux/Zustand. |
| Datos | `fetch` envuelto en `api()` (src/api/client.js) + hook `useAsync` (src/components/ui.jsx). Sin React Query. |
| Íconos | `lucide-react` 0.460 |
| Gráficas | `recharts` 2.13 (solo en el panel) |
| Excel | `xlsx` (SheetJS 0.20.3 desde CDN tarball), **import() dinámico** |
| Estilos | CSS plano, 5 hojas globales (`fonts.css`, `base.css`, `components.css`, `public.css`, `admin.css`), tokens CSS en `:root`. **Sin Tailwind, sin CSS Modules, sin styled-components.** |
| Fuentes | Autoalojadas (woff2 en `src/assets/fonts`), sin Google Fonts en runtime |
| Pruebas | `node --test` para utilidades puras (`tests/*.test.js`); Playwright + axe para móvil (`e2e/`) |
| Lint | ESLint 9 flat config con `react`, `react-hooks` |
| Despliegue | Vercel (SPA con rewrites + cabeceras de seguridad en `vercel.json`) |

Para Sal y Canela: mismo stack. El frontend actual de la migración (`migracion/web`, React+TS+stores) se **sustituye** por una carpeta con esta estructura. Si el equipo exige TS, se puede renombrar a `.tsx/.ts` manteniendo exactamente la misma estructura, pero la referencia es JS/JSX.

---

## 1. Árbol de carpetas (literal en DescubreEC → equivalente Sal y Canela)

```
frontend/
├── .env.example                 # VITE_API_URL=http://localhost:3000/api/v1
├── .nvmrc                       # 20 (node >=20.11)
├── eslint.config.js
├── index.html
├── package.json
├── playwright.config.js
├── vercel.json
├── vite.config.js
├── imagenes-fuente/LEEME.md     # originales en alta (no se publican)
├── public/
│   ├── favicon.svg
│   ├── manifest.webmanifest
│   ├── robots.txt
│   ├── sitemap.xml
│   ├── icons/ (apple-touch-icon-180.png, icon-192.png, icon-512.png, icon-maskable-512.png)
│   └── img/   (og-*.jpg 1200×630 para Open Graph)
├── scripts/
│   ├── prerender.mjs            # SEO: HTML estático por ruta pública tras `vite build`
│   └── presupuesto.mjs          # presupuesto de peso móvil (falla CI)
├── tests/                       # node --test (utilidades puras)
│   ├── format.test.js
│   ├── fotos.test.js
│   └── validation.test.js
├── e2e/                         # Playwright móvil + axe
│   ├── api-simulada.js
│   ├── fixtures/*.json
│   └── movil.spec.js
└── src/
    ├── main.jsx                 # providers + precarga + import de CSS
    ├── App.jsx                  # rutas, lazy, ErrorPagina, atajo "/"
    ├── api/
    │   ├── client.js            # api(), ApiError, tokenStore, endpoints agrupados
    │   └── dpop.js              # prueba DPoP (opcional, ver §4.6)
    ├── assets/
    │   ├── fonts/  (woff2 + LICENSE-*.txt)
    │   └── img/    (hero-{640,960,1280,1920}.{avif,webp,jpg}, auth-{960,1440}.webp)
    ├── context/
    │   ├── AuthContext.jsx
    │   ├── ToastContext.jsx
    │   └── FavoritesContext.jsx
    ├── components/
    │   ├── ui.jsx               # librería de UI propia (Modal, Field, Spinner…)
    │   ├── PublicLayout.jsx     # Header, Footer, BrandMark, UserMenu, layout público
    │   ├── AuthForms.jsx        # LoginForm, RegisterForm, GoogleButton, PasswordInput
    │   ├── AttractionCard.jsx   # tarjeta de catálogo + FALLBACK_IMG + onImgError
    │   ├── SearchBar.jsx
    │   ├── BookingWidget.jsx    # (dominio turismo)
    │   └── Reviews.jsx          # (dominio turismo)
    ├── pages/                   # páginas públicas
    │   ├── Home.jsx, Explore.jsx, AttractionDetail.jsx, Checkout.jsx,
    │   ├── Confirmation.jsx, MyReservations.jsx, Empresas.jsx
    │   └── MiscPages.jsx        # Favorites, Destinations, Help, Contact, Login, Register, Profile, NotFound, RequireAuth
    ├── admin/                   # panel (chunk diferido)
    │   ├── AdminLayout.jsx      # NAV, sidebar, topbar, AdminCtx (counts)
    │   ├── Dashboard.jsx
    │   ├── <Módulo>Admin.jsx    # un archivo por módulo, o varios módulos exportados de un archivo
    │   ├── charts.jsx           # ChartCard, ColumnChart, RankChart, CategoryBars, SERIES
    │   └── excel.js             # exportXlsx()
    ├── styles/
    │   ├── fonts.css
    │   ├── base.css             # tokens + reset + utilidades
    │   ├── components.css       # .btn, .input, .card, .table, .modal, .toast…
    │   ├── public.css           # header, footer, hero, tarjetas, auth, páginas
    │   └── admin.css            # panel (importado SOLO desde AdminLayout)
    └── utils/
        ├── format.js            # fmtMoney, fmtDate, STATUS, initials…
        ├── validation.js        # validadores + máscaras + LIMITES
        ├── lazyRecarga.js       # lazy() con recarga por versión
        ├── teclado.js           # teclado virtual iOS
        ├── icons.jsx            # mapa de íconos permitidos
        ├── fotos.js             # srcset de fotos
        ├── imagen.js            # normalizar fotos subidas (canvas)
        ├── heroImg.js           # imports de imágenes con hash
        └── google.js            # OAuth Google vía Supabase (opcional)
```

### 1.1 Mapeo de dominio sugerido (Sal y Canela)

| DescubreEC | Sal y Canela |
|---|---|
| `pages/Home.jsx` (hero + secciones) | `pages/Home.jsx` (hero del restaurante + menú del día + categorías) |
| `pages/Explore.jsx` (catálogo con filtros) | `pages/Menu.jsx` (carta: platos por categoría, filtros, carrito) |
| `AttractionCard.jsx` | `PlatoCard.jsx` (misma estructura `.a-card`) |
| `SearchBar.jsx` | `SearchBar.jsx` (buscar plato) |
| `Checkout.jsx` / `Confirmation.jsx` | `Checkout.jsx` (pedido) / `Confirmation.jsx` (pedido creado) |
| `MyReservations.jsx` | `MisPedidos.jsx` (+ reservas de mesa si aplica, tabla `reservas`) |
| `FavoritesContext` | `CartContext` (carrito) — mismo patrón sessionStorage + toast con «Deshacer» (ver §6.3) |
| `admin/AtraccionesAdmin.jsx` (grid de tarjetas con overlay) | `admin/ProductosAdmin.jsx` (platos/productos) |
| `admin/CatalogAdmin.jsx` (Categorias/Destinos/Operadores) | `admin/CatalogAdmin.jsx` (Categorías, Ingredientes, Mesas, Métodos de pago, Categorías de gasto) |
| `admin/ReservasAdmin.jsx` | `admin/PedidosAdmin.jsx` |
| `admin/DisponibilidadAdmin.jsx` | `admin/MenuDiaAdmin.jsx` / `admin/StockAdmin.jsx` |
| `admin/PeopleAdmin.jsx` (Clientes/Usuarios/Reseñas/Mensajes) | `admin/PeopleAdmin.jsx` (Clientes, Usuarios y roles, Empleados, Mensajes) |
| `admin/ReportesAdmin.jsx` | `admin/ReportesAdmin.jsx` (ventas, gastos, cierres de caja) |
| — | `admin/CajaAdmin.jsx` (vista cajero), `admin/CocinaAdmin.jsx` (pantalla cocina), `admin/RrhhAdmin.jsx`, `admin/RecetasAdmin.jsx`, `admin/GastosAdmin.jsx` |

Roles reales de la BD (tabla `roles`): `administrador`, `cajero`, `mesero`, `usuario`, `cocinero`. Ver §5.2 para `ROL_LABEL`.

---

## 2. Configuración del proyecto

### 2.1 `package.json` (literal, cambiando `name`)
```json
{
  "name": "sal-y-canela-frontend",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build && node scripts/prerender.mjs",
    "preview": "vite preview",
    "lint": "eslint .",
    "test": "node --test tests/validation.test.js tests/format.test.js tests/fotos.test.js",
    "test:movil": "playwright test",
    "presupuesto": "node scripts/presupuesto.mjs"
  },
  "dependencies": {
    "lucide-react": "^0.460.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^7.18.4",
    "recharts": "^2.13.3",
    "xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"
  },
  "devDependencies": {
    "@axe-core/playwright": "^4.13.0",
    "@eslint/js": "^9.39.5",
    "@playwright/test": "^1.63.0",
    "@vitejs/plugin-react": "^6.1.1",
    "eslint": "^9.39.5",
    "eslint-plugin-react": "^7.37.5",
    "eslint-plugin-react-hooks": "^5.2.0",
    "globals": "^17.12.0",
    "vite": "^8.3.1"
  },
  "engines": { "node": ">=20.11" }
}
```
DescubreEC además usa `heic2any` (fotos HEIC del iPhone) y `leaflet` (mapa). Incluir `heic2any` solo si el admin sube fotos de platos; `leaflet` no aplica.

### 2.2 `vite.config.js` (literal)
```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const NAVEGADORES = ['es2022', 'safari16.4', 'ios16.4', 'chrome111', 'edge111', 'firefox114'];
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    target: NAVEGADORES,
    cssTarget: ['safari16.4', 'ios16.4', 'chrome111', 'edge111', 'firefox114'],
    // xlsx supera 500 kB pero se carga con import() solo al exportar
    chunkSizeWarningLimit: 1400,
  },
});
```

### 2.3 `eslint.config.js` (literal)
```js
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
export default [
  { ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser }, parserOptions: { ecmaFeatures: { jsx: true } } },
    settings: { react: { version: '18.3' } },
    plugins: { react, 'react-hooks': reactHooks },
    rules: {
      ...react.configs.recommended.rules,
      ...react.configs['jsx-runtime'].rules,
      ...reactHooks.configs.recommended.rules,
      'react/prop-types': 'off',
      'react/no-unescaped-entities': 'off',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  { files: ['vite.config.js', 'eslint.config.js', 'playwright.config.js', 'tests/**/*.js', 'e2e/**/*.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['scripts/**/*.{js,mjs}'], languageOptions: { globals: { ...globals.node } }, rules: { 'no-console': 'off' } },
];
```

### 2.4 `index.html`
Estructura literal; cambiar textos/colores de marca:
- `<html lang="es">`
- `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content" />`
- `<meta name="description" …>`, `<meta name="theme-color" content="#0F766E" />` → **Sal y Canela: `#3B1A08`** (brown-dark) 
- `<link rel="canonical">`, `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`, `<link rel="manifest" href="/manifest.webmanifest" />`
- `apple-touch-icon` (`/icons/apple-touch-icon-180.png`), `apple-mobile-web-app-capable=yes`, `mobile-web-app-capable=yes`, `apple-mobile-web-app-status-bar-style=black-translucent`, `apple-mobile-web-app-title`
- Open Graph (`og:type`, `og:site_name`, `og:locale=es_EC`, `og:title`, `og:description`, `og:url`, `og:image` 1200×630 + width/height/alt) y Twitter (`summary_large_image`).
- Precarga de la fuente del cuerpo: `<link rel="preload" as="font" type="font/woff2" href="/src/assets/fonts/<fuente-cuerpo>.woff2" crossorigin />`
- Precarga del hero con atributo `data-hero` (el prerender la quita fuera de `/`):
  `<link rel="preload" as="image" type="image/avif" fetchpriority="high" data-hero imagesrcset="/src/assets/img/hero-640.avif 640w, … hero-1920.avif 1920w" imagesizes="100vw" />`
- `<title>Sal y Canela · …</title>`
- `<body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body>`

### 2.5 `public/manifest.webmanifest`
Campos: `name`, `short_name`, `description`, `lang: "es-EC"`, `dir: "ltr"`, `id: "/"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `orientation: "any"`, `background_color` (DescubreEC `#FAF7F2` → SC `#FDF6EE`), `theme_color` (`#0F766E` → `#3B1A08`), `categories` (`["food","lifestyle"]`), `icons` (192 any, 512 any, 512 maskable, favicon.svg any).

### 2.6 `public/favicon.svg`
DescubreEC: `<svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0F766E"/><path d="M5 24 13 11l4 6 3-4 7 11z" fill="#FAF7F2"/><circle cx="23" cy="9" r="3" fill="#F59E0B"/></svg>`. Para SC: mismo formato (cuadrado redondeado `rx=8` color marca + glifo en crema + acento dorado); reutilizar el `Sal-y-Canela/assets/favicon.svg` existente si cumple.

### 2.7 `public/robots.txt`
`User-agent: *` / `Allow: /` / `Disallow: /admin` + rutas privadas (`/checkout`, `/mis-pedidos`, `/perfil`) / `Sitemap: https://<dominio>/sitemap.xml`.

### 2.8 `vercel.json`
- `rewrites`: `{"source": "/((?!assets/|img/|icons/|robots.txt|sitemap.xml|manifest.webmanifest|favicon.svg).*)", "destination": "/index.html"}`
- Cabeceras para `/(.*)`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: <API> https://*.supabase.co; connect-src 'self' <API> http://localhost:3000; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`
- `/assets/(.*)` y `/img/(.*)`: `Cache-Control: public, max-age=31536000, immutable`; `/icons/(.*)`: `max-age=604800`.

### 2.9 `.env.example`
```
# URL base de la API (backend NestJS)
VITE_API_URL=http://localhost:3000/api/v1
```

### 2.10 `playwright.config.js`
`testDir: 'e2e'`, `timeout: 30_000`, `retries: CI?1:0`, `use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', locale: 'es-EC', timezoneId: 'America/Guayaquil' }`, proyectos Chromium con dispositivos `iPhone SE (3rd gen)`, `iPhone 13`, `Pixel 5`, `iPad Mini` (helper `chromium = (d) => ({ ...devices[d], browserName: 'chromium', defaultBrowserType: 'chromium' })`), `webServer: { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: !CI, timeout: 60_000 }`.

---

## 3. `src/main.jsx` y `src/App.jsx`

### 3.1 `main.jsx` (literal, adaptar regex de PRECARGA)
```jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './context/AuthContext';
import { FavoritesProvider } from './context/FavoritesContext'; // SC: CartProvider
import { ToastProvider } from './context/ToastContext';
import { recargarPorVersion } from './utils/lazyRecarga';
import { protegerCamposDelTeclado } from './utils/teclado';
import './styles/fonts.css';
import './styles/base.css';
import './styles/components.css';
import './styles/public.css';
// admin.css se importa desde AdminLayout (chunk diferido del panel)

// El código de la página que se abre se descarga en paralelo con el principal (mismos módulos que los lazy() de App)
const PRECARGA = [
  [/^\/admin/, () => import('./admin/AdminLayout')],
  [/^\/admin\/?$/, () => import('./admin/Dashboard')],
  [/^\/admin\/pedidos/, () => import('./admin/PedidosAdmin')],
  // … una entrada por ruta lazy …
  [/^\/menu/, () => import('./pages/Menu')],
];
window.addEventListener('vite:preloadError', (e) => { if (recargarPorVersion()) e.preventDefault(); });
protegerCamposDelTeclado();
PRECARGA.forEach(([re, cargar]) => re.test(window.location.pathname) && cargar().catch(() => {}));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <FavoritesProvider>
            <ConfirmProvider>
              <App />
            </ConfirmProvider>
          </FavoritesProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
```
**Orden de providers obligatorio**: `BrowserRouter > ToastProvider > AuthProvider > (Favorites|Cart)Provider > ConfirmProvider > App` (Auth usa `useToast`; Favorites usa `useAuth` y `useToast`; ConfirmProvider usa `Modal`).

### 3.2 `utils/lazyRecarga.js` (literal)
```js
import { lazy } from 'react';
const CLAVE = 'recarga-por-version';
export function recargarPorVersion() {
  try {
    if (Date.now() - (Number(sessionStorage.getItem(CLAVE)) || 0) < 30_000) return false;
    sessionStorage.setItem(CLAVE, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
/** Como React.lazy, pero si el archivo de la página ya no existe, recarga con la versión nueva. */
export const lazyRecarga = (cargar) =>
  lazy(() => cargar().catch((e) => (recargarPorVersion() ? new Promise(() => {}) : Promise.reject(e))));
```

### 3.3 `App.jsx` (estructura literal)
```jsx
import { Component, Suspense, useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import PublicLayout from './components/PublicLayout';
import { Spinner } from './components/ui';
import { lazyRecarga } from './utils/lazyRecarga';
import Home from './pages/Home';                         // eager: la portada
import { Contact, Favorites, Help, Login, NotFound, Profile, Register, RequireAuth } from './pages/MiscPages'; // eager

// Páginas pesadas: lazy
const Explore = lazyRecarga(() => import('./pages/Explore'));
// Panel: lazy (los clientes no descargan su código)
const AdminLayout = lazyRecarga(() => import('./admin/AdminLayout'));
const Dashboard = lazyRecarga(() => import('./admin/Dashboard'));
// Módulo nombrado dentro de un archivo con varios exports:
const CategoriasAdmin = lazyRecarga(() => import('./admin/CatalogAdmin').then((m) => ({ default: m.CategoriasAdmin })));

/** Atajo "/" para enfocar el buscador de la página. */
function useSearchShortcut() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      const target = document.querySelector('[data-shortcut-search]') ?? document.querySelector('#sb-q');
      if (target) { e.preventDefault(); target.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

/** Error boundary: aviso con «Recargar» en vez de pantalla en blanco. */
class ErrorPagina extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ padding: '80px 16px', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.5rem' }}>No pudimos mostrar esta página</h1>
        <p className="muted">Puede que haya una versión nueva del sitio o que se haya perdido la conexión.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    );
  }
}
const Loading = () => <div style={{ padding: 60, display: 'flex', gap: 10, justifyContent: 'center' }}><Spinner label="Cargando…" /></div>;

export default function App() {
  useSearchShortcut();
  return (
    <ErrorPagina>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="explorar" element={<Explore />} />
            <Route path="mis-reservas" element={<RequireAuth><MyReservations /></RequireAuth>} />
            <Route path="perfil" element={<RequireAuth><Profile /></RequireAuth>} />
            <Route path="ingresar" element={<Login />} />
            <Route path="registro" element={<Register />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="admin" element={<RequireAuth staff><AdminLayout /></RequireAuth>}>
            <Route index element={<Dashboard />} />
            <Route path="categorias" element={<CategoriasAdmin />} />
            {/* … un <Route path="…"> por módulo … */}
          </Route>
        </Routes>
      </Suspense>
    </ErrorPagina>
  );
}
```
Rutas públicas en español y kebab-case (`explorar`, `mis-reservas`, `ingresar`, `registro`, `ayuda`, `contacto`, `favoritos`, `perfil`). Rutas del panel bajo `/admin/<modulo>` en español.

**Rutas propuestas para SC**: públicas `/`, `/menu`, `/menu/:id` (detalle de plato, opcional), `/checkout`, `/pedido/:id/confirmado` (RequireAuth), `/mis-pedidos` (RequireAuth), `/reservar-mesa`, `/perfil` (RequireAuth), `/ayuda`, `/contacto`, `/ingresar`, `/registro`, `*`. Panel `/admin` (Dashboard), `/admin/caja`, `/admin/cocina`, `/admin/pedidos`, `/admin/productos`, `/admin/menu-dia`, `/admin/categorias`, `/admin/ingredientes`, `/admin/stock`, `/admin/recetas`, `/admin/mesas`, `/admin/reservas`, `/admin/gastos`, `/admin/cierres`, `/admin/clientes`, `/admin/usuarios`, `/admin/empleados`, `/admin/rrhh`, `/admin/reportes`, `/admin/mensajes`.

### 3.4 Guard `RequireAuth` (en `pages/MiscPages.jsx`, literal)
```jsx
export function RequireAuth({ children, staff = false }) {
  const { isAuth, isStaff, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && !isAuth) navigate('/ingresar', { replace: true, state: { from: location.pathname + location.search } });
  }, [loading, isAuth, navigate, location]);
  if (loading || !isAuth) return <div className="container" style={{ padding: 60 }}><Spinner label="Verificando tu sesión…" /></div>;
  if (staff && !isStaff) {
    return (
      <div className="container" style={{ padding: 40 }}>
        <Alert tone="warning" title="Acceso restringido">
          <p>Esta sección es solo para el personal de <Marca>. <Link to="/">Volver al inicio</Link></p>
        </Alert>
      </div>
    );
  }
  return children;
}
```
- Guard de **rol** grueso: `staff` (admin u operador). El guard **fino por módulo** es por *scope*: `AdminLayout` filtra el NAV con `hasScope(item.scope)` y cada módulo puede ocultar acciones con `hasScope`/`isAdmin`. No hay guard por ruta individual del panel: si alguien teclea una URL sin scope, la API devuelve 403 y el módulo muestra `ErrorState`. **Para SC** se recomienda añadir un guard por ruta reutilizando NAV (opcional): `<RequireScope scope="admin:full">` con el mismo markup de `Alert` «Acceso restringido».
- Tras login: `redirectFor(u, from)` = `from` si existe y no es `/ingresar|/registro`; si no, `'/'` para clientes, `'/admin'` para staff. En SC: `usuario` → `/`, `cajero` → `/admin/caja`, `cocinero` → `/admin/cocina`, `mesero` → `/admin/pedidos`, `administrador` → `/admin`.

---

## 4. `src/api/client.js` (capa HTTP)

### 4.1 Constantes y almacenamiento del token (literal)
```js
import { pruebaDpop } from './dpop';
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');
const TOKEN_KEY = 'dec_token';           // SC: 'syc_token'

// Sesión POR PESTAÑA: sessionStorage. Se borra cualquier token heredado de localStorage.
try { localStorage.removeItem(TOKEN_KEY); } catch { /* */ }

export const tokenStore = {
  get: () => { try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* modo privado */ } },
};
```

### 4.2 Errores RFC 7807 (problem+json) (literal)
```js
export class ApiError extends Error {
  constructor({ status, title, detail, errors, code }) {
    super(detail || title || 'Error inesperado');
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.code = code;
    /** { campo: mensaje } para mostrar errores junto al input */
    this.fieldErrors = Object.fromEntries((errors ?? []).map((e) => [e.field, e.message]));
  }
}
```
Contrato esperado del backend (ver spec del backend): cuerpo `{ type, title, status, detail, code?, errors?: [{ field, message }] }`. El front usa `err.message` (detail) para `Alert`/toast y `err.fieldErrors` para `Field.error`.

### 4.3 Idempotencia y reintentos (literal)
```js
export const newIdempotencyKey = () =>
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
const RETRIABLE = new Set([502, 503, 504]);
const MAX_RETRIES = 2;
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Abortado', 'AbortError')); }, { once: true });
});
```
En SC, usar `newIdempotencyKey()` en: crear pedido, cobrar pedido (`cobrar_pedido`), cerrar caja, registrar pago — cualquier POST que no deba duplicarse.

### 4.4 `api(path, opts)` (literal; ver nota DPoP)
```js
/** @param {{method?:string, body?:any, idempotencyKey?:string, signal?:AbortSignal, form?:FormData}} opts */
export async function api(path, { method = 'GET', body, idempotencyKey, signal, form } = {}) {
  const token = tokenStore.get();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ligado = !!token && !!datosToken(token)?.cnf;                      // DPoP (opcional)
  if (token) headers.Authorization = `${ligado ? 'DPoP' : 'Bearer'} ${token}`;
  const conPrueba = ligado || (!token && (path === '/auth/login' || path === '/auth/register'));
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const retries = method === 'GET' ? MAX_RETRIES : 0;
  const retriesRed = method === 'GET' || idempotencyKey || path === '/auth/login' ? MAX_RETRIES : 0;

  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      if (conPrueba) {
        const prueba = await pruebaDpop(method, `${API_URL}${path}`, ligado ? token : undefined).catch(() => null);
        if (prueba) headers.DPoP = prueba;
      }
      res = await fetch(`${API_URL}${path}`, {
        method, headers,
        body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
        signal,
        cache: token ? 'no-store' : 'default',
      });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (attempt < retriesRed) { await wait(400 * 2 ** attempt, signal); continue; }
      throw new ApiError({ status: 0, title: 'Sin conexión', detail: 'No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.' });
    }
    if (!RETRIABLE.has(res.status) || attempt >= retries) break;
    const retryAfter = Number(res.headers.get('Retry-After'));
    await wait(retryAfter > 0 && retryAfter <= 5 ? retryAfter * 1000 : 400 * 2 ** attempt, signal);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('auth:expired'));
    const espera = Number(res.headers.get('Retry-After'));
    throw new ApiError({
      status: res.status,
      title: data?.title,
      detail: res.status === 429
        ? `Hiciste demasiados intentos seguidos. Espera ${espera > 0 ? `${Math.ceil(espera / 60) > 1 ? `${Math.ceil(espera / 60)} minutos` : `${espera} segundos`}` : 'un momento'} y vuelve a intentarlo.`
        : data?.detail ?? data?.message ?? 'Ocurrió un error inesperado.',
      errors: data?.errors,
      code: data?.code,
    });
  }
  return data;
}

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const str = s.toString();
  return str ? `?${str}` : '';
};
```
Comportamiento clave:
- **Expiración**: no hay refresh token. Un 401 con token dispara el evento global `auth:expired`; `AuthContext` lo escucha, cierra sesión en silencio y muestra toast warning «Tu sesión expiró…». 
- **204** → `null`. Respuesta no JSON → `data=null`.
- **429** → mensaje con minutos/segundos de `Retry-After`.
- GET se reintenta ante 502/503/504 y fallos de red (backoff 400 ms × 2^n, máx 2). POST solo se reintenta ante fallo de red si lleva `Idempotency-Key` o es `/auth/login`.
- Con token: `cache: 'no-store'`.
- Subida de archivos: pasar `form: FormData` (no se pone Content-Type).

### 4.5 API agrupada por recurso (patrón literal)
```js
export const Auth = {
  login: (email, password) => api('/auth/login', { method: 'POST', body: { email, password } }),
  register: (data) => api('/auth/register', { method: 'POST', body: data }),
  me: () => api('/auth/me'),
  updateMe: (data) => api('/auth/me', { method: 'PATCH', body: data }),
  changePassword: (actual, nueva) => api('/auth/me/password', { method: 'POST', body: { actual, nueva } }),
  logout: () => api('/auth/logout', { method: 'POST' }),
};
// Fábrica CRUD para catálogos simples
const crud = (base) => ({
  list: (all = false) => api(`/${base}${all ? '?all=true' : ''}`),
  create: (data) => api(`/${base}`, { method: 'POST', body: data }),
  update: (id, data) => api(`/${base}/${id}`, { method: 'PATCH', body: data }),
  remove: (id) => api(`/${base}/${id}`, { method: 'DELETE' }),
});
export const Categorias = crud('categorias');
export const Reportes = { dashboard: () => api('/reportes/dashboard'), ventas: (from, to) => api(`/reportes/ventas${qs({ from, to })}`) };
export const Mensajes = {
  send: (data) => api('/mensajes', { method: 'POST', body: data }),
  list: (status) => api(`/mensajes${qs({ status })}`),
  stats: () => api('/mensajes/stats'),
  mark: (id, leido) => api(`/mensajes/${id}`, { method: 'PATCH', body: { leido } }),
  remove: (id) => api(`/mensajes/${id}`, { method: 'DELETE' }),
};
export const Uploads = { image: (file) => { const form = new FormData(); form.append('file', file); return api('/uploads', { method: 'POST', form }); } };
```
Convenciones: objeto exportado en **PascalCase plural en español** por recurso; métodos `list/get/create/update/remove` + verbos de dominio (`confirm`, `cancel`, `review`, `aprobar`, `rechazar`); filtros por objeto `params` → `qs(params)`; acciones de estado como `POST /recurso/:id/<verbo>`.

**SC (propuesta)**: `Auth`, `Categorias = crud('categorias')`, `Ingredientes = crud('ingredientes')`, `Mesas = crud('mesas')`, `MetodosPago = crud('metodos-pago')`, `CategoriasGasto = crud('categorias-gasto')`, `Platos { list, get, create, update, remove }`, `Productos`, `MenuDia { hoy, list, set }`, `Pedidos { list, get, create(body, idem), estado(id, estado), cobrar(id, body, idem), cancelar(id, motivo, idem) }`, `Facturas`, `Gastos`, `Cierres { abrir, cerrar(idem), list }`, `Empleados`, `Rrhh { asistencias, adelantos, pagos, … }`, `Recetas`, `Stock { movimientos, ajustar }`, `Reservas`, `Usuarios { list, create, update }`, `Mensajes`, `Reportes`, `Notificaciones`, `Uploads`. Los paths deben coincidir con la spec del backend NestJS.

### 4.6 Token → usuario provisional y sesión inicial (literal)
```js
function datosToken(token) {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch { return null; }
}
export function usuarioDelToken(token) {
  try {
    const p = datosToken(token);
    if (!p?.sub || (p.exp && p.exp * 1000 < Date.now())) return null;
    return { id: p.sub, email: p.email, nombre: p.nombre, rol: p.rol, scope: p.scope ?? [], operadorCodigo: p.operador ?? null, _provisional: true };
  } catch { return null; }
}
/** La sesión se valida en paralelo con la descarga del resto de la página. */
export const sesionInicial = tokenStore.get() ? api('/auth/me') : null;
sesionInicial?.catch(() => {});
```
Payload JWT esperado: `{ sub, email, nombre, rol, scope: string[], exp, cnf? }`. En SC: `rol` = rol principal (`administrador|cajero|mesero|cocinero|usuario`), `scope` = permisos derivados de `usuario_rol`.

**DPoP (`api/dpop.js`)**: llaves ECDSA P-256 no exportables en IndexedDB (`DB='descubre-ec-dpop'`, `STORE='llaves'`, `ID='navegador'`), `pruebaDpop(metodo, url, token?)` devuelve un JWT `typ: 'dpop+jwt', alg: 'ES256'` con `htm`, `htu` (sin query/hash), `iat`, `jti`, `ath` (SHA-256 del token). **Opcional para SC**: si el backend no implementa DPoP, eliminar `dpop.js` y dejar `ligado=false`/`conPrueba=false` (todo va con `Bearer`). La estructura de `api()` no cambia.

---

## 5. Contextos (`src/context/`)

### 5.1 `ToastContext.jsx` (literal)
- `const ToastCtx = createContext(null)`; `ICONS = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info }`.
- API: `const toast = useToast(); toast(message, type = 'info', { action: { label, onClick }, duration })`.
- Duración por defecto: `error` 7000 ms, resto 5000 ms. Máximo 4 visibles (`[...t.slice(-3), nuevo]`).
- Se pausa con hover/foco (tiempo restante mínimo 1500 ms). Los toasts **con acción no se cierran solos**.
- Markup:
```jsx
<div className="toasts" role="region" aria-label="Notificaciones">
  <div className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'} onMouseEnter… onMouseLeave… onFocus… onBlur…>
    <Icon size={20} aria-hidden="true" />
    <div className="grow">{t.message}</div>
    {t.action && <button className="toast-action" onClick={() => { t.action.onClick(); onDismiss(t.id); }}>{t.action.label}</button>}
    <button onClick={() => onDismiss(t.id)} aria-label="Cerrar notificación"><X size={18} aria-hidden="true" /></button>
  </div>
</div>
```

### 5.2 `AuthContext.jsx` (literal, adaptar roles)
```jsx
const AuthCtx = createContext(null);
export const ROL_LABEL = { ADMIN: 'Administrador', OPERADOR: 'Operador', CLIENTE: 'Viajero' };
// SC: export const ROL_LABEL = { administrador: 'Administrador', cajero: 'Cajero', mesero: 'Mesero', cocinero: 'Cocina', usuario: 'Cliente' };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.get() ? usuarioDelToken(tokenStore.get()) : null));
  const [loading, setLoading] = useState(() => !!tokenStore.get() && !usuarioDelToken(tokenStore.get()));
  const toast = useToast();

  const logout = useCallback((silent = false) => {
    if (tokenStore.get() && !silent) Auth.logout().catch(() => {});
    tokenStore.set(null);
    setUser(null);
    if (!silent) toast('Cerraste sesión. ¡Hasta pronto!', 'info');
  }, [toast]);

  useEffect(() => {                               // restaurar sesión
    if (!tokenStore.get()) return;
    (sesionInicial ?? Auth.me()).then(setUser)
      .catch(() => { tokenStore.set(null); setUser(null); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {                               // 401 global
    const onExpired = () => {
      if (!tokenStore.get()) return;
      logout(true);
      toast('Tu sesión expiró. Vuelve a iniciar sesión para continuar.', 'warning');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [logout, toast]);

  const applySession = (res) => { tokenStore.set(res.access_token); setUser(res.user); return res.user; };

  const value = useMemo(() => ({
    user,                      // { id, email, nombre, rol, scope[], …, _provisional? }
    loading,
    isAuth: !!user,
    isStaff: user?.rol === 'ADMIN' || user?.rol === 'OPERADOR',   // SC: rol !== 'usuario'
    isAdmin: user?.rol === 'ADMIN',                              // SC: rol === 'administrador'
    hasScope: (s) => !!user?.scope?.includes(s),
    login: async (email, password) => applySession(await Auth.login(email, password)),
    register: async (data) => applySession(await Auth.register(data)),
    loginGoogle: async (accessToken) => applySession(await Auth.google(accessToken)),
    refresh: async () => setUser(await Auth.me()),
    logout,
  }), [user, loading, logout]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);
```
Respuesta de login/register esperada: `{ access_token, user }`. `user._provisional` indica que viene solo del JWT (p. ej. `Profile` espera al perfil completo antes de pintar el formulario).

**Scopes en DescubreEC**: `attractions:read`, `attractions:book`, `attractions:cancel`, `attractions:manage`, `attractions:write`, `admin:full`. **SC (propuesta, alinear con backend)**: `menu:read`, `pedidos:create`, `pedidos:manage` (mesero/cajero), `caja:operate` (cajero), `cocina:view` (cocinero), `catalogo:write`, `rrhh:manage`, `reportes:read`, `admin:full`.

### 5.3 `FavoritesContext.jsx` (patrón para CartContext)
- Claves `sessionStorage`: `dec_favoritos`, `dec_recientes` (SC: `syc_carrito`, `syc_recientes`). Helpers `read(k)`/`write(k, v)` con try/catch (vacío → `removeItem`). Borra versiones antiguas en `localStorage`.
- `recentStore = { list(), push(id) }` (máx 8).
- Provider: `ids` en estado; con sesión sincroniza con `/favoritos` (sube los locales, limpia la pestaña); sin sesión vive en la pestaña.
- `toggle(id, name)`: actualización optimista + toast `success` «Guardaste…» o `info` «Quitaste…» con acción `{ label: 'Deshacer', onClick }`.
- Valor: `{ ids, has: (id) => boolean, toggle }`; hook `useFavorites()`.
- **CartContext SC**: `{ items: [{ platoId, nombre, precio, cantidad, opciones, exclusiones, nota }], count, total, add(item), update(key, patch), remove(key) /* toast con Deshacer */, clear() }`, persistido en `sessionStorage` igual.

### 5.4 `AdminCtx` (en AdminLayout.jsx)
`const AdminCtx = createContext(null); export const useAdmin = () => useContext(AdminCtx);` Valor `{ counts, refreshCounts }`. Los módulos llaman `refreshCounts()` tras una acción que cambia un badge del sidebar.

---

## 6. `src/components/ui.jsx` — API EXACTA

Todo en un solo archivo. Importa: `createContext, useCallback, useContext, useEffect, useId, useRef, useState` (react), `createPortal` (react-dom), `Link` (router), lucide `AlertCircle, AlertTriangle, CheckCircle2, ChevronRight, Info, Minus, Plus, Star, X, XCircle`, y `STATUS` de `utils/format`.

### 6.1 Hooks
| Export | Firma | Comportamiento |
|---|---|---|
| `usePageTitle(title)` | `(string\|null) => void` | `document.title = title ? \`${title} · Descubre EC\` : 'Descubre EC · Tours…'` → SC: `\`${title} · Sal y Canela\`` |
| `useDebounce(value, ms = 350)` | `=> value` | setTimeout clásico |
| `useAsync(fn, deps = [])` | `=> { loading, error, data, reload(), setData(d \| fn) }` | ver código |
| `useFocusTrap(ref, active, onClose)` | `=> void` | pila de modales, foco inicial, Tab cíclico, Esc, restaura foco y `body.overflow` |
| `useConfirm()` | `=> confirm(opts) => Promise<boolean>` | requiere `ConfirmProvider` |

```jsx
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fnRef.current()
      .then((data) => alive && setState({ loading: false, error: null, data }))
      .catch((error) => alive && setState({ loading: false, error, data: null }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

const modalStack = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
export function useFocusTrap(ref, active, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    const token = {};
    modalStack.push(token);
    const previous = document.activeElement;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => {
      const el = ref.current;
      (el?.querySelector('[data-autofocus]') ?? el?.querySelector(`.modal-body :is(${FOCUSABLE})`) ?? el?.querySelector(FOCUSABLE))?.focus();
    }, 30);
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current?.(); }
      if (e.key === 'Tab' && ref.current) {
        const els = [...ref.current.querySelectorAll(FOCUSABLE)];
        if (!els.length) return;
        const [f, l] = [els[0], els[els.length - 1]];
        if (!ref.current.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? l : f).focus(); return; }
        if (e.shiftKey && document.activeElement === f) { e.preventDefault(); l.focus(); }
        else if (!e.shiftKey && document.activeElement === l) { e.preventDefault(); f.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      const i = modalStack.indexOf(token);
      if (i >= 0) modalStack.splice(i, 1);
      try { if (previous?.isConnected) previous.focus?.(); }
      finally { if (!modalStack.length) document.body.style.overflow = ''; }
    };
  }, [active, ref]);
}
```

### 6.2 Componentes (props y markup exactos)

**`Drawer({ open, onClose, label, id, className = '', side = 'right', children })`** — portal en `body`; `null` si `!open`.
```jsx
<div className={`drawer-backdrop ${className}`} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
  <div ref={ref} id={id} className={`drawer drawer-${side}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
</div>
```

**`Modal({ open, onClose, title, description, children, footer, size = '', closeOnBackdrop = true })`** — portal en `body`; `size` ∈ `'' | 'modal-lg' | 'modal-xl'`. Añade la clase `adm-modal` al backdrop si existe `.adm-layout` en el DOM (para heredar variables del panel).
```jsx
<div className={`modal-backdrop ${document.querySelector('.adm-layout') ? 'adm-modal' : ''}`}
     onMouseDown={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose?.()}>
  <div ref={ref} className={`modal ${size}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined}>
    <div className="modal-head">
      <div>
        <h2 id={titleId}>{title}</h2>
        {description && <p id={descId} className="muted small">{description}</p>}
      </div>
      <button className="icon-btn sm" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
    </div>
    <div className="modal-body">{children}</div>
    {footer && <div className="modal-foot">{footer}</div>}
  </div>
</div>
```
Patrón de uso con formulario: el `<form id="x-form">` va en `children` y el botón de guardar en `footer` con `form="x-form"`:
```jsx
<Modal open onClose={onClose} title="Editar categoría"
  footer={<><button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" form="cat-form" disabled={saving}>{saving && <Spinner />} Guardar</button></>}>
  <form id="cat-form" onSubmit={save} className="stack" noValidate>…</form>
</Modal>
```

**`ConfirmProvider({ children })` + `useConfirm()`** — `const ok = await confirm({ title, message, confirmText = 'Confirmar', cancelText = 'Cancelar', danger })`. Renderiza un `Modal` con footer `[btn Cancelar][btn btn-danger|btn-primary data-autofocus]`; cuerpo `<div className="row" style={{alignItems:'flex-start',flexWrap:'nowrap'}}>{danger && <AlertTriangle size={24} color="var(--danger)" …/>}<div>{message}</div></div>`.

**`Stars({ value = 0, size = 16, label = true })`** → `<span className="stars" role="img" aria-label="4.5 de 5 estrellas">` 5× `<Star fill="currentColor" strokeWidth={0} className={i<=full?'':'off'} />`.

**`RatingInline({ ratings, showCount = true })`** → sin reseñas: `<span className="badge badge-primary">Nuevo</span>`; si no `<span className="rating-inline"><Star fill="var(--cta)"…/><strong>4.8</strong><span className="muted">(12)</span><span className="sr-only">de 5, 12 reseñas</span></span>`.

**`StatusBadge({ status })`** → `STATUS[status] = { label, tone }`; ícono `CheckCircle2` (success) / `AlertCircle` (warning) / `XCircle` (otro): `<span className={`badge badge-${tone}`}><Icon size={13}/> {label}</span>`. **SC**: definir `STATUS` en `utils/format.js` para los estados de `pedidos` (p. ej. `pendiente: warning`, `en_preparacion: info`, `listo: success`, `entregado: success`, `pagado: success`, `cancelado: danger`) — usar los valores reales del CHECK de la tabla.

**`Spinner({ label })`** → sin label: `<span className="spinner" aria-hidden="true" />` (decorativo dentro de botones); con label: `<span className="spinner-wrap" role="status"><span className="spinner" aria-hidden="true"/><span>{label}</span></span>`.

**`EmptyState({ icon: Icon = Info, title, children, action })`** → `<div className="empty"><div className="empty-icon"><Icon size={28}/></div><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>`.

**`ErrorState({ error, onRetry })`** → `EmptyState` con `AlertTriangle`, título «No pudimos cargar esta información», texto `error?.message`, acción `<button className="btn btn-primary">Reintentar</button>`.

**`Alert({ tone = 'info', title, children, icon })`** — `tone ∈ info|success|warning|danger`; `role="alert"` para danger/warning, `role="status"` para el resto: `<div className={`alert alert-${tone}`}><Icon size={20}/><div>{title && <div className="alert-title">{title}</div>}{children}</div></div>`.

**`Field({ label, required, hint, error, children, className = '', id })`** — `children` puede ser **función render-prop** que recibe props a esparcir en el control:
```jsx
export function Field({ label, required, hint, error, children, className = '', id: idProp }) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const showHint = hint && !error;
  const child = typeof children === 'function'
    ? children({
        id,
        required: required || undefined,
        'aria-required': required || undefined,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [showHint && hintId, error && errId].filter(Boolean).join(' ') || undefined,
      })
    : children;
  return (
    <div className={`field ${className}`}>
      {label && (<label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true">*</span>}</label>)}
      {child}
      {showHint && <span id={hintId} className="hint">{hint}</span>}
      {error && (<span id={errId} className="error-text" role="alert"><AlertCircle size={15} aria-hidden="true" /> {error}</span>)}
    </div>
  );
}
```
Uso: `<Field label="Nombre" required error={err.nombre} hint="…">{(p) => <input {...p} className="input" value=… onChange=… />}</Field>`. Los formularios usan `noValidate` y validan con `utils/validation.js`.

**`RequiredLegend`** (constante-componente):
```jsx
export const RequiredLegend = () => (
  <p className="hint req-legend">
    Los campos marcados con <span className="req" aria-hidden="true">*</span><span className="sr-only">asterisco</span> son obligatorios.
  </p>
);
```

**`Segmented({ options: [{value,label}], value, onChange, label, className = '' })`** → `<div className="segmented" role="group" aria-label={label}>` con `<button type="button" aria-pressed={value===o.value}>`.

**`Breadcrumbs({ items: [{ label, to? }] })`** → `<nav className="breadcrumbs" aria-label="Ruta de navegación"><ol><li>{i>0 && <ChevronRight size={14}/>}{link o <span aria-current="page">}</li></ol></nav>`.

**`Qty({ value, onChange, min = 0, max = 99, label })`** → `<div className="qty" role="group" aria-label={label}><button aria-label={`Quitar ${label}`}><Minus/></button><output aria-live="polite">{value}</output><button aria-label={`Agregar ${label}`}><Plus/></button></div>` (botones `disabled` en los límites). **SC**: usar en el carrito y en caja.

**`Switch({ checked, onChange, label, disabled, ariaLabel })`** → `<label className="switch"><input type="checkbox" role="switch" checked onChange={(e)=>onChange(e.target.checked)} aria-label={ariaLabel}/><span className="track" aria-hidden="true"/>{label && <span>{label}</span>}</label>`.

**`CardSkeleton()`** → `<div className="a-card a-card-skel" aria-hidden="true"><div className="a-card-img skeleton" style={{borderRadius:0}}/><div className="a-card-body"><div className="skeleton line" style={{width:'40%'}}/>… 90% … 70% … <div className="skeleton line" style={{width:'35%',height:22,marginTop:14}}/></div></div>`.

---

## 7. Componentes públicos

### 7.1 `PublicLayout.jsx`
Exporta `BrandMark`, `Header`, `Footer` y `default PublicLayout`.

- **`BrandMark({ size = 20 })`**: `<span className="brand-mark" aria-hidden="true"><Mountain size={size} color="#fff" strokeWidth={2.4} /></span>`. SC: cambiar ícono (`ChefHat` o `UtensilsCrossed` de lucide) y opcionalmente el texto de marca en `--font-brand` (Dancing Script).
- **`NAV`** público: `[{ to, label, icon, end? }]` (Inicio `/` end, Explorar, Destinos, Para empresas, Ayuda, Contacto). SC: Inicio, Menú, Reservar mesa, Ayuda, Contacto.
- **`Header()`**:
```jsx
<header className="site-header">
  <div className="container header-inner">
    <Link to="/" className="brand" aria-label="Descubre EC, ir al inicio"><BrandMark /><span>Descubre<b>EC</b></span></Link>
    <nav className="main-nav" aria-label="Principal">
      {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>{n.label}</NavLink>)}
    </nav>
    <div className="header-actions">
      <Link to="/favoritos" className="icon-btn hide-xs" style={{ position: 'relative' }} aria-label={`Favoritos (${ids.length})`} data-tip="Favoritos">
        <Heart size={20} />{ids.length > 0 && <span className="fav-count" aria-hidden="true">{ids.length}</span>}
      </Link>
      {isAuth ? (<>{isStaff && <Link to="/admin" className="btn btn-sm btn-primary hide-mobile"><LayoutDashboard size={16} /> Panel</Link>}<UserMenu /></>)
              : (<Link to="/ingresar" state={{ from: pathname }} className="btn btn-sm btn-cta" aria-label="Ingresar"><LogIn size={16} aria-hidden="true" /> <span className="hide-xs">Ingresar</span></Link>)}
      <button className="icon-btn menu-toggle" onClick={() => setMobile(true)} aria-label="Abrir menú" aria-expanded={mobile} aria-controls="menu-movil" aria-haspopup="dialog"><Menu size={22} aria-hidden="true" /></button>
    </div>
  </div>
  <Drawer open={mobile} onClose={() => setMobile(false)} label="Menú" id="menu-movil" className="mobile-nav">
    <div className="row-between" style={{ marginBottom: 10 }}>
      <span className="brand"><BrandMark /> Descubre<b>EC</b></span>
      <button className="icon-btn" onClick={() => setMobile(false)} aria-label="Cerrar menú"><X size={22} aria-hidden="true" /></button>
    </div>
    <nav aria-label="Menú móvil" className="mobile-nav-links">
      {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className="nav-link"><n.icon size={20} aria-hidden="true" /> {n.label}</NavLink>)}
      {/* + Favoritos, Mis reservas (isAuth), Panel (isStaff) */}
    </nav>
  </Drawer>
</header>
```
`useEffect(() => setMobile(false), [pathname])`. SC: el ícono `Heart`+`fav-count` pasa a `ShoppingBag`+contador del carrito (misma clase `fav-count`).

- **`UserMenu()`** (patrón *disclosure*, no `role=menu`): `<div className="dropdown" ref>`; botón `.user-btn` con `aria-expanded`, `aria-controls={panelId}`, `aria-label={`Cuenta de ${user.nombre}`}`, contenido `<span className="avatar">{initials(user.nombre)}</span><span className="hide-mobile" style={{fontWeight:600}}>{primer nombre}</span>`. Panel `.dropdown-menu#panelId` con `.dropdown-head` (`<strong>nombre</strong><span className="muted small">email · ROL_LABEL</span>`), `<hr/>`, `<ul className="dropdown-list">` de `<li><Link>` con ícono 18 (Panel si staff, Mis reservas, Favoritos, Mi perfil), `<hr/>`, botón «Cerrar sesión» (`logout(); navigate('/')`). Cierra con: mousedown fuera, `Escape` (devuelve foco al botón), `focusin` fuera, clic en cualquier enlace.
- **`Footer()`**: `<footer className="site-footer"><div className="container"><div className="footer-grid">` 4 columnas: (1) marca + párrafo `maxWidth: 320, fontSize: .93rem`; (2–4) `<h4>` + `<ul>` de enlaces. Luego `.footer-bottom` con `© {año} …` y créditos.
- **`PublicLayout()`**:
```jsx
<div className="site-shell">
  <a href="#main" className="skip-link">Saltar al contenido</a>
  <Header />
  <main ref={mainRef} id="main" tabIndex={-1} className="site-main">
    <Suspense fallback={<div className="container" style={{ padding: '60px 0', textAlign: 'center' }}><Spinner label="Cargando…" /></div>}>
      <Outlet />
    </Suspense>
  </main>
  <Footer />
</div>
```
Al cambiar `pathname`: `window.scrollTo(0,0)` y, salvo en la carga inicial (`first` ref), `mainRef.current.focus({ preventScroll: true })`.

### 7.2 `AuthForms.jsx`
- **`PasswordInput({ value, onChange, autoComplete, ...p })`**: `.input-icon` con `<Lock size={18}/>`, `<input className="input" type={show?'text':'password'} maxLength={LIMITES.password} style={{paddingRight:48}}/>` y `<button type="button" className="icon-btn sm" aria-label="Mostrar/Ocultar contraseña" aria-pressed={show}>` (`Eye`/`EyeOff`).
- **`GoogleButton({ texto = 'Continuar con Google' })`**: `btn btn-google btn-lg btn-block` con SVG de Google 20×20 inline; luego `{error && <Alert tone="warning">}` y `<div className="auth-sep" role="separator"><span>o con tu correo</span></div>`. **SC**: la memoria del proyecto indica que Google OAuth es costo-beneficio negativo → omitir `GoogleButton` y `utils/google.js` (mantener solo si el backend lo soporta).
- **`LoginForm({ onSuccess, showDemo = true })`**: estado `{ email, password }`, `errors`, `error` (global), `sending`. Validación previa: `correo(form.email)` y contraseña no vacía. Llama `login()`, toast `¡Hola, {primer nombre}!` success, `onSuccess(u)`. Error → `<Alert tone="danger">{err.message}</Alert>`. Markup: `<form className="stack" noValidate>` → `RequiredLegend` → Alert → `Field` correo (`.input-icon` + `Mail` + `type="email" autoComplete="email" onChange=mascaraCorreo`) → `Field` contraseña (`PasswordInput autoComplete="current-password"`) → `<button className="btn btn-primary btn-lg btn-block">{sending && <Spinner/>} Iniciar sesión</button>` → `<details className="demo-box"><summary>Cuentas de prueba</summary><button type="button">…</button></details>` (rellena correo y enfoca la contraseña; nunca publicar contraseñas de staff).
  - SC: el login actual es por `usu_usuario` o email; si el backend acepta ambos, la etiqueta es «Usuario o correo» y no se aplica `mascaraCorreo`.
- **`RegisterForm({ onSuccess })`**: campos `nombre`, `apellido` (`soloNombre`), `email` (validación en vivo), `telefono` (`soloDigitos`, `telefono(..., {requerido:true})`), `password` con checklist `<ul className="pw-rules">` (`li.ok` + `Check`/`X` 14 + sr-only «(cumplido)/(pendiente)»), checkbox `terms` (`label.check`). Patrón de validación: `validar(k, f)` por campo, `cambiar(k, mascara, enVivo)` revalida si ya hay error, `alSalir(k)` valida en blur; submit con `limpiar({...})`. Errores del servidor: `setErrors(err.fieldErrors)`.
- Página `Login`/`Register` (en MiscPages): `AuthLayout({ title, subtitle, children, footer })` →
```jsx
<div className="auth-page">
  <div className="auth-visual">
    <img className="auth-visual-img" src={AUTH_BG.w960} srcSet={AUTH_BG.srcSet} sizes="50vw" alt="" loading="lazy" decoding="async" />
    <div><h2>Tu próxima aventura empieza aquí</h2><p>…</p></div>
  </div>
  <div className="auth-form-wrap"><div className="auth-form"><h1>{title}</h1><p className="muted">{subtitle}</p>{children}<p className="center small" style={{ marginTop: 20 }}>{footer}</p></div></div>
</div>
```
SC: foto del local/platos para `auth-visual` (generar `auth-960.webp`, `auth-1440.webp`).

### 7.3 `AttractionCard.jsx` (→ `PlatoCard.jsx`)
Exporta `FALLBACK_IMG` (SVG data-URI gris arena 4:3 — re-mapear colores `%23ebe4d8`/`%23d3c8b6` a crema SC `%23F4E8D6`/`%23E0C9B0`), `onImgError(e)` (primero quita `srcset/sizes`, luego pone `FALLBACK_IMG`) y `default AttractionCard({ a, query = '' })`:
```jsx
<article className="a-card">
  <div className="a-card-img">
    <img {...fotoProps(url ?? FALLBACK_IMG, SIZES.tarjeta)} alt="" loading="lazy" decoding="async" width="400" height="300" onError={onImgError} />
    <div className="a-card-badges">{badges → <span className={`badge ${…}`}>…</span>}</div>
  </div>
  <button className="fav-btn" aria-pressed={saved} aria-label={saved ? `Quitar ${a.name} de favoritos` : `Guardar ${a.name} en favoritos`} onClick={() => fav.toggle(a.id, a.name)}><Heart size={20} /></button>
  <div className="a-card-body">
    <span className="a-card-loc"><MapPin size={13} aria-hidden="true" /> {destino}</span>
    <h3 className="a-card-title"><Link to={`/atraccion/${a.id}${query}`} className="a-card-link" aria-label={a.name} />{a.name}</h3>
    <div className="a-card-meta"><span><Clock size={14}/> {duración}</span>{a.free_cancellation && <span className="ok"><CheckCircle2 size={14}/> Cancelación gratis</span>}</div>
    <div className="a-card-foot">
      <RatingInline ratings={a.ratings} />
      <div style={{ textAlign: 'right' }}><div className="price-from">Desde</div><div className="price">{fmtMoney(precio, { compact: true })} <small>/ persona</small></div></div>
    </div>
  </div>
</article>
```
Patrón clave: **tarjeta entera clicable** con `<Link className="a-card-link">` absoluto (`inset:0; z-index:1`) dentro del título, y botones secundarios con `z-index:2` encima. SC `PlatoCard`: `a-card-loc` = categoría (ícono de la categoría), meta = tiempo de preparación / «Vegetariano», foot = precio y botón «Agregar» (`btn btn-sm btn-cta`, `position: relative; z-index: 2`) en lugar de `RatingInline`; `fav-btn` puede quitarse o servir para «favorito».

### 7.4 `SearchBar.jsx`
`<form className="searchbar" role="search" aria-label="Buscar experiencias">` en grid de 4 columnas: `.sb-field` (label `#sb-q` con ícono 14 en mayúsculas + `<input id="sb-q" className="sb-input" list="sb-destinos" maxLength={LIMITES.busqueda}>` + `<datalist>`), `.sb-field` fecha (`type="date"`, `min=todayEc()`, error `#sb-fecha-err`), `.sb-field` personas (`.sb-people` + `Qty`), `<button className="btn btn-cta btn-lg" type="submit"><Search size={20}/> Buscar</button>`. Submit → `navigate('/explorar?' + URLSearchParams)`. El id `sb-q` es el destino del atajo `/`. SC: `q` (plato) + categoría (select) + botón; navega a `/menu?q=…&categoria=…`.

---

## 8. Panel de administración

### 8.1 `admin/AdminLayout.jsx`
- **Importa `'../styles/admin.css'`** (única entrada de esa hoja).
- `export const NAV = [{ group, items: [{ to, end?, label, labelOperador?, icon, scope, badge? }] }]`. Grupos en MAYÚSCULAS: `GENERAL`, `CATÁLOGO`, `OPERACIÓN`, `PERSONAS`, `ANÁLISIS`, `INTEGRACIÓN`. `badge` es la clave dentro de `counts`.
- **SC (propuesta)**:
```js
export const NAV = [
  { group: 'GENERAL', items: [{ to: '/admin', end: true, label: 'Dashboard', icon: LayoutGrid, scope: 'reportes:read' }] },
  { group: 'OPERACIÓN', items: [
    { to: '/admin/caja', label: 'Caja', icon: Wallet, scope: 'caja:operate' },
    { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList, scope: 'pedidos:manage', badge: 'pendientes' },
    { to: '/admin/cocina', label: 'Cocina', icon: ChefHat, scope: 'cocina:view', badge: 'enCocina' },
    { to: '/admin/reservas', label: 'Reservas de mesa', icon: CalendarClock, scope: 'pedidos:manage', badge: 'reservas' },
    { to: '/admin/cierres', label: 'Cierres de caja', icon: Lock, scope: 'caja:operate' },
  ] },
  { group: 'CATÁLOGO', items: [
    { to: '/admin/productos', label: 'Platos y productos', icon: UtensilsCrossed, scope: 'catalogo:write' },
    { to: '/admin/menu-dia', label: 'Menú del día', icon: CalendarDays, scope: 'catalogo:write' },
    { to: '/admin/categorias', label: 'Categorías', icon: Shapes, scope: 'admin:full' },
    { to: '/admin/ingredientes', label: 'Ingredientes', icon: Carrot, scope: 'catalogo:write' },
    { to: '/admin/stock', label: 'Stock', icon: Package, scope: 'catalogo:write', badge: 'stockBajo' },
    { to: '/admin/recetas', label: 'Recetas', icon: BookOpen, scope: 'catalogo:write' },
    { to: '/admin/mesas', label: 'Mesas', icon: Armchair, scope: 'admin:full' },
  ] },
  { group: 'PERSONAS', items: [
    { to: '/admin/clientes', label: 'Clientes', icon: Users, scope: 'admin:full' },
    { to: '/admin/usuarios', label: 'Usuarios y roles', icon: UserCog, scope: 'admin:full' },
    { to: '/admin/empleados', label: 'Empleados', icon: IdCard, scope: 'rrhh:manage' },
    { to: '/admin/rrhh', label: 'Nómina y asistencia', icon: Banknote, scope: 'rrhh:manage' },
  ] },
  { group: 'ANÁLISIS', items: [
    { to: '/admin/reportes', label: 'Reportes', icon: BarChart3, scope: 'reportes:read' },
    { to: '/admin/gastos', label: 'Gastos', icon: Receipt, scope: 'caja:operate' },
    { to: '/admin/mensajes', label: 'Mensajes', icon: Mail, scope: 'admin:full', badge: 'unread' },
  ] },
];
```
- `ChangePasswordModal({ onClose })`: `Modal` «Cambiar contraseña» con `form#pw-form` (`RequiredLegend`, Field actual `current-password`, Field nueva `new-password` + hint), valida `password()` y que sea distinta; `Auth.changePassword`; toast success.
- Estado del layout: `open` (sidebar móvil), `pwOpen`, `counts` (`{ pending: 0, unread: 0, … }`), `esAdmin = hasScope('admin:full')`, `etiqueta(i) = !esAdmin && i.labelOperador ? i.labelOperador : i.label`.
- `refreshCounts` (useCallback dependiente de `user`): pide cada contador **solo si tiene el scope** y hace `setCounts((c) => ({ ...c, clave: n }))` con `.catch(() => {})`.
- Efectos:
  1. `refreshCounts()` al montar.
  2. Al cambiar `pathname`: `setOpen(false)`; `.adm-content` → `scrollTop = 0` y `focus({ preventScroll: true })`.
  3. `useFocusTrap(sidebarRef, open, cerrarMenu)` + al abrir, foco en `#adm-sidebar .adm-nav-item.active` (o el primero) tras 40 ms.
  4. `document.title = \`${etiqueta(current)} · Panel Descubre EC\`` → SC `· Panel Sal y Canela`.
- `nav = NAV.map(g => ({...g, items: g.items.filter(i => hasScope(i.scope))})).filter(g => g.items.length)`; `current = NAV.flatMap(g => g.items).find(i => i.end ? pathname === i.to : pathname.startsWith(i.to)) ?? NAV[0].items[0]`.
- Markup (literal):
```jsx
<AdminCtx.Provider value={{ counts, refreshCounts }}>
  <a href="#adm-content" className="skip-link">Saltar al contenido</a>
  <div className="adm-layout">
    <aside ref={sidebarRef} className={`adm-sidebar ${open ? 'open' : ''}`} id="adm-sidebar" aria-label="Navegación del panel"
           {...(open ? { role: 'dialog', 'aria-modal': 'true' } : {})}>
      <button type="button" className="icon-btn adm-close" onClick={cerrarMenu} aria-label="Cerrar menú"><X size={20} aria-hidden="true" /></button>
      <Link to="/admin" className="adm-brand">
        <span className="brand-mark" aria-hidden="true"><Mountain size={20} color="#1c1917" strokeWidth={2.4} /></span>
        <span><span className="adm-brand-name">Descubre EC</span><span className="adm-brand-sub">Panel {ROL_LABEL[user.rol]}</span></span>
      </Link>
      <nav className="adm-nav">
        {nav.map((g) => (
          <div key={g.group} className="adm-nav-group">
            <span className="adm-nav-label">{g.group}</span>
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `adm-nav-item ${isActive ? 'active' : ''}`}>
                <i.icon size={18} aria-hidden="true" />
                {etiqueta(i)}
                {i.badge && counts[i.badge] > 0 && <span className="adm-nav-badge" aria-label={`${counts[i.badge]} pendientes`}>{counts[i.badge]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="adm-sidebar-foot">
        <div className="adm-user">
          <span className="avatar" aria-hidden="true">{initials(user.nombre)}</span>
          <div style={{ minWidth: 0 }}><span className="adm-user-name">{user.nombre}</span><span className="adm-user-rol">{ROL_LABEL[user.rol]}</span></div>
          <button className="icon-btn" onClick={() => setPwOpen(true)} aria-label="Cambiar contraseña" data-tip="Cambiar contraseña"><KeyRound size={16} /></button>
        </div>
        <div className="adm-side-links">
          <Link to="/" className="adm-side-btn"><Home size={16} aria-hidden="true" /> Ir al sitio (Inicio)</Link>
          <button className="adm-side-btn logout" onClick={() => { logout(); navigate('/'); }}><LogOut size={16} aria-hidden="true" /> Cerrar sesión</button>
        </div>
      </div>
    </aside>
    <button type="button" className={`adm-overlay ${open ? 'open' : ''}`} onClick={cerrarMenu} aria-label="Cerrar menú" tabIndex={-1} />
    <div className="adm-main">
      <header className="adm-topbar">
        <button ref={toggleRef} className="icon-btn adm-menu-toggle" onClick={() => setOpen(true)} aria-label="Abrir menú" aria-expanded={open} aria-controls="adm-sidebar"><Menu size={22} aria-hidden="true" /></button>
        <h1>{etiqueta(current)}</h1>
        <div className="adm-topbar-right">
          <span className="muted small hide-mobile">Atajo <span className="kbd">/</span> buscar</span>
          <span className="adm-topbar-user hide-mobile">{user.nombre.split(' ')[0]} · {ROL_LABEL[user.rol]}</span>
          <Link to="/" className="icon-btn" aria-label="Ir al sitio público" data-tip="Ver sitio"><ExternalLink size={19} /></Link>
        </div>
      </header>
      <main className="adm-content" id="adm-content" tabIndex={-1}><Outlet /></main>
    </div>
  </div>
  {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
</AdminCtx.Provider>
```
El `<h1>` de la página es el título del topbar; cada módulo usa `<h2>` en `adm-module-head`.

### 8.2 Patrón común de un módulo admin (plantilla obligatoria)
```jsx
export default function PedidosAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const { refreshCounts } = useAdmin();
  const [tab, setTab] = useState('activos');
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 350);
  const [rows, setRows] = useState(null);       // null = cargando
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);       // id de la fila con acción en curso
  const [detail, setDetail] = useState(null);   // fila abierta en modal
  const query = useMemo(() => ({ ...filtros }), [tab, dq]);
  const load = () => { setError(null); setRows(null); Pedidos.list(query).then(setRows).catch(setError); };
  useEffect(load, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const accion = async (r) => {
    const ok = await confirm({ title: '…', message: <>… <strong>…</strong></>, confirmText: 'Sí, …' });
    if (!ok) return;
    setBusy(r.id);
    try { const u = await Pedidos.x(r.id, newIdempotencyKey()); /* reemplazar fila */ refreshCounts(); toast('…', 'success'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  const doExport = () => exportXlsx(`pedidos-${tab}.xlsx`, [{ name: 'Pedidos', rows: rows.map((r) => ({ Código: r.id, … })) }]);

  return (
    <>
      <div className="adm-module-head">
        <div><h2>Pedidos</h2><p>{rows ? `${rows.length} pedido(s) · ${fmtMoney(total)}` : 'Cargando…'}</p></div>
        <div className="row">
          <button className="btn" onClick={load}><RefreshCw size={16} /> Refrescar</button>
          <button className="btn" onClick={doExport} disabled={!rows?.length}><Download size={16} /> Exportar Excel</button>
        </div>
      </div>
      <div className="tabs" role="group" aria-label="Filtrar por estado" style={{ marginBottom: 16 }}>
        {TABS.map(([k, l]) => <button key={k} type="button" className="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" maxLength={120} placeholder="Código, cliente…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar pedidos" data-shortcut-search />
        </div>
        <select className="select" aria-label="…" style={{ maxWidth: 280 }}>…</select>
        <div className="date-nav" role="group" aria-label="Filtrar por día">
          <button className="icon-btn sm" aria-label="Día anterior"><ChevronLeft size={18} /></button>
          <span>{día}</span>
          <button className="icon-btn sm" aria-label="Día siguiente"><ChevronRight size={18} /></button>
        </div>
      </div>
      {error ? <ErrorState error={error} onRetry={load} />
        : !rows ? <div className="skeleton" style={{ height: 320 }} />
        : rows.length === 0 ? <EmptyState icon={ClipboardList} title="No hay pedidos con estos filtros">Prueba con otra pestaña…</EmptyState>
        : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabla desplazable">
          <table className="table">
            <caption className="sr-only">Pedidos</caption>
            <thead><tr><th scope="col">Código</th>…<th scope="col" className="num">Total</th><th scope="col">Estado</th><th scope="col" className="num">Acciones</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><code>{r.id}</code></td>
                  <td className="nowrap"><strong>{fecha}</strong><div className="muted tiny">{hora}</div></td>
                  <td className="num">{fmtMoney(r.total)}</td>
                  <td><StatusBadge status={r.estado} /></td>
                  <td><div className="actions">
                    <button className="icon-btn sm" onClick={() => setDetail(r)} aria-label={`Ver ${r.id}`} data-tip="Ver detalle"><Eye size={17} /></button>
                    <button className="icon-btn sm" style={{ color: 'var(--success)' }} disabled={busy === r.id} aria-label="…" data-tip="…">{busy === r.id ? <Spinner /> : <CheckCircle2 size={17} />}</button>
                    <button className="icon-btn sm" style={{ color: 'var(--danger)' }} aria-label="…" data-tip="Cancelar"><XCircle size={17} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {detail && <DetalleModal r={detail} onClose={() => setDetail(null)} />}
    </>
  );
}
```
Reglas del patrón:
1. Cabecera `adm-module-head` (título `h2` + `p` con resumen en vivo) y a la derecha acciones (`.row`): Refrescar, Exportar Excel, o «+ Nuevo» `btn btn-primary`.
2. Filtros de estado con `.tabs` (`button.tab[aria-pressed]`) o `.segmented` (`role="group"` + `aria-pressed`). **Nunca `role="tab"`.**
3. Barra `adm-toolbar`: búsqueda `.input-icon` con `data-shortcut-search`, `select.select`, `date-nav`, botones `btn-ghost btn-sm` («Hoy», «Quitar fecha»).
4. Estados de carga: `ErrorState` → `skeleton` → `EmptyState` → contenido. Con `useAsync` en módulos simples (`const { data, loading, error, reload, setData } = useAsync(() => X.list(true), [])`).
5. Tablas: `div.table-wrap[tabIndex=0][role=region][aria-label="Tabla desplazable"] > table.table > caption.sr-only`, `th scope="col"`, números con `className="num"`, acciones en `div.actions` con `icon-btn sm` + `aria-label` + `data-tip`.
6. Toda acción destructiva o de dinero pasa por `useConfirm()` (con `danger: true` si elimina). Resultado → `toast(…, 'success'|'error')`. Actualización local de filas (no recargar todo) + `refreshCounts()` si afecta badges.
7. Errores de formulario: `setErr({ ...e.fieldErrors, api: e.message })` y `{err.api && <Alert tone="danger">}` en el modal.
8. Alta rápida en catálogos: `form.inline-form` encima de la tabla (campos `Field` + `btn btn-primary` «Crear …»). Edición en `Modal`.
9. Catálogo visual (platos): agrupar por categoría con `section.adm-group > div.adm-group-title (+ span.adm-group-count) > div.adm-card-grid > article.adm-card` con overlay de acciones (`adm-card-overlay` + `adm-ov-btn edit|ghost|del`), estado `tapped` para táctil (`onClick` alterna, `onMouseLeave` lo quita, overlay con `stopPropagation`) y nota `p.adm-card-hint` «Pasa el mouse sobre una tarjeta (o tócala en el celular) para ver sus acciones.». Inactivos: clase `inactive`.
10. Interruptores activo/visible en tabla: `<Switch checked={c.activa} onChange={() => toggle(c, 'activa')} ariaLabel={`Categoría ${c.nombre} visible`} />` con hook `useCatalogActions(api, setData, noun)` → `{ toggle, remove }`.
11. Paginación simple: `div.row` centrado con «Anterior» / «Página X de Y» / «Siguiente» (`btn btn-sm`).
12. Parámetros de URL (`?nueva=1`, `?estado=PENDING`, `?fecha=`) se leen al montar y se limpian: `useEffect(() => { if (params.toString()) setParams({}, { replace: true }); }, [])`.

### 8.3 Dashboard (patrón)
```jsx
<div className="adm-welcome">
  <div><h2>{saludo}, {nombre}</h2><p>Este es el resumen de la operación de hoy.</p></div>
  <span className="adm-welcome-badge">{fecha larga capitalizada}</span>
</div>
<div className="adm-kpi-grid" aria-busy={loading}>
  <Kpi icon={CalendarDays} tone="brand" value={…} label="…" to="/admin/…" />   // tone ∈ brand|info|ok|warn|cta
</div>
<h2 className="adm-section-title">Accesos rápidos</h2>
<div className="adm-quick-grid">
  <Link to="…" className="adm-quick-card"><span className="adm-quick-icon"><Plus size={20} /></span><strong>Título</strong><span className="aq-sub">Subtítulo</span></Link>
</div>
<div className="adm-two"> <ChartCard …/> <section className="card">tabla compacta</section> </div>
```
```jsx
function Kpi({ icon: Icon, tone, value, label, to }) {
  const content = (<><span className={`adm-kpi-icon ${tone}`}><Icon size={22} aria-hidden="true" /></span>
    <span><span className="adm-kpi-val" style={{ display: 'block' }}>{value}</span><span className="adm-kpi-lbl">{label}</span></span></>);
  return to ? <Link to={to} className={`adm-kpi tone-${tone}`}>{content}</Link> : <div className={`adm-kpi tone-${tone}`}>{content}</div>;
}
```
Saludo: `hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'`. SC KPIs: ventas de hoy, pedidos abiertos, ticket promedio, gastos del día, stock bajo, mensajes sin leer.

### 8.4 `admin/excel.js` (literal)
```js
/** Exporta hojas a un .xlsx (SheetJS se carga solo cuando se usa). */
export async function exportXlsx(filename, sheets) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const { name, rows } of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Sin datos en este período' }]);
    const keys = Object.keys(rows[0] ?? { Info: '' });
    ws['!cols'] = keys.map((k) => ({ wch: Math.min(48, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}
```
Uso: `exportXlsx('reporte-ventas-${from}_a_${to}.xlsx', [{ name: 'Resumen', rows: [{ Indicador, Valor }] }, { name: 'Por día', rows }, …])`. Columnas con **encabezados en español legibles** (`'Total USD'`, `'Método de pago'`).

### 8.5 `admin/charts.jsx` (recharts)
Exports: `SERIES`, `ChartCard`, `ColumnChart`, `RankChart`, `CategoryBars`.
- `export const SERIES = ['#0D9488', '#D97706', '#2563EB', '#BE185D', '#65A30D', '#7C3AED'];` (orden fijo; color fijo por entidad, nunca por ranking). `const INK = { primary: '#1c2b2a', secondary: '#52615f', grid: '#ebe4d8' };` → re-mapear (ver §15).
- `ChartTooltip({ active, payload, label, fmt, extra })` → `div.chart-tooltip > strong + div.ct-row(i[color] + span "name: <b>valor</b>") + extra(row)`.
- **`ChartCard({ title, subtitle, table: { columns: [{ key, label, num?, fmt? }], rows }, children, className })`** → `section.card.chart-card[aria-label=title]` con cabecera `.row-between` (`h3`, `p.chart-sub`) y botón `btn btn-ghost btn-sm` `aria-pressed` que alterna «Ver tabla» (`Table2`) / «Ver gráfica» (`BarChart3`). En modo tabla: `table-wrap > table.table` con `caption.sr-only`. En modo gráfica: `<div role="img" aria-label={resumen(title, table)}>{children}</div>` (resumen = primeras 8 filas en texto).
- **`ColumnChart({ data, dataKey, name, fmt, height = 260, color = SERIES[0], extra, highlightLast = false })`**: `ResponsiveContainer 100%×height > BarChart margin {top:18,right:8,left:0,bottom:0} barCategoryGap="28%"`, `CartesianGrid vertical={false} stroke={INK.grid}`, `XAxis dataKey="label" tickLine={false} tick {fill: INK.secondary, fontSize: 12} interval="preserveStartEnd"`, `YAxis width={56} allowDecimals={false} tickFormatter fmt(v, true)`, `Tooltip cursor={{ fill: 'rgba(15,118,110,0.06)' }}`, `Bar radius={[4,4,0,0]} maxBarSize={44}`; `highlightLast` → `Cell` con `fillOpacity` 1 la última, 0.55 el resto; `LabelList` arriba si `data.length <= 8`.
- **`RankChart({ data, dataKey, name, fmt, color })`**: barras horizontales (`layout="vertical"`), mide el ancho con `ResizeObserver` (`useAncho`); si `< 560px` (angosto) oculta el eje Y y dibuja el nombre encima de la barra (`LabelList content` → `<text y={y-6}>`), alto `max(160, n × (angosto?52:38) + 20)`; si no, eje Y de 230 px con nombres recortados a 34 caracteres; valor a la derecha. `accessibilityLayer`.
- **`CategoryBars({ data, dataKey, name, fmt, colorOf })`**: barras verticales de alto 240 con `Cell fill={colorOf(d)} stroke="#fff" strokeWidth={2}` y etiquetas arriba.
- Layout de reportes: `div.charts-grid` (2 columnas; `.wide` ocupa toda la fila; 1 columna < 1000 px).
- Formato corto de dinero en ejes: `const money = (v, short) => (short && v >= 1000 ? \`$${(v / 1000).toFixed(1)}k\` : fmtMoney(v, { compact: true }));`
- Período en reportes: `PERIODOS = { hoy, '7d', '30d', mes, custom }` con `range(today) => [from, to]`; `Segmented`-like (`div.segmented[role=group]`), rango personalizado con dos `input[type=date]` y validación (`to ≤ hoy`, `from ≤ to`, máx 366 días) → `Alert tone="warning"` con id `rango-err`.

---

## 9. `src/utils/`

| Archivo | Exports (firmas) | Notas para SC |
|---|---|---|
| `format.js` | `fmtMoney(n, { compact })` (Intl `es-EC`, USD, 2 decimales; `compact` sin decimales si entero), `fmtNumber(n)`, `parseDate('AAAA-MM-DD')` (mediodía local), `fmtDate(s, opts)`, `fmtDateLong(s)`, `fmtDateTime(iso)`, `fmtRelative(iso)` (`Intl.RelativeTimeFormat('es')`), `salidaEc(date, time)`, `todayEc()` (`toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' })`), `addDays(s, n)`, `fmtDuration(h)`, `initials(name)`, `pluralize(n, one, many)`, `fmtMonth(y, m)`, mapas de etiquetas (`STATUS`, `PAYMENT`, `REGION`…) | Mantener funciones genéricas; reemplazar mapas de dominio por `STATUS` (estados de pedido), `METODO_PAGO`, `ROL_LABEL` está en AuthContext. |
| `validation.js` | `LIMITES`, `RE_NOMBRE_PERSONA`, `RE_CORREO`, `RE_TELEFONO` (`^(09\d{8}\|0[2-7]\d{7})$`), `esCedulaEc`, `esRucEc`, `texto(v, { min, max, requerido, que, letras, maxDigitos })`, `mascaraNumero(v, { enteros, decimales, negativo })`, `nombrePersona`, `correo` (mensajes específicos de qué falta), `mascaraCorreo`, `telefono`, `documento`, `soloNombre`, `sinEspacios`, `limitarDigitos`, `soloDigitos`, `ruc`, `password` (8–72, letras y números), `numero(v, { min, max, decimales, requerido, que })`, `fecha(v, { min, max, requerido, que })`, `hora`, `hoyEc`, `enDias(n)`, `limpiar(errs)` | Copiar entero (SC también es Ecuador: cédula/RUC/teléfono válidos para facturas). Ajustar `LIMITES` a longitudes de columnas SC. Cada función devuelve `string \| null`. |
| `lazyRecarga.js` | `recargarPorVersion()`, `lazyRecarga(cargar)` | literal (§3.2) |
| `teclado.js` | `protegerCamposDelTeclado()` — en `pointer: coarse`, escucha `visualViewport.resize` y `focusin` (350 ms) y hace `scrollIntoView({ block: 'center' })` si el campo queda tapado | literal |
| `icons.jsx` | `CATEGORY_ICONS` (mapa nombre → componente lucide), `CategoryIcon({ name, size = 20, ...rest })` (fallback `MapPin`) | SC: íconos de comida (`coffee`, `soup`, `salad`, `cake-slice`, `cup-soda`, `beef`, `sandwich`, `utensils`, `ice-cream-cone`, `croissant`). |
| `fotos.js` | `srcSetFoto(url, { completa })`, `SIZES = { tarjeta: '(max-width: 487px) 92vw, (max-width: 1100px) 46vw, 340px', … }`, `fotoProps(url, sizes, opciones) => { src, srcSet?, sizes? }` | Adaptar las reglas de URL a donde SC guarda fotos (Supabase Storage). |
| `imagen.js` | `ANCHO=1600`, `ALTO=1067`, `ACEPTA`, `esImagen(f)`, `normalizarFoto(file, { calidad = 0.85 })` → File JPEG 3:2 (recorta o pone fondo desenfocado), `comprimirImagen` | Opcional (fotos de platos). |
| `heroImg.js` | `HERO = { avif, webp, jpg (srcsets), jpg1280 }`, `AUTH_BG = { w960, srcSet }` (imports con hash de `src/assets/img`) | Regenerar imágenes con fotos de SC. |
| `google.js` | `iniciarConGoogle(volverA)`, `respuestaGoogle()`, `rutaDespuesDeGoogle()` | Omitir salvo que se decida mantener Google. |

---

## 10. Estilos — `styles/fonts.css`

`@font-face` autoalojadas, `font-display: swap`, subconjunto latino con `unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;`
- DescubreEC: `'Open Sans'` variable `font-weight: 300 800` (`open-sans-latin-wght.woff2`, `format('woff2-variations'), format('woff2')`); `'Poppins'` 500–600 (`poppins-latin-600.woff2`) y 700–900 (`poppins-latin-700.woff2`). Licencias OFL en `src/assets/fonts/LICENSE-*.txt`.
- **SC**: `'Inter'` variable (cuerpo, `inter-latin-wght.woff2`, 400–700), `'Playfair Display'` 700–800 (títulos), `'Dancing Script'` 600–700 (solo logotipo `.brand`). Descargar woff2 latin (p. ej. de `@fontsource-variable/inter`, `@fontsource/playfair-display`, `@fontsource/dancing-script`) y copiarlos a `src/assets/fonts/` con sus licencias OFL. Presupuesto: ≤ 4 archivos, ≤ 120 KB total (`scripts/presupuesto.mjs`).

---

## 11. Estilos — `styles/base.css` (tokens + reset)

### 11.1 Lista COMPLETA de variables de DescubreEC (`:root`)
| Variable | Valor DescubreEC | Rol |
|---|---|---|
| `--primary` | `#0f766e` | Color de marca: botones primarios, enlaces, foco, activos, chips seleccionados, días seleccionados |
| `--primary-hover` | `#115e59` | Hover de primario y de enlaces |
| `--primary-strong` | `#0b4f4a` | Texto de marca sobre tinte claro (chip-remove, code-box, form-section h3), inicio de degradado `cta-band` |
| `--primary-50` | `#effaf8` | Tinte muy claro: fondo de empty-icon, badge-primary, focus del buscador, cal-day disponible, pay-option seleccionado |
| `--primary-100` | `#d3f0eb` | Tinte claro: `::selection`, bordes de chip-remove, 404 grande |
| `--secondary` | `#14b8a6` | Acento secundario (borde izquierdo del toast por defecto) |
| `--cta` | `#f59e0b` | Llamada a la acción (dorado): btn-cta, badge-cta, estrellas, contadores, número de pasos, `brand b` |
| `--cta-hover` | `#d97706` | Hover de CTA; punto de «pocos cupos» |
| `--cta-ink` | `#1c1917` | Texto sobre CTA (contraste 9:1) |
| `--bg` | `#faf7f2` | Fondo de página (arena claro); fondo de `thead` y `modal-foot` |
| `--surface` | `#ffffff` | Superficies (cards, inputs, modales) |
| `--surface-2` | `#f3eee6` | Superficie secundaria: hover de botones, badge neutro, segmented, skeleton |
| `--surface-3` | `#ebe4d8` | Superficie terciaria: skeleton brillo, barras de progreso vacías |
| `--text` | `#1c2b2a` | Texto principal; fondo del toast y tooltips |
| `--text-2` | `#3d4d4b` | Texto secundario (labels, nav-link) |
| `--muted` | `#52615f` | Texto atenuado (5.9:1 sobre blanco) |
| `--border` | `#e2dace` | Bordes suaves |
| `--border-strong` | `#968a78` | Bordes de controles (≥3:1 sobre blanco y --bg) |
| `--success` / `--success-bg` | `#15803d` / `#ecfdf3` | Estado OK |
| `--warning` / `--warning-bg` | `#b45309` / `#fffbeb` | Advertencia |
| `--danger` / `--danger-bg` | `#b91c1c` / `#fef2f2` | Error / destructivo |
| `--info` / `--info-bg` | `#0369a1` / `#eff8ff` | Información |
| `--sidebar` | `#0b3b36` | Fondo oscuro de marca (footer público) |
| `--sidebar-2` | `#0f4a44` | Variante oscura |
| `--sidebar-ink` | `#d7ece8` | Texto sobre fondo oscuro |
| `--sidebar-muted` | `#8fb5ae` | Texto atenuado sobre oscuro (footer-bottom) |
| `--font-head` | `'Poppins', system-ui, sans-serif` | Títulos h1–h4, precios, marca |
| `--font-body` | `'Open Sans', system-ui, sans-serif` | Texto |
| `--r-sm` / `--r` / `--r-lg` / `--r-pill` | `8px` / `12px` / `18px` / `999px` | Radios |
| `--shadow-sm` | `0 1px 2px rgba(28,43,42,.06), 0 1px 3px rgba(28,43,42,.08)` | Sombras (tintadas con `--text`) |
| `--shadow` | `0 4px 12px rgba(28,43,42,.08), 0 2px 4px rgba(28,43,42,.05)` | |
| `--shadow-lg` | `0 18px 40px rgba(28,43,42,.16)` | |
| `--ring` | `0 0 0 3px #0f766e` | Anillo de foco |
| `--z-header` / `--z-drawer` / `--z-modal` / `--z-toast` | `30` / `40` / `50` / `60` | Escala z-index |
| `--container` | `1200px` | Ancho máximo |
| `--header-h` | `68px` | Alto del header (scroll-padding, sticky) |
| `--t-fast` / `--t` | `150ms ease` / `220ms ease` | Transiciones |

### 11.2 Reglas base (literal salvo colores)
- `*, *::before, *::after { box-sizing: border-box; }`
- `html { -webkit-text-size-adjust: 100%; scroll-padding-top: calc(var(--header-h) + 16px); }`
- `body { margin:0; font-family: var(--font-body); font-size:16px; line-height:1.6; color: var(--text); background: var(--bg); -webkit-font-smoothing: antialiased; }`
- `h1,h2,h3,h4 { font-family: var(--font-head); line-height:1.2; margin:0 0 .5em; color: var(--text); letter-spacing:-.01em; }` `h1 { font-size: clamp(1.9rem, 4vw, 2.8rem); font-weight:700 }` `h2 { clamp(1.4rem, 2.6vw, 1.9rem); 600 }` `h3 { 1.15rem; 600 }` `p { margin: 0 0 1em }`
- `a { color: var(--primary); text-decoration-thickness:1px; text-underline-offset:3px }` `a:hover { color: var(--primary-hover) }`
- `img { max-width:100%; display:block }`; `button,input,select,textarea { font: inherit; color: inherit }`; `button { cursor:pointer }`; `button:disabled { cursor: not-allowed }`
- `:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }`
- Foco sobre superficies oscuras: `.adm-sidebar :focus-visible, .site-footer :focus-visible, .hero :focus-visible, .auth-visual :focus-visible, .toast :focus-visible { outline-color: #fcd34d; box-shadow: 0 0 0 5px rgba(15,23,20,.85); }` y excepción para campos blancos del hero (`outline-color: var(--primary); box-shadow: none`).
- `[tabindex='-1']:focus:not(:focus-visible) { outline: none; }`; `::selection { background: var(--primary-100); }`
- `.sr-only` (clip clásico), `.skip-link` (absolute, `top:-60px` → `top:12px` al foco, fondo `--primary`, texto blanco, `z-index:100`)
- `.container { width:100%; max-width: var(--container); margin: 0 auto; padding: 0 20px; }`
- Utilidades: `.muted`, `.small` (.875rem), `.tiny` (.78rem), `.center`, `.nowrap`, `.stack > * + * { margin-top: 12px }`, `.row` (flex, center, gap 12, wrap), `.row-between` (+ space-between), `.grow { flex: 1 }`
- `@media (prefers-reduced-motion: reduce)` anula animaciones/transiciones/scroll-behavior.

---

## 12. Estilos — `styles/components.css` (clases a replicar)

Copiar el archivo de DescubreEC y re-mapear colores literales (§15.2). Contrato de clases:

| Clase | Definición clave |
|---|---|
| `.btn` | variables locales `--btn-bg: var(--surface); --btn-ink: var(--text); --btn-border: var(--border-strong)`; inline-flex, gap 8, `min-height:44px`, `padding:0 18px`, borde 1.5px, radio 10px, `font-weight:600`, `.95rem`, nowrap; hover `--btn-bg: var(--surface-2)` |
| `.btn-primary` | `--btn-bg/--btn-border: var(--primary); --btn-ink:#fff`; hover `--primary-hover` |
| `.btn-cta` | `--btn-bg: var(--cta); --btn-ink: var(--cta-ink)`; hover `--cta-hover` |
| `.btn-ghost` | fondo y borde transparentes; hover `--surface-2` |
| `.btn-danger` | fondo `--danger`, texto blanco; hover `#991b1b` |
| `.btn-outline-danger` | texto `--danger`, borde `#f3b4b4`; hover fondo `--danger-bg` |
| `.btn-sm` / `.btn-lg` / `.btn-block` | 36px/12px/.85rem/r8 · 52px/26px/1.02rem · width 100% |
| `.btn[disabled]`, `[aria-disabled=true]` | `opacity:.55; pointer-events:none` |
| `.icon-btn` (`.sm`) | 44×44 (36×36), radio 10, transparente, color `--text-2`; hover `--surface-2` |
| `.spinner-wrap`, `.spinner` | 18×18, borde 2.5px `currentColor` con `border-right-color: transparent`, `spin .7s linear infinite` |
| `.field` | columna gap 6; `label`/`.label` 600 .9rem `--text-2`; `.req` color `--danger` |
| `.input`, `.select`, `.textarea` | 100%, `min-height:46px`, `padding:10px 14px`, borde 1.5px `--border-strong`, radio `--r-sm`, fondo `--surface`, 1rem; hover borde `#8a7d6c`; focus borde `--primary` + `box-shadow: 0 0 0 3px rgba(15,118,110,.35)`; `[aria-invalid=true]` borde `--danger`; `.textarea` min 110px |
| `.input-icon` | relative; `> svg` absoluto left 13 centrado `--muted`; `> .input` padding-left 42; `> .icon-btn` absoluto right 2 |
| `.hint`, `.error-text` | .82rem muted · flex gap 6 .84rem `--danger` 600 |
| `.form-grid` (`.span-2`) | grid 2 col gap 16; 1 col ≤ 640px |
| `.check`, `.switch` (`.track`) | checkbox 20px `accent-color: var(--primary)`; switch 42×24 pista `--border-strong` → `--primary` |
| `.card`, `.card-pad`, `.panel-title` | surface, borde `--border`, radio `--r`, `--shadow-sm`; padding 20 |
| `.badge` + `-success/-warning/-danger/-info/-primary/-cta/-nuevo/-dark` | pill .76rem 700; fondos `*-bg` + texto del estado; `-nuevo #047857`; `-dark rgba(12,20,19,.72)` + blur |
| `.chip` (`[aria-pressed=true]`, `.active`, `.chip-remove`) | pill 38px, borde `--border-strong`; seleccionado fondo `--primary` texto blanco |
| `.alert` + `-info/-success/-warning/-danger`, `.alert-title` | flex gap 12, padding 14×16, radio `--r-sm` |
| `.stars` (`.off`), `.rating-inline`, `.star-picker` | estrellas color `--cta` |
| `.skeleton` (+ `@keyframes shimmer`) | degradado `--surface-2/--surface-3` |
| `.empty`, `.empty-icon` | centrado padding 48×20; ícono 64px círculo `--primary-50`/`--primary` |
| `.modal-backdrop`, `.modal`, `.modal-lg` (860), `.modal-xl` (1100), `.modal-head`, `.modal-body`, `.modal-foot` | backdrop fijo `rgba(12,22,21,.55)` `z: --z-modal`; modal max 520px radio `--r-lg`; foot fondo `--bg`. **≤ 640px**: hoja inferior (`align-items: flex-end`, radio solo arriba, botones del foot `flex:1`) |
| `.toasts`, `.toast`, `.toast-success/-error/-warning`, `.toast-action` | fijo abajo-derecha `width: min(380px, 100vw - 32px)`; fondo `--text`, texto blanco, borde izquierdo 4px (`--secondary` / `#4ade80` / `#f87171` / `--cta`); acción `#5eead4` |
| `.tabs`, `.tab` (`.count`) | subrayado 3px `--primary` en `[aria-selected=true]`/`[aria-pressed=true]` |
| `.segmented` | fondo `--surface-2` radio 10 padding 3; botón activo fondo `--surface`, color `--primary`, `--shadow-sm` |
| `.table-wrap`, `.table` (`th`, `td`, `.num`, `.actions`) | th 700 .78rem mayúsculas muted fondo `--bg`; td padding 12×14; hover fila `#fcfaf6`; `.num` derecha tabular-nums |
| `.breadcrumbs` | ol flex gap 6 .87rem muted; `[aria-current]` 600 `--text` |
| `.qty` | botones círculo 40px borde `--border-strong` color `--primary` |
| `.steps` | contador CSS con círculo 30px; `.done` (✓ fondo primario), `.current` |
| `.accordion` (`details/summary/.acc-body`) | borde, chevron rota 180° en `[open]` |
| `.load-more`, `.progress` | barra 4px |
| `.cal-*`, `.slots`, `.slot` | calendario (DescubreEC); en SC útil para reservas de mesa |
| `[data-tip]` | tooltip CSS con `::after` (fondo `--text`, blanco, .78rem) en hover/focus-visible |
| `.dropdown`, `.dropdown-menu`, `.dropdown-head` | menú absoluto `right:0; top: calc(100% + 8px)`, min 230px, `z: --z-drawer`, `--shadow-lg`, animación `pop` |
| `.drawer-backdrop`, `.drawer`, `.drawer-right`, `.drawer-left` | fijo, `width: min(340px, 88vw)`, padding 18, animaciones `slideleft/slideright` |
| `.req-legend` | `margin: 0 0 12px` |

Animaciones: `spin`, `shimmer`, `fade`, `pop` (`translateY(10px) scale(.98)`), `slidein`, `slideleft` (en public.css), `slideright`.

---

## 13. Estilos — `styles/public.css`

Secciones (copiar y re-mapear colores):
- **Shell**: `.site-shell { min-height:100vh; min-height:100dvh; display:flex; flex-direction:column }`, `.site-main { flex: 1 0 auto; outline:none }`.
- **Header**: `.site-header` sticky top 0 `z: --z-header`, fondo `rgba(250,247,242,.92)` + `backdrop-filter: saturate(160%) blur(10px)`, borde inferior; `.header-inner { height: var(--header-h); display:flex; align-items:center; gap:20px }`; `.brand` (font-head 700 1.25rem, `letter-spacing:-.02em`), `.brand-mark` (34×34, radio 10, fondo `--primary`), `.brand b` (color `--cta`; en header `#b45309` por contraste); `.main-nav` (gap 4, margin-left 12); `.nav-link` (padding 8×12, radio 8, min 40px, 600 .94rem `--text-2`; hover `--surface-2`; `.active` color `--primary`); `.header-actions` (margin-left auto, gap 6); `.avatar` (36px círculo `--primary` blanco font-head); `.user-btn`; `.fav-count` (badge 18px `--cta`); `.menu-toggle { display:none }`.
- **Footer**: `.site-footer { background: var(--sidebar); color: var(--sidebar-ink); margin-top:64px; padding:56px 0 28px }`, `.footer-grid { grid-template-columns: 1.4fr repeat(3, 1fr); gap: 32px }`, `h4` blanco .95rem, `ul` sin viñetas gap 8, `.footer-bottom` (borde superior `rgba(255,255,255,.12)`, `--sidebar-muted`, .84rem, flex space-between).
- **Hero**: `.hero` (min-height 640, color blanco, `isolation:isolate`), `.hero-bg` (absoluto, `<picture>` con avif/webp/jpg), `.hero::before` velo degradado oscuro (horizontal en escritorio, vertical uniforme ≤ 760px), `.hero h1 { font-size: clamp(2.2rem, 5.4vw, 3.8rem) }`, `.hero-sub`, `.hero-eyebrow` (pill translúcida con blur), `.hero-credit`.
- **Buscador**: `.searchbar` (grid `1.6fr 1fr .9fr auto`, fondo surface, radio `--r-lg`, padding 8, `--shadow-lg`, max 920), `.sb-field`, `.sb-input`, foco del campo (`--primary-50` + inset 2px `--primary`), botón 56px; ≤ 860px → 2 columnas.
- **Secciones**: `.section { padding: 64px 0 0 }`, `.section-head`, `.eyebrow`, `.trust`/`.trust-item`, `.cat-scroller`/`.cat-card` (scroll-snap horizontal), `.grid-cards { repeat(auto-fill, minmax(260px, 1fr)); gap: 22px }`.
- **Tarjeta**: `.a-card` (relative, flex col, surface, borde, radio `--r`, overflow hidden; hover sombra y zoom de imagen 1.04), `.a-card-link` (absoluto inset 0 z 1), `.a-card-img` (4:3, ≤ 487px 16:10), `.a-card-badges`, `.fav-btn` (40px círculo blanco 94% z 2; `[aria-pressed=true]` rojo relleno), `.a-card-body`, `.a-card-loc` (mayúsculas .8rem), `.a-card-title` (clamp 2 líneas), `.a-card-meta`, `.a-card-foot`, `.price-from`, `.price` (font-head 700 1.25rem).
- **Otras**: `.region-card/.dest-card`, `.steps-how/.how-card`, `.cta-band` (degradado `--primary-strong → --primary`), `.page-head`, `.explore` (280px + 1fr; filtros `sticky` y en ≤ 960px pantalla completa `.filters.open` con head/foot fijos), `.detail-*`, `.booking`, `.mobile-book-bar`, `.review*`, `.lightbox`, `.checkout` (`minmax(0,1fr) 380px`; ≤ 1000px una columna con resumen arriba plegable `.os-toggle` y barra fija `.checkout-barra`), `.pay-option` (`:has(input:checked)`), `.confirm-hero`, `.code-box`.
- **Auth**: `.auth-page { grid-template-columns: 1fr 1fr; min-height: calc(100dvh - var(--header-h)) }`, `.auth-visual` (foto con velo, oculta ≤ 900px), `.auth-form-wrap`, `.auth-form { max-width: 420px }`, `.demo-box`, `.btn-google`, `.auth-sep`, `.pw-rules`, `.divider`.
- **Mis reservas**: `.res-list`, `.res-card { grid-template-columns: 190px 1fr auto }` (≤ 760px 110px 1fr), `.res-actions`, `.detail-list` (dl en grid 150px 1fr).
- **Contacto/Ayuda**: `.contact-layout` (1fr 340px), `.info-list`, `.help-grid` (240px 1fr, nav sticky), `.not-found .big` (6rem `--primary-100`).
- `.btn-on-dark` (botón contorno blanco sobre fotos).
- `.dropdown-list`, `.mobile-nav-links`, `.mobile-nav .nav-link { font-size: 1.02rem; min-height: 48px }`.
- **Bloque móvil (al final, literal)**: `@supports not (backdrop-filter…)` → header opaco; `body { padding-left/right: env(safe-area-inset-*) }`; `.site-header { padding-top: env(safe-area-inset-top) }`; ajustes `dvh` y `env()` para `.modal`, `.toasts`, `.drawer`, `.lightbox`, `.filters`, `.auth-page`; objetivos táctiles 44px en `@media (pointer: coarse)` (pseudo `::after` ampliado en `.icon-btn`), `.btn-sm, .chip { min-height: 44px }`; `scroll-padding-bottom` con barras fijas; `.solo-tactil`; `.tabs` envuelven a ≤ 480px.

---

## 14. Estilos — `styles/admin.css`

Variables propias del panel, declaradas en `.adm-layout, .adm-modal` (los modales viven en `body`):
| Variable | DescubreEC | Rol |
|---|---|---|
| `--adm-brand` | `#0f766e` | Ítem activo del nav (degradado), btn-primary del panel, KPIs `brand`, segmented activo, precio de tarjeta |
| `--adm-brand-2` | `#0b5f58` | Segundo color de los degradados de marca |
| `--adm-accent` | `#14b8a6` | Acentos (línea bajo la marca, avatar, quick-card) |
| `--adm-dark` | `#0b3b36` | Sidebar, encabezado de tablas, títulos del panel, valores KPI |
| `--adm-dark-2` | `#062a26` | Extremo oscuro del degradado del sidebar |
| `--adm-bg` | `#ece6dc` | Fondo del área de contenido y topbar |
| `--adm-line` | `rgba(15,118,110,.14)` | Separador bajo `adm-module-head` |
Además: `.adm-content, .adm-modal { --primary: #0d6b63; }` (primario oscurecido para AA sobre `--adm-bg`).

Estructura (literal):
- `.adm-layout { position: fixed; inset: 0; z-index: 10; display: flex; overflow: hidden; background: var(--adm-bg); padding: env(safe-area-inset-*) }` → app a pantalla completa (el header/footer públicos NO se muestran: `/admin` no está dentro de `PublicLayout`).
- `.adm-sidebar { width: 256px; min-width: 256px; height: 100%; background: linear-gradient(180deg, var(--adm-dark-2) 0%, var(--adm-dark) 60%, var(--adm-dark-2) 100%); box-shadow: 4px 0 20px rgba(0,0,0,.18); display:flex; flex-direction:column; z-index: var(--z-drawer) }`
- `.adm-brand` (64px, padding 0 20, degradado de acento muy suave, línea inferior degradada `::after`), `.adm-brand .brand-mark` (fondo `--cta`), `.adm-brand-name` (font-head 700 blanco 1.1rem), `.adm-brand-sub` (.62rem 700 `letter-spacing:.14em` mayúsculas, acento claro).
- `.adm-nav` (flex 1, scroll propio, scrollbar fina), `.adm-nav-group` (+ separador), `.adm-nav-label` (.64rem 700 `.14em`), `.adm-nav-item` (flex gap 11, margin 2×10, padding 10×14, min 42px, radio 10, color blanco 62%, .88rem 500; hover acento 14% + blanco; `.active` degradado `--adm-brand → --adm-brand-2`, blanco 600, sombra de marca), `.adm-nav-badge` (pill 20px `--cta`/`--cta-ink`; en activo blanco/`--adm-brand`).
- `.adm-sidebar-foot` (padding 14×16×18, fondo `rgba(0,0,0,.16)`), `.adm-user` (+ `.avatar` degradado acento→marca, `.adm-user-name` truncado 140px, `.adm-user-rol` .64rem mayúsculas, `.icon-btn` 32px translúcido), `.adm-side-links`, `.adm-side-btn` (`.logout:hover` rojo).
- `.adm-main { flex:1; min-width:0; display:flex; flex-direction:column; height:100%; overflow:hidden }`, `.adm-topbar` (64px, padding 0 28, fondo `--adm-bg`, sombra inferior de marca `0 3px 0 0 rgba(marca,.35), 0 4px 16px rgba(dark,.1)`), `.adm-topbar h1` (flex 1, 1.4rem 700 `--adm-dark`), `.adm-topbar-user` (pill tintada), `.adm-menu-toggle { display:none }`, `.adm-content { flex:1; overflow-y:auto; padding: 28px 32px 40px }`, `.adm-content > * { max-width: 1400px }`, `.kbd`.
- **≤ 1024px**: sidebar `position: fixed; transform: translateX(-100%); visibility: hidden` y `.open` → visible; `.adm-overlay.open` (velo `rgba(…,.55)` a `z: --z-drawer - 1`); `.adm-close` visible arriba-derecha; `.adm-menu-toggle` visible; topbar padding 0 16, h1 1.15rem; contenido padding 20×16×32.
- `@media (pointer: coarse) { .adm-nav-item { min-height: 44px } }`; `.table-wrap-alta { max-height: 480px; overflow-y: auto }` (sin límite ≤ 760px).
- Botón primario del panel: degradado `--adm-brand → --adm-brand-2`, sombra de marca, hover `translateY(-1px)`.
- `.adm-module-head` (flex space-between align-end wrap, padding-bottom 14, margin-bottom 20, borde `--adm-line`; `h2` 1.35rem `--adm-dark`; `p` .92rem muted), `.adm-toolbar` (flex gap 10 wrap, margin-bottom 18; inputs 42px fondo blanco; `.input-icon` flex 1 min 220 max 380).
- En `.adm-content`: `.segmented` (fondo `rgba(dark,.08)`, activo fondo `--adm-brand` blanco), `.table-wrap` (radio 14, sombra), `.table th` (**fondo `--adm-dark`, texto `#e6fffb`**, .72rem), filas pares tintadas, hover de marca 5%, `.card` (radio 16, sombra doble).
- Dashboard: `.adm-welcome` (degradado oscuro de marca `#04221f → #0b3b36 → #0f5f57`, radio 22, padding 28×36, círculos decorativos `::before/::after`), `.adm-welcome-badge`, `.adm-kpi-grid` (`repeat(auto-fit, minmax(230px, 1fr))` gap 18), `.adm-kpi` (`--tone`, barra superior 3px degradada con `color-mix`, círculo decorativo, hover `translateY(-4px)`), `.tone-brand|info|ok|warn|cta`, `.adm-kpi-icon.brand|info|ok|warn|cta` (56px radio 16 degradado tintado), `.adm-kpi-val` (font-head 2.2rem 800 tabular), `.adm-kpi-lbl` (.72rem 700 mayúsculas), `.adm-section-title` (.74rem 700 `.14em` mayúsculas), `.adm-quick-grid` (`minmax(190px,1fr)`), `.adm-quick-card` (hover elevación + subrayado animado + ícono rota `-4deg`), `.adm-two` (`1.3fr 1fr`; 1 col ≤ 1180px). ≤ 560px: paddings menores, quick-grid 2 columnas.
- Catálogo con tarjetas: `.adm-group`, `.adm-group-title`, `.adm-group-count`, `.adm-card-grid` (`minmax(220px,1fr)`), `.adm-card` (+ `.inactive` gris), `.adm-card-img` (16:10), `.adm-card-badges`, `.adm-card-body`, `.adm-card-price`, `.adm-card-meta`, `.adm-card-overlay` (degradado oscuro, visible en hover/focus-within/`.tapped`; en `@media (hover: none)` solo `.tapped`), `.adm-ov-btn.edit|.ghost|.del`, `.adm-card-hint`, `.adm-card-reject`.
- Otros: `.adm-split` (340px 1fr), `.inline-form` (borde 1.5px dashed de marca 30%, radio 16, fondo blanco), `.date-nav`, `.chart-card`, `.charts-grid`, `.chart-tooltip`, `.msg` (`.unread` borde `--cta` fondo `#fffcf5`, `.msg-hidden`), `.msg-head`, `.msg-body`, `.occupancy/.occ-day/.occ-bar` (rejilla 7 columnas), `.photo-drop`, `.photo-grid`, `.photo-card`, `.list-editor`, `.tag-input`, `.form-section`, `.photo-list/.photo-thumb/.photo-add`.

---

## 15. Tokens a re-mapear (DescubreEC → Sal y Canela)

Paleta de Sal y Canela (fuente: `Sal-y-Canela/assets/styles.css` y `migracion/web/src/styles/tokens.css`):
`--brown-dark #3B1A08`, `--brown-mid #6B3015`, `--cinnamon #C8561A`, `--cinnamon-lt #E07B3A`, `--cream #FDF6EE`, `--cream-dk #F4E8D6`, `--text #2C1505`, `--text-muted #7A5640`, `--border #E0C9B0`; categorías `--cat-desayunos #C4890A`, `--cat-entradas #B8720A`, `--cat-almuerzos #7A2215`, `--cat-postres #9B4520`, `--cat-bocaditos #A0751A`, `--cat-bcalientes #6B3A1F`, `--cat-bfrias #2E7A5B`, `--cat-fuertes #C4890A`. Fuentes: Inter (texto), Playfair Display (títulos), Dancing Script (logotipo).

### 15.1 Variables de `:root` (base.css) — rol semántico y valor propuesto
> Nota de contraste: `#C8561A` sobre blanco da ≈ 4.4:1 (no llega a 4.5:1 para texto normal). Por eso el **primario funcional** se oscurece a `#A9481A` (≈ 5.9:1) y el canela puro queda como acento decorativo (`--secondary`) — mismo criterio que DescubreEC con `--primary: #0d6b63` dentro del panel. Verificar todos los pares con una herramienta de contraste antes de cerrar.

| Variable | Rol | DescubreEC | **Sal y Canela (propuesto)** |
|---|---|---|---|
| `--primary` | marca funcional (botones, enlaces, foco, selección) | `#0f766e` | `#A9481A` (canela oscura, AA) |
| `--primary-hover` | hover | `#115e59` | `#8E3A14` |
| `--primary-strong` | texto de marca sobre tinte / degradados | `#0b4f4a` | `#6B3015` (brown-mid) |
| `--primary-50` | tinte muy claro | `#effaf8` | `#FDF0E6` |
| `--primary-100` | tinte claro / selección | `#d3f0eb` | `#F8DCC6` |
| `--secondary` | acento | `#14b8a6` | `#E07B3A` (cinnamon-lt) |
| `--cta` | llamada a la acción | `#f59e0b` | `#E0A526` (dorado de la carta) |
| `--cta-hover` | hover CTA | `#d97706` | `#C4890A` |
| `--cta-ink` | texto sobre CTA | `#1c1917` | `#2C1505` |
| `--bg` | fondo de página | `#faf7f2` | `#FDF6EE` (cream) |
| `--surface` | superficies | `#ffffff` | `#FFFFFF` |
| `--surface-2` | superficie secundaria | `#f3eee6` | `#F4E8D6` (cream-dk) |
| `--surface-3` | superficie terciaria | `#ebe4d8` | `#EBD8C0` |
| `--text` | texto principal | `#1c2b2a` | `#2C1505` |
| `--text-2` | texto secundario | `#3d4d4b` | `#4A2A16` |
| `--muted` | texto atenuado (≥4.5:1) | `#52615f` | `#7A5640` (≈6.5:1 en blanco) |
| `--border` | borde suave | `#e2dace` | `#E0C9B0` |
| `--border-strong` | borde de control (≥3:1) | `#968a78` | `#9C7A5C` (≈3.9:1) |
| `--success`/`-bg` | OK | `#15803d`/`#ecfdf3` | `#2E7A5B`/`#EAF6F0` |
| `--warning`/`-bg` | advertencia | `#b45309`/`#fffbeb` | `#B45309`/`#FFF7E6` |
| `--danger`/`-bg` | error | `#b91c1c`/`#fef2f2` | `#B42318`/`#FEF2F1` |
| `--info`/`-bg` | información | `#0369a1`/`#eff8ff` | `#0369A1`/`#EFF8FF` (se mantiene) |
| `--sidebar` | fondo oscuro de marca (footer) | `#0b3b36` | `#3B1A08` (brown-dark) |
| `--sidebar-2` | variante | `#0f4a44` | `#4E230C` |
| `--sidebar-ink` | texto sobre oscuro | `#d7ece8` | `#F4E8D6` |
| `--sidebar-muted` | atenuado sobre oscuro | `#8fb5ae` | `#C9A88C` |
| `--font-head` | títulos | `'Poppins', system-ui, sans-serif` | `'Playfair Display', Georgia, serif` |
| `--font-body` | texto | `'Open Sans', system-ui, sans-serif` | `'Inter', system-ui, sans-serif` |
| `--font-brand` (nuevo) | logotipo | — | `'Dancing Script', cursive` (usar en `.brand span`, `.adm-brand-name`) |
| `--shadow-sm/--shadow/--shadow-lg` | sombras tintadas con `--text` | `rgba(28,43,42,…)` | `rgba(59,26,8,…)` mismas opacidades |
| `--ring` | anillo de foco | `0 0 0 3px #0f766e` | `0 0 0 3px #A9481A` |
| `--r-*`, `--z-*`, `--container`, `--header-h`, `--t-*` | forma, capas, layout | — | **sin cambios** |

Nota tipográfica: Playfair es serif y más ancha que Poppins; mantener los tamaños de DescubreEC pero revisar `letter-spacing` (usar `0` en vez de `-0.01em/-0.02em` para h1–h4 y `.brand`) y `font-weight` 700 en `.adm-kpi-val`/`.price` (Playfair 800 es muy pesado).

### 15.2 Variables del panel (`admin.css`)
| Variable | Rol | DescubreEC | **SC (propuesto)** |
|---|---|---|---|
| `--adm-brand` | activo/primario del panel | `#0f766e` | `#B04E1A` |
| `--adm-brand-2` | 2.º color de degradados | `#0b5f58` | `#6B3015` |
| `--adm-accent` | acentos | `#14b8a6` | `#E07B3A` |
| `--adm-dark` | sidebar/encabezado tablas/títulos | `#0b3b36` | `#3B1A08` |
| `--adm-dark-2` | extremo del degradado | `#062a26` | `#220F05` |
| `--adm-bg` | fondo del contenido | `#ece6dc` | `#F3E6D4` |
| `--adm-line` | separadores | `rgba(15,118,110,.14)` | `rgba(169,72,26,.16)` |
| `--primary` (override en `.adm-content, .adm-modal`) | primario AA sobre `--adm-bg` | `#0d6b63` | `#9A4116` |

### 15.3 Colores LITERALES fuera de tokens que también hay que reemplazar
Buscar y sustituir en los CSS/JSX copiados (regex sugerida: `rgba?\((15, ?118, ?110|20, ?184, ?166|11, ?59, ?54|6, ?42, ?38|8, ?26, ?24|4, ?26, ?23|28, ?43, ?42|12, ?2[02], ?2[01]|245, ?158, ?11)` y hex `#0f766e|#14b8a6|#0b3b36|#5eead4|#99f6e4|#e6fffb|#04221f|#0f5f57|#0b4f49|#5b746f|#effaf8|#fcfaf6|#faf7f2|#1c2b2a`):

| Literal (DescubreEC) | Dónde | Rol | Reemplazo SC |
|---|---|---|---|
| `rgba(15,118,110,α)` | focus de inputs (`.35`), cursor de charts (`.06`), sombras/tintes del panel | marca con alfa | `rgba(169,72,26,α)` |
| `rgba(20,184,166,α)` | acentos del panel (hover nav, avatar, quick-card, welcome) | acento con alfa | `rgba(224,123,58,α)` |
| `rgba(11,59,54,α)`, `rgba(6,42,38,α)`, `rgba(6,20,18,.55)` | sombras/bordes/velo del panel | oscuro con alfa | `rgba(59,26,8,α)`, `rgba(34,15,5,α)`, `rgba(34,15,5,.55)` |
| `rgba(8,26,24,α)`, `rgba(4,26,23,α)` | velos del hero, auth, overlay de tarjetas admin | velo oscuro | `rgba(34,15,5,α)` |
| `rgba(12,22,21,.55)`, `rgba(12,22,21,.5)`, `rgba(12,20,19,.72)`, `rgba(5,12,11,.94)`, `rgba(15,23,20,.85)` | backdrop modal/drawer, badge-dark, lightbox, halo de foco | negros tintados | `rgba(34,15,5,…)` mismas α |
| `rgba(28,43,42,α)` | sombras base | sombra | `rgba(59,26,8,α)` |
| `rgba(250,247,242,.92)` / `rgb(250,247,242)` | fondo header translúcido / opaco | `--bg` con alfa | `rgba(253,246,238,.92)` / `rgb(253,246,238)` |
| `#04221f → #0b3b36 → #0f5f57` | degradado `.adm-welcome` | bienvenida | `#220F05 → #3B1A08 → #6B3015` |
| `rgba(94,234,212,.75/.8)`, `rgba(153,246,228,.72)`, `#5eead4` | textos de acento sobre oscuro (`adm-brand-sub`, `adm-user-rol`, `adm-nav-label`, `toast-action`) | acento claro sobre oscuro | `rgba(240,180,130,.8)` / `#F0B482` |
| `rgba(236,253,250,α)`, `#e6fffb`, `#eef6f4`, `#e4efed`, `#d4dbd9`, `#cbd5d3`, `#d3f0eb` | texto claro sobre oscuro (nav, th, hero, toast) | tinta clara | `rgba(253,246,238,α)` / `#FDF6EE` / `#F4E8D6` |
| `#0b4f49`, `#5b746f`, `#0d6b63` | topbar-user, kpi-lbl, primario panel | texto de marca | `#6B3015`, `#7A5640`, `#9A4116` |
| `#fcd34d` | foco en superficies oscuras | foco sobre oscuro | `#F5C46B` (verificar ≥3:1 sobre `#3B1A08`) |
| `#b45309` | `.site-header .brand b`, `.drawer .brand b`, star-picker on | marca en dorado oscuro | `#A9481A` o `#9A6B00` |
| `#8a7d6c` | hover de inputs | borde fuerte hover | `#86664A` |
| `#fcfaf6` | hover de fila de tabla | tinte | `#FBF3E9` |
| `#d9d1c4`, `#8f8372`, `#b8b0a3`, `#a79d8f`, `#c5bcae`, `#d3c8b6`, `#ebe4d8` | estrellas apagadas, qty disabled, días pasados, FALLBACK_IMG | grises arena | equivalentes crema: `#E0C9B0`, `#9C7A5C`, `#C9B39B`, `#B59A80`, `#D6C2AA`, `#E0C9B0`, `#F4E8D6` |
| `#047857` | `.badge-nuevo` | «Nuevo» | `#2E7A5B` |
| `#fffcf5` | `.msg.unread` | tinte CTA | `#FFF6E6` |
| `#991b1b`, `#f3b4b4`, `#dc2626`, `#f87171`, `#4ade80`, `#fecaca` | peligro/éxito en botones/toasts | estados | se mantienen |
| bordes de alertas `#c7e3f7 #bbe8cb #f8dfa6 #f5c2c2`, textos `#0c4a6e #14532d #78350f #7f1d1d` | `.alert-*` | estados | se mantienen (salvo success → tonos de `#2E7A5B`) |
| `index.html theme-color`, manifest `theme_color`/`background_color`, favicon | metadatos | marca | `#3B1A08` / `#FDF6EE` |
| `charts.jsx`: `SERIES`, `INK` | gráficas | categórica | `INK = { primary: '#2C1505', secondary: '#7A5640', grid: '#EBD8C0' }`; `SERIES` propuesta `['#B4531A', '#2E7A5B', '#C4890A', '#7A2215', '#2563EB', '#7C3AED']` — **validar** separación CVD (ΔE ≥ 12.5) y contraste ≥ 3:1 antes de cerrar (DescubreEC la validó con `dataviz/validate_palette.js`); color fijo por entidad (p. ej. por categoría de menú usar `--cat-*`). |
| `AdminLayout` `<Mountain color="#1c1917">`, `BrandMark color="#fff"` | íconos de marca | | ícono SC con `color="#2C1505"` (sobre `--cta`) / `#fff` |

---

## 16. Accesibilidad (requisitos que el patrón ya cumple y deben conservarse)

1. **Skip links**: `.skip-link` a `#main` (público) y `#adm-content` (panel).
2. **Gestión de foco en navegación**: `<main tabIndex={-1}>` recibe foco al cambiar de ruta (público, salvo carga inicial) y `.adm-content` en el panel; sin anillo para foco programático.
3. **Modales/Drawers**: `role="dialog" aria-modal="true"`, `aria-labelledby`/`aria-describedby`, `useFocusTrap` (pila, Tab cíclico, Esc, retorno de foco, bloqueo de scroll), portal a `body`, `data-autofocus` para el botón por defecto.
4. **Sidebar móvil del panel** = diálogo modal cuando está abierto (`role=dialog` condicional), cerrado queda fuera del orden de Tab (`visibility: hidden`), velo `button` con `tabIndex={-1}`.
5. **Menú de cuenta** como *disclosure* (`aria-expanded`, `aria-controls`), no `role=menu`.
6. **Formularios**: `Field` conecta `label/htmlFor`, `aria-required`, `aria-invalid`, `aria-describedby` solo a elementos existentes, error con `role="alert"`; `RequiredLegend` una vez por formulario; `noValidate` + validación propia con mensajes que dicen qué falta.
7. **Botones de solo ícono** siempre con `aria-label` (y `data-tip` para tooltip visual); íconos decorativos `aria-hidden="true"`.
8. **Grupos de filtro**: `role="group"` + `aria-pressed` (nunca `role="tab"` sin panel).
9. **Tablas**: `caption.sr-only`, `th scope="col"`, contenedor desplazable enfocable (`tabIndex=0`, `role="region"`, `aria-label`).
10. **Estados vivos**: `Spinner` con label `role="status"`; toasts `status`/`alert`; `Qty` con `<output aria-live="polite">`; `aria-busy` en la rejilla de KPIs.
11. **Gráficas**: alternativa en tabla (botón «Ver tabla» `aria-pressed`) + `role="img"` con `aria-label` resumen.
12. **Color nunca solo**: badges de estado con ícono + texto.
13. **Contraste**: texto ≥ 4.5:1, bordes de control ≥ 3:1, foco ≥ 3:1 (variante clara sobre superficies oscuras).
14. **Objetivos táctiles** ≥ 44×44 en `pointer: coarse`.
15. `prefers-reduced-motion` respetado globalmente.
16. Atajo de teclado `/` → buscador (`[data-shortcut-search]` o `#sb-q`).
17. Pruebas e2e con axe (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`), sin violaciones `critical|serious`.

---

## 17. Responsive (breakpoints usados)

| Breakpoint | Efecto |
|---|---|
| `≤ 1180px` | `.adm-two` → 1 columna |
| `≤ 1100px` | `.adm-split` → 1 columna |
| `≤ 1024px` | Panel: sidebar fuera de pantalla + botón hamburguesa + overlay; paddings reducidos |
| `≤ 1000px` | Detalle/checkout a 1 columna, barras fijas inferiores; `.charts-grid` 1 col; `scroll-padding-bottom` |
| `≤ 960px` | Filtros del catálogo en pantalla completa |
| `≤ 900px` | Header: oculta `.main-nav`, muestra `.menu-toggle`, `.hide-mobile` oculto; `.auth-visual` oculto; trust 2 col; region 2 col; contact 1 col |
| `≤ 860px` | Buscador 2 columnas |
| `≤ 800px` | Footer 2 columnas (marca a ancho completo); help 1 col; steps-how 1 col |
| `≤ 760px` | Velo del hero uniforme; grid de tarjetas `minmax(min(100%, 220px), 1fr)`; reservas/listas compactas; tablas altas sin scroll propio |
| `≤ 640px` | Modales como hoja inferior; `.form-grid` 1 col; ocupación compacta |
| `≤ 560px` | Dashboard compacto, quick-grid 2 col; reseñas 1 col; `RankChart` angosto se decide por ancho del contenedor (<560px) |
| `≤ 487px` | Fotos de tarjeta 16:10 |
| `≤ 480px` | Tabs envuelven; acciones de checkout apiladas |
| `≤ 440px` | `.hide-xs` oculto; header compacto |
| `≤ 400px` | Widget de reserva compacto |
| `pointer: coarse` / `hover: none` | 44px mínimos; overlay de tarjetas admin solo con toque (`.tapped`) |
| Matriz e2e | iPhone SE (375×667) y reflow a **320px** sin scroll horizontal, iPhone 13, Pixel 5, iPad Mini |

Clases utilitarias responsive: `.hide-mobile` (≤ 900px), `.hide-xs` (≤ 440px), `.solo-tactil` (solo `pointer: coarse`).

---

## 18. Scripts, pruebas y e2e

- `scripts/prerender.mjs`: tras `vite build`, lee `dist/index.html` como plantilla y por cada ruta pública estática (y cada elemento del catálogo vía API, con timeout 20 s y sin fallar el build) escribe `dist/<ruta>/index.html` reemplazando `<title>`, `description`, `canonical`, `og:*`, `twitter:*`, inyecta JSON-LD y un `<main class="container prerender">` con el contenido; quita la precarga `data-hero` fuera de `/`; regenera `sitemap.xml`. Variables: `SITE_URL`, `VITE_API_URL`. SC: rutas `/menu`, `/ayuda`, `/contacto`, `/reservar-mesa` y un HTML por plato (`@type: 'MenuItem'`, `offers.price`) o `Restaurant` en `/`.
- `scripts/presupuesto.mjs`: mide `dist/` con gzip: JS inicial ≤ 200 KB, CSS inicial ≤ 40 KB, hero AVIF 1280 ≤ 60 KB, fuentes ≤ 120 KB y ≤ 4 archivos, 0 hojas externas. `process.exit(1)` si se supera.
- `tests/*.test.js` (`node:test` + `assert/strict`): prueban `format.js`, `validation.js`, `fotos.js` (normalizan espacios duros de Intl: `s.replace(/[\u00a0\u202f]/g, ' ')`).
- `e2e/api-simulada.js`: `simularApi(page, { usuario })` intercepta `/api/v1/*` con fixtures JSON, inyecta un JWT falso en `sessionStorage` (`addInitScript`), responde CORS; exporta `CLIENTE`, `ADMIN`, `enDias`. `e2e/movil.spec.js`: sin scroll horizontal + axe por página pública, reflow 320px, peso del hero, srcset de tarjetas, checkout móvil, trampa de foco del menú del panel (25 Tabs dentro de `#adm-sidebar`, Esc cierra y devuelve foco a «Abrir menú»), validación en vivo del correo.

---

## 19. Checklist de implementación (orden sugerido)

1. Crear `migracion/frontend/` con la configuración de §2 (package.json, vite, eslint, index.html, public/, vercel.json, .env.example).
2. Copiar `src/styles/*.css` de DescubreEC y aplicar §15 (tokens + literales). Añadir `--font-brand`. Fuentes SC en `src/assets/fonts` + `fonts.css`.
3. Copiar `src/utils/` (format, validation, lazyRecarga, teclado, icons, fotos) y adaptar mapas de dominio.
4. `src/api/client.js` con `api()`, `ApiError`, `tokenStore` (`syc_token`), `usuarioDelToken`, `sesionInicial`, y los objetos de recurso SC (alineados con la spec del backend). DPoP opcional.
5. Contextos: Toast → Auth (roles SC, `isStaff = rol !== 'usuario'`) → Cart (patrón Favorites).
6. `components/ui.jsx` copiado **literal** (cambiar solo `usePageTitle`).
7. `PublicLayout`, `AuthForms` (sin Google salvo decisión), `PlatoCard`, `SearchBar`.
8. `App.jsx` + `main.jsx` con rutas SC, `lazyRecarga`, `RequireAuth`, `PRECARGA`.
9. Panel: `AdminLayout` (NAV SC + counts), `Dashboard`, y cada módulo con la plantilla §8.2; `charts.jsx` y `excel.js` literales (re-mapear `SERIES`/`INK`).
10. Páginas públicas SC (Home con hero, Menú, Checkout, Confirmación, Mis pedidos, Reservar mesa, Ayuda, Contacto, Login, Registro, Perfil, 404).
11. `tests/` y `e2e/` adaptados; `npm run lint && npm test && npm run build && npm run presupuesto`.


---

## 20. ADENDA del crítico de completitud (manda sobre §1–§19 si hay conflicto)

Esta adenda se escribió contrastando este documento con el código real de `DescubreEC/frontend`, con 03 §17 (la API canónica), con 04 y 05, y con el sitio estático (`Sal-y-Canela/index.html`, `sw.js`, `assets/styles.css`). Las propuestas de §1.1, §3.3, §4.5, §5.2 y §8.1 que contradicen lo que sigue quedan **anuladas**.

### 20.1 Scopes reales (anula la "propuesta SC" de §5.2 y los scopes del NAV de §8.1)

Los scopes son los de la base y el backend (03 §4.1). **No existen** `menu:read`, `pedidos:manage`, `caja:operate`, `cocina:view`, `catalogo:write`, `rrhh:manage` ni `reportes:read`. Los válidos son:

`catalogo:leer`, `catalogo:escribir`, `pedidos:leer`, `pedidos:crear`, `pedidos:cobrar`, `pedidos:anular`, `pedidos:gestionar`, `caja:gestionar`, `empleados:leer`, `empleados:gestionar`, `rrhh:gestionar`, `mensajes:leer`, `asistencia:propia`, `admin:full`.

Se copian como constante en `src/utils/scopes.js`:

```js
export const SCOPES = {
  CATALOGO_LEER: 'catalogo:leer', CATALOGO_ESCRIBIR: 'catalogo:escribir',
  PEDIDOS_LEER: 'pedidos:leer', PEDIDOS_CREAR: 'pedidos:crear', PEDIDOS_COBRAR: 'pedidos:cobrar',
  PEDIDOS_ANULAR: 'pedidos:anular', PEDIDOS_GESTIONAR: 'pedidos:gestionar', CAJA_GESTIONAR: 'caja:gestionar',
  EMPLEADOS_LEER: 'empleados:leer', EMPLEADOS_GESTIONAR: 'empleados:gestionar', RRHH_GESTIONAR: 'rrhh:gestionar',
  MENSAJES_LEER: 'mensajes:leer', ASISTENCIA_PROPIA: 'asistencia:propia', ADMIN: 'admin:full',
};
```

### 20.2 Panel: NAV definitivo y rutas (anula §3.3 "Rutas propuestas" y §8.1 "SC (propuesta)")

Las pantallas operativas (Caja, Cocina y Mesero) viven **dentro del panel** (`AdminLayout`), igual que los módulos de operador de DescubreEC. No van como páginas públicas sueltas (anula 05 §5–§7 en cuanto a la ruta, no en cuanto al comportamiento).

```js
// src/admin/AdminLayout.jsx
export const NAV = [
  { group: 'GENERAL', items: [
    { to: '/admin', end: true, label: 'Dashboard', icon: LayoutGrid, scope: SCOPES.ADMIN },
  ] },
  { group: 'OPERACIÓN', items: [
    { to: '/admin/caja',    label: 'Caja',    icon: Wallet,        scope: SCOPES.CAJA_GESTIONAR, badge: 'pendientes' },
    { to: '/admin/mesero',  label: 'Mesas',   icon: Armchair,      scope: SCOPES.PEDIDOS_CREAR,  rolesSolo: ['mesero','cajero','administrador'] },
    { to: '/admin/cocina',  label: 'Cocina',  icon: ChefHat,       scope: SCOPES.PEDIDOS_GESTIONAR, badge: 'pendientes' },
    { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList, scope: SCOPES.ADMIN, badge: 'pendientes' },
    { to: '/admin/gastos',  label: 'Gastos',  icon: Receipt,       scope: SCOPES.CAJA_GESTIONAR },
  ] },
  { group: 'CATÁLOGO', items: [
    { to: '/admin/productos', label: 'Productos',    icon: UtensilsCrossed, scope: SCOPES.CATALOGO_ESCRIBIR },
    { to: '/admin/stock',     label: 'Stock',        icon: Package,         scope: SCOPES.CATALOGO_ESCRIBIR, badge: 'stockBajo' },
    { to: '/admin/menu-dia',  label: 'Menú del Día', icon: CalendarDays,    scope: SCOPES.CATALOGO_ESCRIBIR },
    { to: '/admin/recetas',   label: 'Recetas',      icon: BookOpen,        scope: SCOPES.EMPLEADOS_LEER, scopeAlt: SCOPES.PEDIDOS_GESTIONAR },
  ] },
  { group: 'PERSONAS', items: [
    { to: '/admin/empleados', label: 'Empleados',         icon: IdCard,  scope: SCOPES.EMPLEADOS_GESTIONAR },
    { to: '/admin/clientes',  label: 'Clientes',          icon: Users,   scope: SCOPES.ADMIN },
    { to: '/admin/rrhh',      label: 'Recursos Humanos',  icon: Banknote, scope: SCOPES.RRHH_GESTIONAR },
  ] },
  { group: 'ANÁLISIS', items: [
    { to: '/admin/reportes',  label: 'Reportes',  icon: BarChart3, scope: SCOPES.ADMIN },
    { to: '/admin/consultas', label: 'Consultas', icon: Search,    scope: SCOPES.ADMIN },
    { to: '/admin/mensajes',  label: 'Mensajes',  icon: Mail,      scope: SCOPES.MENSAJES_LEER, badge: 'unread' },
  ] },
];
```

**Reglas del filtro:**

- Un ítem se muestra si `hasScope(i.scope) || (i.scopeAlt && hasScope(i.scopeAlt))`.
- Si el ítem tiene `rolesSolo`, además debe cumplirse `rolesSolo.includes(user.rolActivo)`. Así el cocinero no ve "Mesas".
- Reportes y Consultas llevan `admin:full`, aunque el backend también permite `caja:gestionar`, porque en el estático solo los ve el administrador.

**Ruta de inicio por rol** (reemplaza a `redirectFor` de §3.4). Se aplica tras el login, tras `switch-role` y en `/admin` index cuando el usuario no tiene `admin:full`:

```js
export const INICIO_POR_ROL = { administrador: '/admin', cajero: '/admin/caja', mesero: '/admin/mesero', cocinero: '/admin/cocina', usuario: '/' };
```

`Dashboard` comprueba `hasScope('admin:full')`. Si no lo tiene, hace `<Navigate to={INICIO_POR_ROL[user.rolActivo]} replace />`.

**`RequireScope`:** se agrega en `pages/MiscPages.jsx` y es **obligatorio**. El panel tiene pantallas operativas, así que no basta con el 403 de la API:

```jsx
export function RequireScope({ scope, children }) {
  const { hasScope } = useAuth();
  if (hasScope(scope)) return children;
  return (
    <Alert tone="warning" title="Acceso restringido">
      <p>Tu rol actual no tiene acceso a esta sección.</p>
    </Alert>
  );
}
```

Cada `<Route>` del panel envuelve su elemento con el scope de su ítem de NAV.

**Rutas definitivas (`App.jsx`):**

| Ruta | Componente | Archivo | Carga |
|---|---|---|---|
| `/` | `Home` (hero + menú del día + carta completa con barra de filtros + contacto) | `pages/Home.jsx` | eager |
| `/menu` | `Menu` (carta sin hero, `?q=&categoria=`) | `pages/Menu.jsx` | lazy |
| `/pantalla-menu` | `PantallaMenu` (TV del local, fuera de `PublicLayout`, ver §20.12) | `pages/PantallaMenu.jsx` | lazy |
| `/mis-pedidos` | `MisPedidos` (RequireAuth; `GET /pedidos/mios`) | `pages/MisPedidos.jsx` | lazy |
| `/perfil` | `Profile` (RequireAuth; datos de `/auth/me` + cambiar contraseña) | `MiscPages.jsx` | eager |
| `/contacto` | `Contact` (mismo componente que la sección de Home) | `MiscPages.jsx` | eager |
| `/privacidad` | `Privacidad` (texto de `Sal-y-Canela/privacidad.html`) | `MiscPages.jsx` | eager |
| `/ingresar` | `Login` | `MiscPages.jsx` | eager |
| `/registro` | `Register` | `MiscPages.jsx` | eager |
| `*` | `NotFound` | `MiscPages.jsx` | eager |
| `/login`, `/caja`, `/cocina` | Redirecciones de compatibilidad: `<Navigate to="/ingresar">`, `<Navigate to="/admin/caja">`, `<Navigate to="/admin/cocina">` | `App.jsx` | — |
| `/admin/*` | Las 16 rutas del NAV | `admin/*.jsx` | lazy |

No hay `/checkout`, `/reservar-mesa`, `/ayuda` ni `/favoritos`: el pedido se confirma en el `Drawer` del carrito, como hoy. Las páginas `/admin/reservas`, `/admin/mesas`, `/admin/usuarios`, `/admin/cierres`, `/admin/ingredientes` y `/admin/categorias` **no se crean**, porque no tienen backend (03 §17.2, "fuera de alcance").

- Las categorías se crean desde Productos con el modal "Nueva categoría".
- Los cierres se ven en Caja (§7.5 de 05) y en Reportes → Control de Caja.

### 20.3 Archivos del panel (mapeo final)

| Archivo | Exporta | Spec de comportamiento |
|---|---|---|
| `admin/AdminLayout.jsx` | `NAV`, `AdminCtx`, `useAdmin`, default | §8.1 + §20.2 + §20.9 |
| `admin/Dashboard.jsx` | default | 04 §7.3 + tarjeta "Menú de hoy" (05 §11) |
| `admin/CajaAdmin.jsx` | default | 05 §7. Usa `admin/caja/ModalPago.jsx`, `ModalDividirCuenta.jsx`, `ModalCorreoNota.jsx`, `ModalPostCobro.jsx`, `CierreCaja.jsx`, `CobradosHoy.jsx` y `ModalAnular.jsx` |
| `admin/MeseroAdmin.jsx` | default | 05 §5. Usa `admin/mesero/PopoverLinea.jsx` |
| `admin/CocinaAdmin.jsx` | default | 05 §6 + 04 §6.6 |
| `admin/PedidosAdmin.jsx` | default | 05 §10, siguiendo la plantilla §8.2 |
| `admin/ProductosAdmin.jsx` | default + `CategoriaModal` | 04 §7.4 + 05 §3.2. Grid de tarjetas `adm-card` de §8.2 regla 9, agrupado por categoría en el orden `_CATS_ORDER` |
| `admin/StockAdmin.jsx` | default | 04 §7.6 |
| `admin/MenuDiaAdmin.jsx` | default | 05 §11 |
| `admin/RecetasAdmin.jsx` | default | 04 §7.8. El botón "Nueva" y "Eliminar" solo se muestran con `admin:full` |
| `admin/PeopleAdmin.jsx` | `EmpleadosAdmin`, `ClientesAdmin` | 04 §7.9 / §7.10. Clientes agrega un `Switch` activo/inactivo (`PATCH /customers/:id/estado`) |
| `admin/RrhhAdmin.jsx` | default | 04 §7.11 + 03 §17.9. Pestañas: Asistencia, Adelantos, Saldos pendientes, Descuentos (con "Registrar descuento"), Nómina (prellenada con `payroll-preview`) e Historial de pagos |
| `admin/ReportesAdmin.jsx` | default | 05 §8 |
| `admin/ConsultasAdmin.jsx` | default | 05 §9 |
| `admin/GastosAdmin.jsx` | default | 04 §7.13 + 05 §12 |
| `admin/MensajesAdmin.jsx` | default | 04 §7.14, con el markup `.msg` de §14 |
| `admin/charts.jsx` | §8.5 | colores en §20.13 |
| `admin/excel.js` | `exportXlsx` | §20.13 |
| `admin/excelMarca.js` | 05 §8.10 | literal |

Contadores de `refreshCounts`, con `AdminCtx`:

| Clave | Fuente | Condición |
|---|---|---|
| `pendientes` | `GET /pedidos/activos` → `length` | si tiene `pedidos:leer` |
| `unread` | `GET /messages/unread-count` → `count` | si tiene `mensajes:leer` |
| `stockBajo` | `GET /platos` → cantidad con `disponible && stock <= 5` | si tiene `catalogo:escribir` |

Se refrescan al montar, cada 30 s y al recibir `orders:changed`, `stock:changed` o `products:changed` por WebSocket (§20.7).

### 20.4 Contrato de auth y `AuthContext` (anula §4.5 `Auth.login(email,…)`, §4.6 y §5.2 donde chocan)

- **Login:** `POST /auth/login` con `{ usuario, password }`. El campo acepta usuario o correo; la etiqueta es «Usuario o correo» y **no** se aplica `mascaraCorreo`.
- **Respuesta de login, registro y `switch-role`:** `{ token, expiraEn, usuario }`. `usuario` tiene la forma de 04 §4.1: `{ id, usuario, nombre, apellido, email, telefono, activo, roles[], rolActivo, scope[] }`.
- **`usuarioDelToken(token)`** devuelve `{ id: p.sub, nombre: p.nombre, email: p.email, roles: p.roles ?? [], rolActivo: p.rolActivo, scope: p.scope ?? [], _provisional: true }`.

```jsx
export const ROL_LABEL = { administrador: 'Administrador', cajero: 'Cajero', mesero: 'Mesero', cocinero: 'Cocina', usuario: 'Cliente', invitado: 'Invitado' };
// dentro de AuthProvider:
const applySession = (res) => { tokenStore.set(res.token); setUser(res.usuario); return res.usuario; };
const value = useMemo(() => ({
  user, loading, isAuth: !!user,
  isStaff: !!user && user.rolActivo !== 'usuario',
  isAdmin: !!user?.scope?.includes('admin:full'),
  hasScope: (s) => !!user?.scope?.includes(s),
  login: async (usuario, password) => applySession(await Auth.login(usuario, password)),
  register: async (data) => applySession(await Auth.register(data)),
  switchRole: async (rol) => applySession(await Auth.switchRole(rol)),
  refresh: async () => setUser(await Auth.me()),
  logout,
}), [user, loading, logout]);
```

- En el JSX de §7.1 y §8.1, todo `user.rol` se reemplaza por `user.rolActivo`. `ROL_LABEL[user.rolActivo]` sirve para la etiqueta.
- **Color del avatar:** se define por `user.roles[0]`, no por el rol activo (regla del estático, `index.html` ~L4690). Clases `avatar rol-<rol>`, con los colores de 04 §5: mesero `#2E7A5B`, cajero `#C4890A`, administrador `#7A2215`, cocinero `#2563A8` y usuario `var(--cinnamon)`.
- **`RegisterForm`:** campos `usuario` (3–30, `/^[a-zA-Z0-9._-]+$/`), `nombre`, `apellido`, `email` (opcional), `telefono` (opcional, `RE_TELEFONO`), `password` y `terms`.
  - La contraseña mínima es de **4** caracteres, regla real del backend (03 §4.4). El checklist `pw-rules` muestra solo «Al menos 4 caracteres». No se exige letra más número; si se quiere ser más estricto, es una decisión aparte y debe cambiar en backend y frontend a la vez.
- **Sin Google:** no se crea `GoogleButton` ni `utils/google.js`.
- **Sin cuentas de prueba:** se quita `<details className="demo-box">`. Este sistema es producción real.

### 20.5 Almacenamiento local (una sola convención)

| Clave | Dónde | Contenido |
|---|---|---|
| `salycanela_token` | `sessionStorage` (por pestaña, como DescubreEC y 04 §4.1) | JWT. **No** se usa `syc_token`. |
| `salycanela_orden` + `salycanela_last_updated` | `localStorage` (regla del estático, 05 §2.2: el cliente no pierde el carrito al cerrar la pestaña) | Carrito |
| `sc_fondo_inicial_hoy` | `localStorage` | `{ fecha, monto }` (05 §7.5) |
| `recarga-por-version` | `sessionStorage` | §3.2 |

`CartContext.jsx` (reemplaza a `FavoritesContext`; el patrón de toast con «Deshacer» se mantiene):

```js
// valor del contexto
{ items, count, total, abierto, abrir(), cerrar(),
  agregar(plato, exclusiones = [], paraLlevar = false, opcionesElegidas = []),   // usa lineKey/calcularPrecioConExclusiones de utils/reglasPedido.js
  cambiarCantidad(lineId, n), eliminar(lineId) /* toast info con acción Deshacer */, cambiarParaLlevar(lineId, bool), vaciar() }
// item: { lineId, id: plat_id, nombre, categoria, precioBase, precio, imagen, cantidad, exclusiones: [{id,nombre}], paraLlevar, opcionesElegidas: [{grupoId,grupoNombre,opcionId,opcionNombre}] }
// total = Math.round(items.reduce((s,i) => s + i.precio * i.cantidad, 0) * 100) / 100
```

Al enviar, el carrito se mapea al DTO de 03 §17.3:

```js
{
  items: items.map((i) => ({
    plat_id: i.id,
    cantidad: i.cantidad,
    para_llevar: i.paraLlevar,
    exclusiones: i.exclusiones.map((e) => e.id),
    opciones: i.opcionesElegidas.map((o) => ({ grupo_id: o.grupoId, grupo_nombre: o.grupoNombre, opcion_id: o.opcionId, opcion_nombre: o.opcionNombre })),
  })),
  paraLlevar,
  nombre,
  mesa,
}
```

### 20.6 `api/client.js`: cambios sobre §4

- `API_URL` por defecto: `'http://localhost:3001/api/v1'`. `.env.example` lleva `VITE_API_URL=http://localhost:3001/api/v1`.
- Sin DPoP: se borra `api/dpop.js` y `api()` queda sin las líneas `ligado`, `conPrueba` y `pruebaDpop`. Siempre `Authorization: Bearer <token>`.
- El `detail` del error se lee así: `data?.detail ?? data?.message ?? data?.error ?? 'Ocurrió un error inesperado.'`.
- **Descarga de binarios:** agregar `export async function descargar(path, nombre)`. Hace `fetch` con Bearer, obtiene el `blob` y lo descarga con `URL.createObjectURL` + `<a download>`. Lo usa `/reports/export.xlsx`. Si la respuesta no es `ok`, lanza `ApiError` con el JSON de error.
- **Objetos de recurso** (los paths exactos son los de 03 §17.2):

```js
export const Auth = { login: (usuario, password) => api('/auth/login', { method:'POST', body:{ usuario, password } }), register: (d) => api('/auth/register', { method:'POST', body:d }),
  me: () => api('/auth/me'), logout: () => api('/auth/logout', { method:'POST' }), switchRole: (rol) => api('/auth/switch-role', { method:'POST', body:{ rol } }),
  changePassword: (actual, nueva) => api('/auth/change-password', { method:'POST', body:{ actual, nueva } }) };
export const Catalogo = { categorias: () => api('/categorias'), crearCategoria: (d) => api('/categorias', { method:'POST', body:d }),
  platos: (todos = false) => api(`/platos${todos ? '?todos=true' : ''}`), crearPlato: (d) => api('/platos', { method:'POST', body:d }),
  actualizarPlato: (id, d) => api(`/platos/${id}`, { method:'PATCH', body:d }), eliminarPlato: (id) => api(`/platos/${id}`, { method:'DELETE' }),
  ajustarStock: (id, d) => api(`/platos/${id}/stock`, { method:'PATCH', body:d }), mesas: () => api('/mesas'), mesasOcupadas: () => api('/mesas/ocupadas') };
export const MenuDia = { dia: (fecha) => api(`/menu-dia${qs({ fecha })}`), rango: (desde, hasta) => api(`/menu-dia${qs({ desde, hasta })}`),
  guardar: (d) => api('/menu-dia', { method:'PUT', body:d }), eliminar: (fecha) => api(`/menu-dia/${fecha}`, { method:'DELETE' }) };
export const Pedidos = { crear: (d, idem) => api('/pedidos', { method:'POST', body:d, idempotencyKey: idem }), activos: () => api('/pedidos/activos'),
  mios: () => api('/pedidos/mios'), cobrados: (fecha) => api(`/pedidos/cobrados${qs({ fecha })}`), historial: (fecha) => api(`/pedidos/historial${qs({ fecha })}`),
  editarItems: (id, items) => api(`/pedidos/${id}/items`, { method:'PUT', body:{ items } }),
  prioridad: (id, prioridad) => api(`/pedidos/${id}/prioridad`, { method:'PATCH', body:{ prioridad } }),
  despachado: (id, despachado) => api(`/pedidos/${id}/despachado`, { method:'PATCH', body:{ despachado } }),
  cambiarMesa: (id, numero) => api(`/pedidos/${id}/mesa`, { method:'PATCH', body:{ numero } }),
  cobrar: (id, d, idem) => api(`/pedidos/${id}/cobrar`, { method:'POST', body:d, idempotencyKey: idem }),
  dividir: (id, items, idem) => api(`/pedidos/${id}/dividir`, { method:'POST', body:{ items }, idempotencyKey: idem }),
  anular: (id, motivo, idem) => api(`/pedidos/${id}/anular`, { method:'POST', body:{ motivo }, idempotencyKey: idem }),
  enviarNota: (id, d) => api(`/pedidos/${id}/email-receipt`, { method:'POST', body:d }) };
export const Caja = { gastos: (desde, hasta) => api(`/gastos${qs({ desde, hasta })}`), crearGasto: (d) => api('/gastos', { method:'POST', body:d }),
  eliminarGasto: (id) => api(`/gastos/${id}`, { method:'DELETE' }), categoriasGasto: () => api('/gastos/categorias'),
  crearCategoriaGasto: (nombre) => api('/gastos/categorias', { method:'POST', body:{ nombre } }),
  resumen: (fecha) => api(`/cash/summary${qs({ fecha })}`), cierre: (fecha) => api(`/cash/close${qs({ fecha })}`),
  cerrar: (d, idem) => api('/cash/close', { method:'POST', body:d, idempotencyKey: idem }) };
export const Empleados = { list: () => api('/employees'), meseros: () => api('/employees/meseros'), create: (d) => api('/employees', { method:'POST', body:d }),
  update: (empId, d) => api(`/employees/${empId}`, { method:'PATCH', body:d }), remove: (empId) => api(`/employees/${empId}`, { method:'DELETE' }),
  clientes: () => api('/customers'), estadoCliente: (usuId, activo) => api(`/customers/${usuId}/estado`, { method:'PATCH', body:{ activo } }) };
export const Asistencia = { hoy: () => api('/attendance/today'), marcar: () => api('/attendance', { method:'POST' }), list: (desde, hasta) => api(`/attendance${qs({ desde, hasta })}`) };
export const Rrhh = { adelantos: () => api('/employees/advances'), crearAdelanto: (usuId, d) => api(`/employees/${usuId}/advances`, { method:'POST', body:d }),
  saldos: () => api('/employees/pending-balances'), crearSaldo: (usuId, d) => api(`/employees/${usuId}/pending-balances`, { method:'POST', body:d }),
  descuentos: (desde, hasta, usuId) => api(`/employees/discounts${qs({ desde, hasta, usuId })}`), crearDescuento: (usuId, d) => api(`/employees/${usuId}/discounts`, { method:'POST', body:d }),
  preview: (usuId, desde, hasta) => api(`/employees/${usuId}/payroll-preview${qs({ desde, hasta })}`),
  pagar: (usuId, d, idem) => api(`/employees/${usuId}/payroll`, { method:'POST', body:d, idempotencyKey: idem }), pagos: (desde, hasta) => api(`/employees/payroll${qs({ desde, hasta })}`) };
export const Recetas = { list: () => api('/recipes'), get: (id) => api(`/recipes/${id}`), create: (d) => api('/recipes', { method:'POST', body:d }), remove: (id) => api(`/recipes/${id}`, { method:'DELETE' }) };
export const Mensajes = { send: (d) => api('/messages', { method:'POST', body:d }), list: () => api('/messages'), leer: (id) => api(`/messages/${id}/read`, { method:'PATCH' }), noLeidos: () => api('/messages/unread-count') };
export const Reportes = { periodo: (desde, hasta) => api(`/reports/periodo${qs({ desde, hasta })}`), cuadre: (fecha) => api(`/reports/cuadre${qs({ fecha })}`),
  consultas: (desde, hasta) => api(`/reports/consultas${qs({ desde, hasta })}`), dashboard: (desde, hasta) => api(`/reports/dashboard${qs({ desde, hasta })}`) };
export const Push = { clave: () => api('/push/vapid-public-key'), suscribir: (d) => api('/push/subscribe', { method:'POST', body:d }), llamarMesero: (meseroId) => api('/tables/call-waiter', { method:'POST', body:{ meseroId } }) };
```

### 20.7 Tiempo real (no existe en DescubreEC; nuevo con el mismo estilo)

**`src/api/realtime.js`**

```js
import { API_URL, tokenStore } from './client';
const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws';
export function conectarTiempoReal(onMensaje, onEstado = () => {}) {
  let ws, intento = 0, cerrado = false, timer;
  const abrir = () => {
    const t = tokenStore.get(); if (!t || cerrado) return;
    ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(t)}`);
    ws.onopen = () => { intento = 0; onEstado('conectado'); };
    ws.onmessage = (e) => { try { onMensaje(JSON.parse(e.data)); } catch { /* ignorar */ } };
    ws.onclose = (e) => {
      onEstado('desconectado');
      if (cerrado || e.code === 1008 || e.code === 4001) return;           // sesión inválida: no reintentar
      timer = setTimeout(abrir, Math.min(30_000, 1000 * 2 ** intento++));  // backoff 1s..30s
    };
  };
  abrir();
  return () => { cerrado = true; clearTimeout(timer); ws?.close(); };
}
```

**`src/context/RealtimeContext.jsx`**

- Provider: va dentro de `AuthProvider` y conecta solo si `isStaff`. Cuando llega `session:revoked`, llama a `logout(true)` y muestra el toast warning «Tu cuenta fue desactivada. Contacta al administrador.».
- Expone `useCanal(canal, handler)`, que es un `useEffect` que se suscribe a un `EventTarget` interno, y el valor `estado`.
- **Fallback:** las pantallas Caja, Cocina, Mesero y Pedidos siguen haciendo polling: 15 s en Caja y Pedidos, 10 s en Cocina. El polling solo corre mientras `estado !== 'conectado'`; con el socket conectado, recargan al recibir `orders:changed`.
- **Orden de providers** (reemplaza a §3.1): `BrowserRouter > ToastProvider > AuthProvider > RealtimeProvider > CartProvider > ConfirmProvider > App`.

### 20.8 Push del "Llamar mesero" (no existe en DescubreEC)

- **`public/sw.js`:** se copia **literal** de `Sal-y-Canela/sw.js`, con un único cambio: `icon: '/favicon.svg'`. No cachea nada.
- **`src/utils/push.js`:** exporta `activarPushMesero()`. Corre solo cuando `user.rolActivo === 'mesero'` y existen `serviceWorker` y `PushManager`. Pasos:
  1. `Push.clave()`. Si `key` es null, termina.
  2. `navigator.serviceWorker.register('/sw.js')`.
  3. `pushManager.getSubscription() ?? subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) })`.
  4. `Push.suscribir({ endpoint, p256dh, auth })`. Las claves salen de `sub.toJSON().keys`.
- `urlBase64ToUint8Array` se copia del estático (`index.html` ~L5180).
- **En vivo:** `MeseroAdmin` escucha `useCanal('waiter:called', ({ meseroId }) => …)`. Si `meseroId === user.id` o `meseroId === null`:
  - reproduce un beep con WebAudio,
  - muestra `new Notification('🔔 Caja te está llamando', { body: 'Acércate al despacho' })` si hay permiso,
  - y lanza un toast warning con el mismo texto.
- **Botón «Llamar mesero»** en Caja y Cocina: abre un `Modal` con `Empleados.meseros()` (avatar con inicial + nombre). Al elegir llama a `Push.llamarMesero(usuId)`, muestra el toast `🔔 Llamando al mesero…` y bloquea el botón 8 s.

### 20.9 Topbar del panel y header público: elementos de Sal y Canela que faltaban

En `adm-topbar-right` (y en el `UserMenu` público cuando `isStaff`):

1. **Marcar asistencia**: solo con `hasScope('asistencia:propia')`.
   - Al montar llama a `Asistencia.hoy()`. Según la respuesta, el botón muestra ⏰ «Marcar entrada», 🚪 «Marcar salida» o ✅ «Asistencia de hoy completa» (deshabilitado).
   - Antes de marcar pide confirmación con `useConfirm`: título `¿Deseas registrar tu hora de entrada|salida?` y mensaje `Se registrará la hora actual: <strong>HH:MM</strong>.`, `confirmText: 'Sí, registrar'`.
   - Después de marcar la entrada, el botón queda deshabilitado 10 s.
   - Toasts: `🕐 Entrada registrada ✓` / `🕐 Salida registrada ✓`.
   - Fuente: `index.html` L4536-4660.
2. **Cambiar de modo**: solo si `user.roles.length > 1`. El texto es `Cambiar a <ROL_LABEL[otroRol]>`, con ícono 🍽️ si el rol destino es mesero y 🧾 si es cajero. Llama a `switchRole(otroRol)` y luego a `navigate(INICIO_POR_ROL[otroRol])`. Fuente: `index.html` ~L4670.
3. El chip de usuario (`adm-topbar-user`) muestra `primer nombre · ROL_LABEL[rolActivo]`.

### 20.10 Mapas de dominio en `utils/format.js` (anula el ejemplo `STATUS` de §6.2)

```js
export const STATUS = {
  pendiente:  { label: 'Pendiente',  tone: 'warning' },
  en_proceso: { label: 'En cocina',  tone: 'info' },
  cobrado:    { label: 'Cobrado',    tone: 'success' },
  anulado:    { label: 'Anulado',    tone: 'danger' },
};
export const METODO_PAGO = { met001: 'Efectivo', met002: 'Tarjeta de crédito', met003: 'Tarjeta de débito', met004: 'Transferencia' };
export const METODO_COLOR = { Efectivo: '#16a34a', Transferencia: '#5b7fa6', 'Tarjeta de crédito': 'var(--brown-dark)', 'Tarjeta de débito': 'var(--brown-dark)', Mixto: '#a8441a' };
export const GASTO_METODO = { efectivo: { label: 'Efectivo', color: '#16a34a' }, transferencia: { label: '🔄 Transferencia', color: '#2563eb' }, externo: { label: '💳 Externo', color: '#9333ea' } };
export const fechaLocalISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const sinPL = (s) => (s ?? '').replace(/^PL:/, '');
export const textoMesa = (p) => (p.es_para_llevar ? '🛍 Para llevar' : `🍽️ Mesa ${p.mes_numero ?? '—'}`);
```

- `fmtMoney` se mantiene (Intl `es-EC`, USD).
- Los recibos y las notas usan `'$' + n.toFixed(2)`, como en el estático.
- Además se crean `utils/negocio.js` (05 §0: `RUC_NEGOCIO`, `DIRECCION_NEGOCIO`, `TELEFONO_NEGOCIO`), `utils/reglasPedido.js` (05 §2.1, literal), `utils/notaVenta.js` (05 §7.4) y `utils/scopes.js` (§20.1).

### 20.11 Tipografía (anula Playfair Display de §10 y §15.1)

Sal y Canela **no** usa Playfair: `assets/styles.css` solo usa `Inter` y `Dancing Script`.

```css
:root {
  --font-head: 'Inter', system-ui, sans-serif;     /* h1–h4, precios, KPIs (pesos 600–800) */
  --font-body: 'Inter', system-ui, sans-serif;
  --font-brand: 'Dancing Script', cursive;         /* logotipo y títulos de marca */
}
.brand span, .adm-brand-name, .hero h1, .section-title, .adm-welcome h2, .modal-head h2, .auth-form h1, .page-head h1, .drawer h2 { font-family: var(--font-brand); font-weight: 700; letter-spacing: 0; }
```

**`fonts.css`:** dos archivos autoalojados en `src/assets/fonts/`, con sus licencias OFL:

| Archivo | Fuente | Pesos |
|---|---|---|
| `inter-latin-wght.woff2` | Inter variable (de `@fontsource-variable/inter`) | 400–800 |
| `dancing-script-latin-wght.woff2` | Dancing Script variable (de `@fontsource-variable/dancing-script`) | 600–700 |

- El `<link rel="preload">` de `index.html` apunta a Inter.
- Se elimina Google Fonts, como hace DescubreEC.
- Presupuesto: 2 archivos, ≤ 120 KB en total.
- Tamaños de Dancing Script tomados de 04 §9.4:
  - logo: 1.6rem
  - hero h1: `clamp(2.2rem, 4.5vw, 3.4rem)`
  - `.section-title`: 1.7rem
  - `.adm-welcome h2`: 1.8rem
  - títulos de modal y drawer: 1.4rem
  - `.adm-brand-name`: 1.2rem
  - `.adm-topbar h1` queda en Inter, 1.4rem, peso 700.

### 20.12 Identidad visual pública de Sal y Canela dentro de la estructura de DescubreEC

Se conservan los componentes y clases de DescubreEC (`site-header`, `header-inner`, `brand`, `main-nav`, `a-card`, `site-footer`…) y se aplican **los colores y piezas de Sal y Canela** (04 §9).

**`.site-header` es oscuro**, como en el SC actual, no crema translúcido. Reglas que agrega `public.css`:

```css
.site-header { background: rgba(42,16,6,.97); color: var(--cream); box-shadow: 0 2px 16px rgba(20,6,1,.5); border-bottom: 0; }
@supports (backdrop-filter: blur(1px)) { .site-header { background: rgba(42,16,6,.9); backdrop-filter: saturate(160%) blur(10px); } }
.site-header .brand, .site-header .nav-link, .site-header .icon-btn { color: var(--cream); }
.site-header .nav-link:hover { background: rgba(253,246,238,.08); }
.site-header .nav-link.active { color: var(--cinnamon-lt); }
.site-header .brand b { color: var(--cinnamon-lt); }   /* "Sal <b>y</b> Canela" */
.site-header :focus-visible { outline-color: #F5C46B; }
```

- **`BrandMark`** muestra `<img src="/favicon.svg" width={size+16} height={size+16} alt="" />`, la taza del Anexo D de 04, en lugar de un ícono lucide.
- **Texto de marca:** `<span>Sal <b>y</b> Canela</span>` más `<small className="brand-sub">Restaurante</small>`.
- **`--bg`** = `#FDF6EE` (cream).
- **Hero de `Home`:** se usa el markup de SC (04 §6.1): `hero-corners`, `h1` «Sabor que <em>enamora el alma</em>», `hero-sep` y `hero-desc`. Las clases están en 04, Anexo B; se copian a `public.css` con el prefijo original. La foto es la de Unsplash de 04 §9.7.
  - La precarga `data-hero` de DescubreEC se adapta: `<link rel="preload" as="image" href="https://images.unsplash.com/photo-1506368249639-73a05d6f6488?w=1600&h=700&fit=crop&q=80&fm=webp" fetchpriority="high" data-hero>`.
  - No se generan imágenes locales del hero en v1.
- **Barra de filtros por categoría:** `.filter-bar-wrap`, `.filter-btn` y `--cat-c` de 04 §6.1, sticky en `top: var(--header-h)`, con fondo `#4a1e08`. Va en Home y en Menu.
- **`PlatoCard.jsx`:** usa la estructura `.a-card` de §7.3.
  - `a-card-badges`: badge de categoría con `--cat-c` y badges de stock "Agotado" / "Quedan N" (04 §6.1).
  - `a-card-foot`: precio `$X.XX <small>USD</small>` en `--cinnamon` y botón `btn btn-sm btn-cta` «Ordenar».
  - Si el plato tiene ingredientes excluibles o grupos de opciones, el botón abre `ModalPlato` (05 §3.3); si no, agrega directo.
  - Tarjeta agotada: clase `a-card--agotado` con `opacity:.75` y botón deshabilitado con el texto «Agotado».
  - Sin `fav-btn`.
- **`.btn-cta`:** `--btn-bg: var(--cinnamon); --btn-ink: #fff`, peso 700. El hover usa `#a8441a`.
  - El blanco sobre `#C8561A` da 4.4:1. El botón es texto de 600 o más y ≥ 0.95rem: se acepta, pero hay que verificarlo con axe. Si axe lo marca, usar `--primary` `#A9481A`.
- **Carrito:** `Drawer side="right"` con `label="Mi Orden"`. El contenido sigue 04 §6.2 más:
  - selector Mesa / Para llevar para staff (grid de mesas 1..12 con `Catalogo.mesasOcupadas()`),
  - nombre del invitado,
  - líneas en el formato de 05 §2.2.
  - El botón del header (`ShoppingBag` + `.fav-count`) dice «Mi Orden».
- **Contacto:** el markup y los textos de 04 §6.3 van dentro de una `section.section`. La validación de 04 §6.3 es literal, incluido el regex de correo restringido a gmail, yahoo, outlook y hotmail: es la regla del estático y el backend acepta cualquier correo válido.
- **Footer:** `site-footer` con `--sidebar` `#3B1A08`. Cuatro columnas:
  1. marca + «Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad.»
  2. Menú (Inicio, Carta, Menú del día)
  3. Contacto (dirección, teléfono, correo, horario de 04 §9.8)
  4. Legal (Privacidad)
  - Pie: `© {año} Sal y Canela · RUC 0601335128001`.
- **`PantallaMenu.jsx`** (`/pantalla-menu`, sin `PublicLayout`): copia de `Sal-y-Canela/pantalla-menu.html`.
  - Fondo `#3B1A08`; reloj, logo, «Menú del Día», fecha larga y 4 tarjetas (sopa, plato fuerte, ensalada, jugo) con imagen del plato o un fallback.
  - Datos: `MenuDia.dia(fechaLocalISO())` + `Catalogo.platos()` para las imágenes. Se refresca con `menu:changed` si hay socket y, si no, cada 60 s.
  - Copiar las clases `.pantalla-menu__*` de `assets/styles.css` a `public.css`.

### 20.13 Excel y gráficas: una sola librería, colores de marca (anula `xlsx` por CDN de §2.1 y `SERIES` de §15.3)

- **Dependencia:** `"xlsx-js-style": "1.2.0"` (npm), en lugar de `xlsx` por tarball de CDN. Se carga con `import('xlsx-js-style')`.
- **`excel.js` → `exportXlsx(filename, sheets)`:** misma firma que §8.4. Además aplica a la fila 1 el estilo `S.header` de `excelMarca.js` y deja `!cols` igual.
- **`excelMarca.js`:** literal de 05 §8.10. Los Excel de Reportes y Consultas (05 §8.10 y §9.9) se generan en el frontend.
- `GET /reports/export.xlsx` (servidor) se conserva por compatibilidad, pero ninguna pantalla nueva lo usa.
- **Gráficas:**

```js
export const SERIES = ['#C8561A', '#2E7A5B', '#3B1A08', '#C4890A', '#6B3015', '#2563A8'];   // canela, verde bfrías, café, dorado, café medio, azul (cocinero)
const INK = { primary: '#2C1505', secondary: '#7A5640', grid: '#EBD8C0' };
```

- Hay que validar los pares adyacentes (ΔE CVD ≥ 12.5) antes de cerrar. Las barras de Reportes usan los colores literales de 05 §8.4–§8.6 (`rgba(200,86,26,.85)`, `#3B1A08`).
- Cursor de `Tooltip`: `rgba(200,86,26,0.08)`.
- `ChartTooltip`: fondo `#3B1A08` y texto `#FDF6EE` (05 §8.4).

### 20.14 Despliegue del frontend (anula `vercel.json` de §2.8)

- Se despliega como sitio estático en Render (`render.yaml` de 01 B.9.8).
- `vercel.json` **no se crea**. Las cabeceras de §2.8 pasan a `headers:` de `render.yaml`.
- CSP, en la misma lista de headers, con `path: /*`:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https://images.unsplash.com https:; connect-src 'self' https://salycanela-api.onrender.com wss://salycanela-api.onrender.com; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`.
  - `img-src https:` se permite porque `plat_imagen` puede ser cualquier URL pegada por el admin.
- **Prerender** (`scripts/prerender.mjs`): solo para `/`, `/menu`, `/contacto` y `/privacidad`. JSON-LD `Restaurant` en `/` con dirección, teléfono, horario `Mo-Sa 07:00-18:00` y `servesCuisine: 'Ecuatoriana'`. No se genera una página por plato.
- **`robots.txt`:** `Disallow: /admin`, `/mis-pedidos`, `/perfil`, `/pantalla-menu`.

### 20.15 Pruebas del frontend adaptadas

- **`tests/`:** `reglasPedido.test.js` (los casos del checklist 05 §15: almuerzo sin sopa = −0.50, lineKey con opciones y para llevar), `format.test.js`, `validation.test.js` y `notaVenta.test.js` (numNota `NV-000123`).
- **`e2e/api-simulada.js`:**
  - Los fixtures `platos.json`, `categorias.json`, `menu-dia.json`, `pedidos-activos.json` y `auth-me.json` siguen las formas de 03 §17.
  - El JWT falso lleva `{ sub, nombre, roles, rolActivo, scope, exp }` y se guarda en `sessionStorage['salycanela_token']`.
  - El WebSocket se simula con `page.routeWebSocket` (Playwright ≥ 1.48) o se deja desconectado, lo que activa el polling.
- **`e2e/movil.spec.js`** cubre:
  - que no haya scroll horizontal en `/`, `/menu`, `/ingresar` y `/admin/caja` (cajero);
  - reflow a 320 px;
  - axe en las páginas públicas;
  - la trampa de foco del sidebar;
  - la tabla de Consultas en móvil (4 columnas fijas, 05 §9.8).

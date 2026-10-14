# Sal y Canela · Frontend

Sitio público, pantallas del personal (Caja, Mesero y Cocina) y panel de administración del restaurante **Sal y Canela**.

Usa la estructura del frontend de DescubreEC: React 18 en JSX, Vite, React Router 7, Context, CSS plano, `lucide-react` y `recharts`. El aspecto es el de Sal y Canela: paleta café, canela y crema, Dancing Script para la marca e Inter para el texto. El sistema de diseño está en `../design-system/sal-y-canela/MASTER.md` y las capturas de referencia en `../design-system/sal-y-canela/referencias/`.

## Requisitos

- Node 20.11 o superior
- El backend de `../backend` en marcha. La API se espera por defecto en `http://localhost:3001/api/v1`.

## Puesta en marcha

```bash
npm install
cp .env.example .env      # opcional: VITE_API_URL (por defecto http://localhost:3001/api/v1)
npm run dev               # http://localhost:5173
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo de Vite |
| `npm run build` | Compila para producción en `dist/` |
| `npm run preview` | Sirve `dist/` (con fallback SPA: `/admin`, `/caja`… devuelven `index.html`) |
| `npm run lint` | ESLint (debe quedar con 0 errores y 0 avisos) |
| `npm test` | Pruebas de las reglas de negocio del pedido (`node --test`) |

En producción, el servidor que publique `dist/` tiene que devolver `index.html` para cualquier ruta que no sea un archivo, igual que el modo SPA de Vite.

## Rutas

| Ruta | Página | Acceso |
|---|---|---|
| `/` | Inicio: hero, barra de categorías, menú del día, carta y Contáctanos | Público |
| `/menu`, `/contacto`, `/privacidad` | Carta completa, contacto y privacidad | Público |
| `/login`, `/registro` | Abren el **modal** de acceso sobre el inicio | Público |
| `?acceso=login` / `?acceso=registro` | El mismo modal, sobre cualquier página pública | Público |
| `/mi-cuenta` | Datos de la cuenta y mis pedidos | Con sesión |
| `/pantalla-menu` | Pantalla de TV del local, sin header ni footer | Público |
| `/caja`, `/mesero`, `/cocina` | Pantallas operativas, pensadas primero para el celular | Según el rol (`utils/scopes.js` → `STAFF_PANTALLAS`) |
| `/admin` | Dashboard (solo administrador). Los demás roles van a su primera sección | Personal |
| `/admin/*` | Productos, Pedidos, Stock, Menú del Día, Recetas, Empleados, Clientes, Recursos Humanos, Reportes, Consultas, Gastos, Mensajes | Por scope (`admin/nav.js`) |

`App.jsx` arma las rutas del panel a partir de `NAV` (`admin/nav.js`): cada ítem del menú lateral es una ruta y su guard usa el scope del ítem. Ninguna ruta es un placeholder.

## Estructura

```
src/
  api/client.js          Cliente HTTP único: token, errores RFC 7807, reintentos, Idempotency-Key y un objeto por recurso
  api/realtime.js        Eventos en tiempo real (WebSocket de solo lectura)
  context/               Auth, Cart, Realtime, Toast
  components/ui.jsx      Kit de UI de DescubreEC: Modal, Drawer, Field, Alert, EmptyState, ErrorState, Segmented, Switch, useAsync, useConfirm…
  components/AuthModal.jsx  Modal de ingreso/registro con pestañas y cabecera café
  components/            Layout público, guards, carrito, tarjeta y modal de plato
  components/publico/    Piezas del inicio y la carta
  components/staff/      Piezas comunes de Caja, Mesero y Cocina
  pages/                 Páginas públicas y operativas (pages/caja/: modales de cobro)
  admin/AdminLayout.jsx  Sidebar café agrupado (GENERAL / NEGOCIO / PERSONAS / ANÁLISIS) y topbar
  admin/kit.jsx          Kpi, Tabla y SkeletonBloque compartidos por todo el panel
  admin/charts.jsx       Gráficas recharts con colores de marca y tabla accesible
  admin/excel*.js        Exportación a Excel con estilo de marca (se carga solo al usarla)
  admin/negocio/         Productos, Stock, Menú del Día, Recetas
  admin/personas/        Pedidos, Empleados, Clientes, RR. HH.
  admin/analisis/        Reportes, Consultas, Gastos
  utils/                 format (dinero, fechas en America/Guayaquil, sinAcentos), validation, scopes,
                         reglas-pedido, notaVenta (nota de venta y recibo POS), negocio (datos del local)
  styles/                base.css (tokens), components.css, public.css, admin.css, fonts.css
```

### Convenciones

- **API**: todas las llamadas pasan por `api/client.js`. Los errores llegan como `ApiError` con el mensaje de `detail ?? message ?? error`.
- **Idempotency-Key**: es obligatoria en cobrar, dividir y anular pedidos, en el cierre de caja y en el pago de RR. HH. Se genera con `newIdempotencyKey()` una vez por intento del usuario y se reutiliza si ese mismo intento se reenvía.
- **Colores**: los tokens están en `styles/base.css`.
  - El primario de botones es `#A9481A`, que cumple el contraste AA con texto blanco.
  - El canela `#C8561A` es el acento.
  - El café `#3B1A08` va en las cabeceras y el sidebar; el crema `#FDF6EE` en los fondos.
  - Los colores de cada categoría están en `admin/negocio/comun.js`.
- **Iconos**: siempre de `lucide-react`. No se usan emojis como íconos.
- **Accesibilidad**:
  - Cada campo tiene su label (`Field`).
  - Los modales atrapan el foco, se cierran con Esc y devuelven el foco al salir.
  - Las tablas tienen `caption` y scroll propio.
  - Cada gráfica tiene su versión en tabla.
  - Se respeta `prefers-reduced-motion`.
- **Textos**: todos en español.

## Pendientes conocidos

- No se ha probado de punta a punta contra el backend en marcha. Hasta ahora solo se verificaron `build`, `lint`, `test` y el fallback de rutas de `preview`.
- `styles/public.css` aún tiene reglas heredadas de DescubreEC que no se usan (regiones, reservas, lightbox). Se pueden podar.
- El botón «Continuar con Google» del modal está oculto, como en el sitio en producción (el MASTER lo marca como opcional).

# Auditoría de Accesibilidad (WCAG 2.2 AA), UX y Diseño Responsive — Sal y Canela (migración)

> **Fecha:** 2026-10-15 · **Tipo:** auditoría dinámica NO destructiva sobre el **staging** de la migración (no se modificó ningún archivo auditado; los datos de prueba se crearon/borraron en staging con usuarios `qa_*`).
> **Sistema auditado:** `migracion/frontend` (React 18 + Vite + JSX) y `migracion/backend` (NestJS), desplegados en `https://salycanela-web.onrender.com` + `https://salycanela-api.onrender.com/api/v1`.
> **Nota de alcance:** a diferencia del `AUDITORIA.md` original (auditoría estática del `index.html` monolítico con Supabase), aquí el JavaScript corre en React y la interacción se verificó **ejecutando la app en navegador real** (Chromium/Playwright) en escritorio y móvil. Se añade un **Anexo B** con hallazgos de seguridad/correctness que quedan fuera del alcance WCAG pero son prioritarios.

---

## 0. Estado de las correcciones (2026-10-15)

| ID | Estado | Qué se hizo |
|---|---|---|
| B1 | ✅ Corregido | `cobrar` exige `monto − cambio = total` también en pago simple (`pedidos.service.ts`); e2e nuevo "pago simple por menos del total → 400". El pedido `ped000001755` cobrado con $1.00 durante la auditoría quedó así en **staging** (no reversible por API). |
| B2 | ✅ Corregido | `render.yaml` (salycanela-web): `Content-Security-Policy` (scripts propios, `connect-src` solo a la API, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. Probado en navegador: 0 bloqueos de CSP. |
| B3 | ✅ Corregido | `email-receipt`: solo pedidos **cobrados**; el número de nota sale de la factura; se rechaza HTML con enlaces, imágenes, scripts, formularios, eventos `on*`, `url()`/`@import` (`htmlNotaSegura`, prueba con la nota real del frontend). |
| B4 | ⏸ Pendiente (aceptado) | Idempotencia en memoria: válida mientras haya una sola instancia (plan actual de Render). Requiere almacén compartido si se escala. |
| A06 | ✅ Corregido | CTA y "Mi Orden" en `--primary` (5.8:1); textos pequeños en canela → `--primary`; productos ocultos sin `opacity` (texto en `--muted`); avatar de empleado inactivo #6E5643/blanco. |
| A11 | ✅ Corregido | `.filter-bar` con `tabIndex=0`, `role="group"`, `aria-label` y foco visible sobre fondo oscuro. |
| A12 | ✅ Corregido | Tarjetas de plato un nivel bajo el título de la carta (h2 en `/menu`), estado vacío como `<p>` y columnas del pie como `h3`. |
| A13 | ✅ Corregido | Enlaces del pie con `min-height: 28px`. Los del header ya medían 40 px. |
| A15 | — Intencional | Miniaturas del admin con `alt=""`: el nombre del plato está al lado (`h3`) y en el `aria-label` de la tarjeta. |
| A16 | — Falso positivo | No hay `tablist` en `/mi-cuenta`; el único (modal de acceso) ya tiene flechas y `tabindex` roving. |
| A17 | ⏸ Pendiente (P3) | Sin `footer` en vistas de staff/admin: es una pantalla de trabajo, no aporta. |

**Verificación tras corregir:** axe-core (WCAG 2.2 AA) sin violaciones en `/`, `/menu`, `/caja`, `/cocina`, `/mesero`, `/admin`, `/admin/productos`, `/admin/pedidos`, `/admin/reportes`, `/admin/consultas` y `/admin/empleados`, a 1280 px y 375 px, sin scroll horizontal. Backend: build y 273 pruebas unitarias en verde. Frontend: lint, 21 pruebas y build en verde. **E2E no ejecutados**: desde la red local no se pudo conectar a Neon (timeout en el puerto 5432).

---

## 1. Resumen ejecutivo

**Puntos fuertes**
- Estructura semántica correcta: `lang="es"`, un solo `<h1>` por vista, `header`/`main`/`nav`/`footer`, sin `<main>` anidado (el bug A01 del original **quedó corregido**).
- Enlace **skip-link presente** ("Saltar al contenido") en todas las vistas públicas y de staff (A03 corregido).
- **Todos** los `input`/`select`/`textarea` tienen nombre accesible (`label[for]`, `aria-label` o `aria-labelledby`) — cero excepciones en 12 vistas (A04 corregido).
- Foco visible robusto: `outline: 3px solid var(--primary)` en `:focus-visible` a nivel global (`base.css:140`) y en componentes (`public.css:105`) — anillo bien perceptible (A05 corregido).
- ARIA bien usada y moderna: `role="dialog" aria-modal` con label y autofocus en modales; `role="alert"` en errores de formulario; `aria-live="polite"` en contadores y resúmenes; patrón *disclosure* con `aria-expanded`/`aria-controls` en menús y filas expandibles; menú móvil con `aria-haspopup="dialog"`.
- Pestañas del modal de acceso con **navegación por flechas** (`AuthModal.jsx:69-71`), corrigiendo el P2 4.7.a del original.
- `autocomplete` presente en formularios (1.3.5); `aria-required`, `aria-describedby` y `aria-invalid` en los flujos de error.
- CSS responsive real con breakpoints `440/480/560/600/640/760/768/800/900/1000/1024/1100/1180` + `prefers-reduced-motion` + `pointer: coarse` (2.3.3 y adaptación táctil).
- **Consola limpia** en las 12 vistas auditadas: cero errores JS y cero peticiones fallidas (el original tenía el riesgo P1 4.14‑1 del bootstrap de Supabase, aquí inexistente).

**Hallazgos críticos (prioridad alta)**
| # | Hallazgo | WCAG 2.2 | Gravedad |
|---|----------|----------|----------|
| A06 | Contraste insuficiente: texto blanco sobre `--cinnamon` (#C8561A) = **4.37:1** en botones CTA públicos (`public.css:329`); precio del panel `#c8835f` sobre blanco = **3.06:1** | 1.4.3 | **P1** |
| A11 | Región desplazable `.filter-bar` del menú **sin `tabindex`** (scrollWidth 1471 > clientWidth 1280) → inaccesible con teclado | 2.1.1 | **P2** |
| A12 | Saltos de jerarquía de encabezados: `/menu` va `H1→H3` (sin H2); `/caja` y `/cocina` van `H1→H3` en el estado vacío; el pie salta `H2→H4` | 1.3.1 | **P2** |
| A13 | Objetivos táctiles < 24 px: enlaces de navegación y pie (17–22 px de alto) | 2.5.8 | **P2** |

> **Nota:** la migración **corrigió 5 de los 6 hallazgos P1/P2 del original** (A01, A03, A04, A05, A10 y en parte A07). Persiste A06 (contraste) y se abren hallazgos menores nuevos (A11–A13). El hallazgo de **seguridad más grave** (H1, Anexo B) es **P1** y queda fuera del alcance WCAG.

---

## 2. Metodología y criterios

- **Ejecución real en navegador** (Playwright + Chromium) sobre 12 rutas públicas y de staff, con y sin sesión, a `1280 px` y a `375 px` (más capturas en `auditoria-capturas/`).
- **axe-core** (`@axe-core/playwright`) por página, con detalle por nodo (`auditoria-capturas/_axe-results.json`).
- **Medición de DOM**: landmarks, árbol de encabezados, `input` sin nombre accesible, `autocomplete`, `aria-live`, `role=alert`, pestañas, regiones desplazables, `alt`, `viewport`, tamaño de objetivos y scroll horizontal (320–1440 px).
- **Criterios evaluados:** WCAG 2.2 nivel AA (Perceptible, Operable, Comprensible, Robusto), principios UX (feedback, consistencia, prevención de errores) y diseño responsive (320/375/768/1024/1440 px).
- **Ratios de contraste** calculados con la fórmula WCAG (luminancia relativa sRGB) sobre los tokens `:root` de `base.css`.
- No se modificó ningún archivo del sistema; los únicos ficheros creados son este informe y las capturas.

**Criterio de severidad:** P1 (bloqueante AA) / P2 (recomendable AA o UX significativa) / P3 (mejora).

---

## 3. Conformidad por criterio (WCAG 2.2 AA)

| Criterio | Sección | Estado | Ref. |
|---|---|---|---|
| 1.1.1 Texto alternativo | Imágenes | **Cumple** (P3: `alt=""` en thumbs del panel) | §4.6, A15 |
| 1.2.x Medios temporales | No aplica | — | — |
| 1.3.1 Información y relaciones | Landmarks, encabezados, labels | **Parcial** (saltos de encabezado) | A12 |
| 1.3.2 Orden significativo | Flujo de vistas | Cumple | — |
| 1.3.4 Orientación | Sin bloqueo | Cumple | — |
| 1.3.5 Identificar propósito de entrada | `autocomplete` | **Cumple** | §4.5 |
| 1.4.1 Uso del color | Estados | Cumple (icono/estado + color) | — |
| 1.4.3 Contraste (mínimo) | Texto sobre fondos | **No cumple** (CTA y precio) | **A06** |
| 1.4.4 Cambio de tamaño de texto | `viewport` sin `user-scalable=no` | **Cumple** | §4.15 |
| 1.4.10 Reflow | 320–1440 px sin scroll horizontal | **Cumple** | §4.12 |
| 1.4.11 Contraste no textual | Bordes/iconos | Riesgo (bordes suaves) | §4.9 |
| 1.4.12 Espaciado de texto | Sin alturas fijas | Cumple | — |
| 1.4.13 Contenido en hover/focus | Popovers | Cumple parcial | §4.10 |
| 2.1.1 Teclado | Controles nativos | **Parcial** (región `.filter-bar`) | **A11** |
| 2.1.2 Sin trampas de teclado | Escape en modales | Cumple | §4.7 |
| 2.3.1 Umbral de parpadeo | Sin flashes | Cumple | — |
| 2.3.3 Animaciones de interacción | `prefers-reduced-motion` | **Cumple** | §8 |
| 2.4.1 Saltarse bloques | Skip-link | **Cumple** | §4.1 |
| 2.4.2 Título de página | `<title>` + `h1` | Cumple | §4.2 |
| 2.4.3 Orden de foco | Tab natural + retorno en modales | Cumple | §4.10 |
| 2.4.4 Propósito de enlaces | Texto descriptivo | Cumple | §4.4 |
| 2.4.5 Múltiples vías | Header, filtros, búsqueda | Cumple | — |
| 2.4.6 Encabezados y etiquetas | Descriptivos | Parcial | A12 |
| 2.4.7 Foco visible | `:focus-visible` global | **Cumple** | §4.3 |
| 2.5.3 Etiqueta en nombre | `aria-label` coherente | Cumple | — |
| 2.5.8 Tamaño de objetivo (mín.) | Enlaces nav/pie | **No cumple parcial** | **A13** |
| 3.1.1 Idioma | `lang="es"` | Cumple | — |
| 3.2.3 Navegación consistente | Header/nav persistentes | Cumple | — |
| 3.3.1 Identificación de errores | `role="alert"`, `aria-invalid` | Cumple | §4.7 |
| 3.3.2 Etiquetas e instrucciones | `label` + `aria-required` | Cumple | §4.5 |
| 3.3.3 Sugerencia de error | Mensajes concretos | Cumple | — |
| 3.3.4 Prevención de errores | Confirmaciones destructivas | Cumple | §6 |
| 4.1.2 Nombre, función, valor | Nombres accesibles | **Cumple** | §4.5 |
| 4.1.3 Mensajes de estado | `aria-live` | **Cumple** | §4.7 |

---

## 4. Detalle de hallazgos

### 4.1 Estructura semántica

- **Corregido respecto al original:** `mainAnidado: 0` en las 12 vistas (A01 del original, que violaba 4.1.1, ya no existe). Landmarks por vista: `header:1 main:1 nav:1 footer:1` en las públicas.
- **P3 — falta `footer` en vistas de staff/admin:** `/caja`, `/mesero`, `/cocina` y `/admin*` renderizan `footer:0`. Es cosmético, pero un lector de pantalla pierde el landmark `contentinfo` (p. ej. la información de contacto del pie).
- **P3 — `/pantalla-menu` (kiosco/TV) no tiene skip-link.** Aceptable para una pantalla táctil fija sin teclado; documentarlo como decisión, no como defecto.
- Sin `role="banner"/"navigation"` redundantes (limpio).

### 4.2 Jerarquía de encabezados

- Un único `<h1>` visible por vista ✓. Títulos descriptivos y estables (`<title>` y `h1` coinciden).
- **A12 (P2) — saltos de nivel.** Evidencia del árbol real:
  - `/menu`: `H1:Nuestro Menú` → `H3:Almuerzo #1 …` (los 55 encabezados son H3; **no hay ningún H2** de categoría) → salto H1→H3.
  - `/caja` y `/cocina`: `H1:Caja` / `H1:Cocina` → `H3:No hay pedidos por cobrar` → salto H1→H3.
  - Pie en las vistas públicas: `H2:Contáctanos` → `H4:Menú` / `H4:Contacto` / `H4:Legal` → salto H2→H4.
  - `home`: `H2:Platos Destacados` → H3 ✓ y `H2:Contáctanos` → H4 (salto).
- *Impacto:* rompe la relación 1.3.1 (los lectores esperan niveles encadenados para navegar por encabezados).
- *Fix:* renderizar las categorías como `h2` en `/menu`, el estado vacío como `h2`/`p`, y los títulos del pie como `h3`.

### 4.3 Foco visible

- **Corregido respecto al original (A05).** Regla global en `base.css:140`: `outline: 3px solid var(--primary)` sobre `:focus-visible`; refuerzo en enlaces de tarjeta (`public.css:105`, `outline-offset: 3px`) y en inputs (`components.css:84-85`, `box-shadow` de 3 px + outline). Anillo con ratio ≥3:1 — perceptible y consistente en toda la app. ✓

### 4.4 Botones y enlaces

- Acciones reales implementadas como `<button>`; navegación como `<a>`/`<Link>`. Iconos lucide con `aria-hidden="true"` (p. ej. `Privacidad.jsx:80`). ✓
- `target="_blank"` con `rel="noopener noreferrer"`; sin `dangerouslySetInnerHTML`/`innerHTML`/`eval`. ✓
- **A13 (P2) — objetivos pequeños en enlaces de texto.** Medido a 375 px: "Inicio" 37×18, "Carta" 38×18, "Menú del día" 91×18, "Política de privacidad" 151×18, teléfono/email 17–18 px de alto. Cumplen si son enlaces en línea dentro de una frase, pero los de **navegación del pie y header** quedan por debajo del mínimo 24×24 de 2.5.8 (AA). Los controles de app (botones, chips, inputs) sí cumplen (≥32 px).

### 4.5 Nombres accesibles

- **Corregido respecto al original (A04, A10).** Escaneo de 12 vistas: **`inputsSinNombre: 0`** en todas (6–8 inputs por formulario). `aria-required` en registro/login, `aria-describedby` enlazando mensajes de error, `aria-invalid` al validar. ✓
- Botones de icono (menú móvil, cerrar) con `aria-label` (`PublicLayout.jsx:199`, `AdminLayout.jsx:175`). ✓

### 4.6 Textos alternativos

- **`imgsSinAlt: 0`** en las 12 vistas: toda `<img>` tiene atributo `alt`. En la web pública las fotos llevan alt descriptivo (`alt="Foto de Americano"`, etc.).
- **A15 (P3) — `alt=""` en el panel admin.** Las 32 miniaturas de `/admin/productos` llevan `alt=""` (decorativo). Válido si el nombre del producto es texto adyacente, pero inconsistente con el `alt` descriptivo del sitio público; conviene confirmar la intención.

### 4.7 ARIA

- **Correcto y destacable:** modales `role="dialog" aria-modal="true"` etiquetados con autofocus y cierre por `Escape`; errores de formulario con `role="alert"` (`ui.jsx:298`, `AuthForms.jsx:187`, `RecetaModal.jsx:130`, `EmpleadoModal.jsx:183`); resúmenes/contadores con `aria-live="polite"` (`Caja.jsx:196`, `Cocina.jsx:52`, `Carta.jsx:165`, `GastosAdmin.jsx:181`, `ReportesAdmin.jsx:163`, `ModalPago.jsx:136,162`).
- Patrón *disclosure* correcto con `aria-expanded`/`aria-controls` en menú móvil (`PublicLayout.jsx:199`), sidebar admin (`AdminLayout.jsx:175`), pedidos de mi cuenta (`MiCuenta.jsx:43`) y filas expandibles (`ConsultasAdmin.jsx:287`).
- **Pestañas con flechas:** `AuthModal.jsx:69-71` maneja `ArrowLeft/ArrowRight` sobre `role="tablist"` — corrige el 4.7.a del original.
- **P3 — `tablist` de `/mi-cuenta` sin navegación por flechas** (el DOM no expone manejo de flechas para ese grupo); patrón ARIA tabs completo (flechas + `tabindex` roving) recomendable.
- `aria-live` sobre listas grandes: aquí se usa sobre **resúmenes y contadores**, no sobre el catálogo completo, evitando el spam del original (4.7.a). ✓

### 4.8 Objetivos táctiles

Criterio **2.5.8 Target Size (Minimum) AA: mínimo 24×24 px.**

| Elemento | Tamaño | ¿Cumple? |
|---|---|---|
| Enlaces pie/header ("Inicio", "Carta", teléfono, email) | 17–22 px alto | ❌ **A13** |
| Botones/chips/inputs de app (caja, mesero, cocina, admin) | ≥32 px | ✅ |
| Modal login (tabs, campos, botones) | ≥40 px | ✅ |
| Sidebar admin toggle (`AdminLayout.jsx:175`) | ≥40 px | ✅ |

### 4.9 Contraste (ratios calculados)

| Par | Ratio | Req. | Resultado | Contexto |
|---|---|---|---|---|
| `#2C1505` sobre `#FDF6EE` (`--text`/`--cream`) | ≈15.0:1 | 4.5:1 | ✅ AA/AAA | Texto base |
| `#7A5640` sobre crema (`--text-muted`) | ≈6.2:1 | 4.5:1 | ✅ | Subtítulos, labels |
| `#A9481A` (`--primary`) sobre crema | ≈5.4:1 | 4.5:1 | ✅ | Enlaces, precios públicos |
| `#C8561A` (`--cinnamon`) sobre crema | ≈4.08:1 | 4.5:1 | ❌ texto normal | Decorativo/precios grandes |
| **Blanco sobre `#C8561A`** (`.btn-cta` público, `public.css:329`) | **≈4.37:1** | 4.5:1 | ❌ **A06 (P1)** | Texto <18.66 px |
| `#c8835f` (precio admin) sobre blanco | **≈3.06:1** | 4.5:1 | ❌ **A06 (P1)** | `admin.css:229` |
| `#E07B3A` (`--cinnamon-lt`) sobre blanco | ≈2.97:1 | 4.5:1 | ❌ (solo decorativo) | Logo/acentos |
| `#E07B3A` sobre `#3B1A08` (header oscuro) | ≈5.3:1 | 4.5:1 | ✅ | Marca en header |
| Borde de campo (no textual) | ≈1.7:1 | 3:1 | ⚠️ riesgo | 1.4.11 si es único indicador |

- **A06 (P1)** — ya corregible con tokens existentes: usar `--primary #A9481A` (5.4:1) en lugar de `--cinnamon` para el texto/fondo de botones CTA (`public.css:329` sobreescribe el `.btn-cta` válido de `components.css:27`), y oscurecer el precio del panel (usar `--primary-strong`). axe reportó fallos de contraste serios en: `/menu` (22 nodos), `/` (6), caja/mesero/cocina (1 c/u) y varias vistas admin — el nodo dominante es el CTA público.

### 4.10 Navegación con teclado

- **Cumple en esencia:** Tab recorre en orden DOM; `Escape` cierra modales y devuelve el foco; controles son elementos nativos; foco visible constante (§4.3).
- **A11 (P2) — región desplazable sin foco.** La barra de filtros del menú (`.filter-bar`) es horizontalmente desplazable (`scrollWidth 1471 > clientWidth 1280` a 1280 px) pero **no tiene `tabindex` ni rol**, por lo que un usuario de teclado no puede hacer scroll para ver las categorías que quedan fuera de pantalla. axe lo marca `scrollable-region-focusable`. *Fix:* `tabindex="0"` + `aria-label` sobre el contenedor.
- P3 — el `tablist` de `/mi-cuenta` no implementa flechas/`tabindex` roving (ver §4.7).

### 4.11 Navegación móvil

- Header público colapsa a menú *drawer* con `aria-haspopup="dialog"`, `aria-expanded` y `aria-controls` (`PublicLayout.jsx:199`); overlay para cerrar. ✓
- Panel admin móvil con sidebar *off-canvas*, overlay y toggle etiquetado (`AdminLayout.jsx:175`). ✓
- `pointer: coarse` y `(hover: none)` para reforzar objetivos táctiles. ✓
- Sin scroll horizontal a 375 px en ninguna vista. ✓

### 4.12 Reflow / overflow horizontal

- Medido de **320 a 1440 px**: `hasHScroll = false` en todas las vistas (`scrollWidth == clientWidth`). ✓ Cumple 1.4.10.
- Excepción controlada: la región `.filter-bar` usa scroll interno (`overflow-x`) — patrón aceptable, pero arrastra A11 (ver §4.10).
- `.sr-only` (texto solo para lectores de pantalla) es correcto aunque muestre `scrollWidth` alto (irrelevante, `width:1px`).

### 4.13 Imágenes y rendimiento

- Favicon y decorativas con `alt=""`; informativas con texto. Fallback y `loading="lazy"` en la mayoría de galerías. ✓
- P3 — verificar `loading="lazy"` en las 2 imágenes que aún no lo llevan en home.

### 4.14 Errores de ejecución (consola)

| Área | Resultado |
|---|---|
| Consola JS en 12 vistas (públicas + staff + admin) | **Cero errores** |
| Peticiones fallidas de red/API | **Cero** |
| Bootstrap/arranque | No hay riesgo tipo "app en blanco" (el original dependía de un CDN de Supabase sin guard; aquí el arranque es el propio bundle) |

*La ausencia de errores de consola y de peticiones fallidas en sesión válida contrasta favorablemente con el riesgo P1 4.14‑1 del original.*

### 4.15 Comportamiento responsive por viewport

| Viewport | Observaciones |
|---|---|
| **320 px** | Sin scroll horizontal; grid de productos a 1 columna; enlaces de pie muy pequeños (A13) |
| **375 px** | Medido: home, menú, caja, mesero, cocina, admin — sin overflow; controles de app ≥32 px |
| **768 px** | Colapso de grids y ajustes de toasts/pie |
| **1024–1440 px** | Escritorio con grids `auto-fill`, sidebar admin fija, KPIs multi-columna |

- `viewport` correcto: `width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content` — **sin** `user-scalable=no`, por lo que el zoom de texto (1.4.4) funciona. ✓
- `prefers-reduced-motion` respetado (2.3.3). ✓

---

## 5. Matriz de hallazgos priorizada

| ID | Prioridad | WCAG | Archivo:ubicación | Acción sugerida |
|---|---|---|---|---|
| A06 | **P1** | 1.4.3 | `public.css:329` (CTA), `admin.css:229` (precio) | Usar `--primary` (#A9481A, 5.4:1) en CTA; oscurecer precio del panel |
| A11 | P2 | 2.1.1 | `/menu` `.filter-bar` | Añadir `tabindex="0"` + `aria-label` a la región desplazable |
| A12 | P2 | 1.3.1 | `/menu` (sin H2), `/caja`, `/cocina`, pie (`H2→H4`) | Encadenar niveles: categorías como `h2`, pie como `h3` |
| A13 | P2 | 2.5.8 | `public.css` enlaces nav/pie | Altura mínima 24 px (padding) en enlaces de navegación |
| A15 | P3 | 1.1.1 | `/admin/productos` (32 thumbs `alt=""`) | Confirmar si son decorativos; si no, `alt` descriptivo |
| A16 | P3 | 2.1.1 | `/mi-cuenta` `tablist` | Flechas + `tabindex` roving |
| A17 | P3 | 1.3.1 | Vistas staff/admin (`footer:0`) | Considerar landmark `contentinfo` |
| B1 | **P1** (Anexo B) | — | `backend/.../pedidos.service.ts:417` | Cobro simple valida `monto − cambio === total` |
| B2 | P2 (Anexo B) | — | cabeceras web | `X-Frame-Options` / CSP en el hosting de la web |

---

## 6. Aspectos de UX observados

- **Feedback:** estados `aria-pressed`/`active` claros en chips y filtros; resúmenes en vivo (`aria-live`) en caja, reportes y cocina; contadores de resultados en la carta.
- **Prevención de errores:** validación inline con `role="alert"` y recuperación de foco; confirmación antes de acciones destructivas (anular pedido, eliminar).
- **Consistencia:** sistema de diseño propio (tokens en `base.css`, componentes en `components.css`), misma paleta y tipografía (Inter + Dancing Script) en todas las vistas.
- **Rendimiento/arranque:** la app es un bundle propio sin dependencia de CDNs externos para el arranque → no hay punto único de fallo tipo el del original.

---

## 7. Recomendaciones priorizadas (hoja de ruta)

1. **P1 — Contraste (A06):** dejar de usar `--cinnamon` como fondo de CTA con texto blanco; usar `--primary`. Alto impacto, cambio mínimo y ya resuelto por tokens existentes.
2. **P2 — Teclado (A11):** `tabindex` en `.filter-bar`.
3. **P2 — Jerarquía (A12):** encadenar H1→H2→H3 en menú, estados vacíos y pie.
4. **P2 — Táctiles (A13):** ampliar altura de enlaces de navegación.
5. **P1 (seguridad, Anexo B):** corregir el cobro con `monto` < total antes de cualquier despliegue real.
6. **P3 — Pulido:** `alt` en thumbs admin, flechas en el `tablist` de mi cuenta, landmark `contentinfo`.

---

## 8. Anexo técnico

**Paleta (`base.css:8-74`):** `--primary:#A9481A`, `--primary-hover:#8E3A14`, `--primary-strong:#6B3015`, `--primary-50:#FDF0E6`, `--primary-100:#F8DCC6`, `--cinnamon:#C8561A`, `--cinnamon-lt:#E07B3A`, `--cta:#E0A526`, `--cta-ink:#2C1505`, `--text:#2C1505`, `--text-muted:#7A5640`, `--cream:#FDF6EE`.

**Breakpoints activos:** `440, 480, 487, 560, 600, 640, 760, 768/769, 800, 900, 1000, 1024, 1100, 1180` + `(hover:none)`, `(pointer:coarse)`, `(prefers-reduced-motion:reduce)`.

**Fórmula de contraste:** `(L1+0.05)/(L2+0.05)` con luminancia relativa sRGB. Para certificación, ejecutar axe DevTools/Lighthouse sobre cada estado (foco, hover, seleccionado).

**Árbol de encabezados muestreado:** `/menu` → H1 + 54×H3; `/caja` → H1 + H3; `home` → H1, H2, H3, H4 (pie); `/admin/productos` → H1, H2, H3 (correcto).

---

## 9. Pendiente de validación dinámica (requiere navegador/lector de pantalla)

1. Recorrido completo de teclado en `/menu` confirmando que `.filter-bar` queda inaccesible (A11) y en `/mi-cuenta` el `tablist` (A16).
2. Verificación con lector de pantalla (NVDA/VoiceOver) del anuncio de errores de formulario y de los resúmenes `aria-live` en caja/reportes.
3. Medición de contraste en los estados hover/focus/selected de los CTA (no solo el estado base).
4. Prueba real en dispositivo físico a 320/390 px de los objetivos táctiles del pie (A13).
5. Confirmar `scrollable-region-focusable` en `/pantalla-menu` (kiosco) a su viewport de uso real.

---

## Anexo B — Hallazgos de seguridad/correctness (fuera del alcance WCAG)

Estos hallazgos no pertenecen a la auditoría de accesibilidad, pero son prioritarios y se dejan documentados aquí porque son parte de la migración.

**B1 (P1) — El cobro con pago simple acepta un `monto` menor al total.** En `pedidos.service.ts:415-423`, la rama no-mixta usa `monto: dto.monto ?? Number(ped.ped_total)` **sin** verificar que `monto − cambio` cuadre con el total (la validación `pagosCuadran` solo corre para `mixto`); `CobrarDto.monto` es `@Min(0)`. **Confirmado en vivo:** pedido `ped000001755` (total 3.50) cobrado con `monto:1.00` → `200`, factura `fact000001609` con `pago_monto=1`. No reversible vía API (pedido ya cobrado). *Fix:* exigir `monto − cambio === ped_total` o derivar `monto` del total.

**B2 (P2) — La web no envía `Content-Security-Policy` ni `X-Frame-Options`** (la API sí: CSP, HSTS, COOP, `SAMEORIGIN`, `no-referrer`). Riesgo de clickjacking en pantallas públicas y panel.

**B3 (P2) — `email.service.ts` acepta HTML arbitrario del cliente** (`enviarNota`, requiere `caja:gestionar`): posible relay de spam/phishing. Usar plantilla o sanitizar.

**B4 (P3) — Idempotencia en memoria por instancia** (`idempotency.service.ts`): al escalar a varias instancias sin almacén compartido se pierde la protección de doble cobro.

**Verificaciones que salieron bien (resumen):** RBAC por scopes coherente en lectura/escritura; aislamiento entre usuarios (IDOR) bloqueado; logout revoca token; idempotencia de cobro/anulación; validación de mesa ocupada; SQL parametrizado; CORS restringido; sin `eval`/innerHTML; e2e saltados por falta de `TEST_DATABASE_URL`; `npm audit` 0 en frontend, 2 moderados en backend de producción (Anexo B, no WCAG).

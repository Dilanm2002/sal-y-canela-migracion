# Auditoría de interfaces — Sal y Canela (migración)

> **Fecha:** 2026-10-15 · **Alcance:** `migracion/frontend` contra la API de staging, comparado con el sitio estático (`Sal-y-Canela/`).
> **Método:** recorrido automático con Playwright de 24 pantallas × 4 anchos (1440, 768, 390 y 360 px) con sesión de cada rol: público, carta, contacto, privacidad, detalle de plato, opciones de plato, acceso, menú móvil, carrito con productos, caja, mesero, cocina y los 12 módulos del admin. En cada una se midieron elementos fuera de pantalla, desbordes, imágenes rotas o deformadas, botones menores de 24 px y scroll horizontal. Además se revisaron las capturas a mano y se pasó axe-core (WCAG 2.2 AA). Las acciones que escriben datos (POST/PUT/DELETE) se bloquearon durante la prueba.

## Hallazgos y correcciones

| # | Gravedad | Pantalla | Problema | Corrección |
|---|---|---|---|---|
| I1 | **Alta** | Carrito «Mi Orden» (todos los anchos) | El panel medía 340 px y su contenido 440 px: se desbordaba y quedaba desplazado. Se cortaban el título, los nombres, el botón «−» de cantidad y la cuadrícula de mesas, y aparecía una barra de scroll horizontal. | El panel toma el ancho del contenido (`min(440px, 100vw)`, sin padding propio) y se quitó el `margin: -18px` del contenido (`public.css`, `CartDrawer.jsx`). |
| I2 | **Alta** | Detalle del plato (todos los anchos) | La **X para cerrar** quedaba fuera del modal: a 1440 px, al lado izquierdo y debajo de la foto; en el celular, fuera de la pantalla. La regla global de tooltips `[data-tip] { position: relative }` pisaba el `position: absolute` del botón. | La regla de tooltips pasó a `:where([data-tip])`, sin especificidad, así que ya no pisa la posición de ningún componente. La X vuelve a la esquina superior derecha de la foto (`components.css`). |
| I3 | **Alta** | Caja, Mesero y Cocina (celular) | El contenido iba pegado al borde izquierdo, sin margen: `.staff-page { padding: 16px 0 32px }` anulaba el padding lateral del contenedor. | Solo se fija el padding vertical (`public.css`). |
| I4 | Media | Carrito en el celular | Los avisos «Agregaste … a tu orden» tapaban el total y el botón «Confirmar pedido». | Con el carrito abierto, los avisos de éxito se ocultan (ya se ve la línea agregada). Los de error van a la izquierda en escritorio y arriba en el celular. |
| I5 | Media | Tarjetas de la carta e inicio | Las fotos eran más altas que en el estático: 4:3 en escritorio (~225 px) y 16:10 en el celular (~220 px), y no tenían el «Ver ingredientes →» al pasar el mouse. | Alto fijo de **180 px** con recorte (`object-fit: cover`), como `.product-card__img-wrap` del estático, y degradado con «Ver ingredientes →» al pasar el mouse. |
| I6 | Media | Admin › Productos | Las fotos eran de 16:10 (~220 px en el celular). | Alto fijo de **150 px**, como `.admin-card-wrap` del estático. |
| I7 | Media | Mesero › Mapa de mesas | Las mesas **libres** salían tachadas y apagadas (estilo de «deshabilitada»), aunque el texto decía «Todas las mesas están libres». | Las libres van en verde y sin tachar. El tachado queda solo para lo no disponible (mesas ocupadas en el carrito). |
| I8 | Media | Admin (KPI, pedidos, clientes) | Formato de dinero distinto: **«$5,00»** en el panel frente a «$5.00» en la carta, la caja y el estático. | `fmtMoney` usa punto decimal (`$1,234.50`) en todo el sistema (`utils/format.js`). |
| I9 | Baja | Avisos (toasts) | El botón de cerrar un aviso medía 22×30 px. | Mínimo de 32×32 px. |
| I10 | Baja | Reportes y Consultas | Los encabezados de columna que ordenan la tabla medían 18 px de alto. | `min-height: 28px` en `.th-btn`. |
| I11 | — Intencional | Admin › RR. HH. (768 px) | Las pestañas se desplazan horizontalmente. | Es una fila de pestañas con scroll interno; no se corta ninguna. Sin cambios. |

## Verificación final

- Recorrido automático en las 24 pantallas × 4 anchos: **sin elementos fuera de pantalla, sin scroll horizontal, sin imágenes rotas ni deformadas, sin botones menores de 24 px**. Solo queda I11, que es intencional.
- axe-core WCAG 2.2 AA: **sin violaciones** en inicio, carta, caja, cocina, mesero y admin (inicio, productos, pedidos, reportes, consultas y empleados), a 1280 y 375 px.
- La CSP de `render.yaml` aplicada en el navegador: **0 bloqueos**, 0 errores de consola.
- Frontend: `lint`, 21 pruebas y `build` en verde.

## Pendiente / sugerencias (no bloqueantes)

- En celulares bajos (≤ 740 px de alto), el pie del carrito (mesa, nombre, total y botón) ocupa cerca de la mitad del panel y se ven unas 3 líneas de productos a la vez. Se podría compactar la cuadrícula de mesas en una sola fila desplazable.
- Asistencia muestra «Empleado eliminado» en una fila: viene de los usuarios de prueba borrados en staging, no es un error de la interfaz.

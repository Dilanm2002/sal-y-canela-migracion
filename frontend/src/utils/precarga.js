// Rendimiento: el código de la página que se abre se descarga en paralelo con el principal,
// en lugar de en cadena (principal → panel → página). Mismos módulos que los lazy() de App.
const PRECARGA = [
  [/^\/admin/, () => import('../admin/AdminLayout')],
  [/^\/admin\/?$/, () => import('../admin/Dashboard')],
  [/^\/admin\/productos/, () => import('../admin/ProductosAdmin')],
  [/^\/admin\/pedidos/, () => import('../admin/PedidosAdmin')],
  [/^\/admin\/stock/, () => import('../admin/StockAdmin')],
  [/^\/admin\/menu-dia/, () => import('../admin/MenuDiaAdmin')],
  [/^\/admin\/recetas/, () => import('../admin/RecetasAdmin')],
  [/^\/admin\/empleados/, () => import('../admin/EmpleadosAdmin')],
  [/^\/admin\/clientes/, () => import('../admin/ClientesAdmin')],
  [/^\/admin\/rrhh/, () => import('../admin/RrhhAdmin')],
  [/^\/admin\/reportes/, () => import('../admin/ReportesAdmin')],
  [/^\/admin\/consultas/, () => import('../admin/ConsultasAdmin')],
  [/^\/admin\/gastos/, () => import('../admin/GastosAdmin')],
  [/^\/admin\/mensajes/, () => import('../admin/MensajesAdmin')],
  [/^\/caja/, () => import('../pages/Caja')],
  [/^\/mesero/, () => import('../pages/Mesero')],
  [/^\/cocina/, () => import('../pages/Cocina')],
  [/^\/menu/, () => import('../pages/Menu')],
  [/^\/mi-cuenta/, () => import('../pages/MiCuenta')],
  [/^\/pantalla-menu/, () => import('../pages/PantallaMenu')],
  [/^\/ponche/, () => import('../pages/PoncheSuizo')],
];


const hechas = new Set();
/** Descarga el código de la pantalla de `ruta` (una vez). Mismos módulos que los lazy() de App. */
export function precargarRuta(ruta) {
  for (const [re, cargar] of PRECARGA) {
    if (re.test(ruta) && !hechas.has(re.source)) {
      hechas.add(re.source);
      cargar().catch(() => hechas.delete(re.source));
    }
  }
}

/**
 * Video de fondo de Iniciar sesión: se empieza a bajar al acercarse al botón «Iniciar sesión», para que
 * al entrar ya esté (o casi) y aparezca de una vez. Solo donde se mostraría (escritorio, sin «reducir
 * movimiento» ni ahorro de datos) y una sola vez.
 */
let videoAccesoPedido = false;
export function precargarVideoAcceso(url) {
  if (videoAccesoPedido || !url || typeof window === 'undefined') return;
  if (!window.matchMedia('(min-width: 901px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
  videoAccesoPedido = true;
  const l = document.createElement('link');
  l.rel = 'prefetch';
  l.href = url;
  document.head.appendChild(l);
}

/** Ejecuta `fn` cuando el navegador esté desocupado (no compite con la carga de la pantalla actual). */
export const enReposo = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));

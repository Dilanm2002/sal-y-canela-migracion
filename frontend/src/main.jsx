import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ToastProvider } from './context/ToastContext';
import { recargarPorVersion } from './utils/lazyRecarga';
import { protegerCamposDelTeclado } from './utils/teclado';
import './styles/fonts.css';
import './styles/base.css';
import './styles/components.css';
import './styles/public.css';
// admin.css se importa desde AdminLayout (chunk diferido del panel)

// Rendimiento: el código de la página que se abre se descarga en paralelo con el principal,
// en lugar de en cadena (principal → panel → página). Mismos módulos que los lazy() de App.
const PRECARGA = [
  [/^\/admin/, () => import('./admin/AdminLayout')],
  [/^\/admin\/?$/, () => import('./admin/Dashboard')],
  [/^\/admin\/productos/, () => import('./admin/ProductosAdmin')],
  [/^\/admin\/pedidos/, () => import('./admin/PedidosAdmin')],
  [/^\/admin\/stock/, () => import('./admin/StockAdmin')],
  [/^\/admin\/menu-dia/, () => import('./admin/MenuDiaAdmin')],
  [/^\/admin\/recetas/, () => import('./admin/RecetasAdmin')],
  [/^\/admin\/empleados/, () => import('./admin/EmpleadosAdmin')],
  [/^\/admin\/clientes/, () => import('./admin/ClientesAdmin')],
  [/^\/admin\/rrhh/, () => import('./admin/RrhhAdmin')],
  [/^\/admin\/reportes/, () => import('./admin/ReportesAdmin')],
  [/^\/admin\/consultas/, () => import('./admin/ConsultasAdmin')],
  [/^\/admin\/gastos/, () => import('./admin/GastosAdmin')],
  [/^\/admin\/mensajes/, () => import('./admin/MensajesAdmin')],
  [/^\/caja/, () => import('./pages/Caja')],
  [/^\/mesero/, () => import('./pages/Mesero')],
  [/^\/cocina/, () => import('./pages/Cocina')],
  [/^\/menu/, () => import('./pages/Menu')],
  [/^\/mi-cuenta/, () => import('./pages/MiCuenta')],
  [/^\/pantalla-menu/, () => import('./pages/PantallaMenu')],
];
// Si un archivo de una versión anterior ya no existe, recargar con la nueva (no pantalla en blanco)
window.addEventListener('vite:preloadError', (e) => { if (recargarPorVersion()) e.preventDefault(); });

protegerCamposDelTeclado();

PRECARGA.forEach(([re, cargar]) => re.test(window.location.pathname) && cargar().catch(() => {}));

// Orden de providers (02 §20.7): Toast > Auth > Realtime > Cart > Confirm
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <RealtimeProvider>
            <CartProvider>
              <ConfirmProvider>
                <App />
              </ConfirmProvider>
            </CartProvider>
          </RealtimeProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);

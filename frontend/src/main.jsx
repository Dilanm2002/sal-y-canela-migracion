import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import TooltipGlobal from './components/TooltipGlobal';
import { ConfirmProvider } from './components/ui';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ToastProvider } from './context/ToastContext';
import { recargarPorVersion } from './utils/lazyRecarga';
import { precargarRuta } from './utils/precarga';
import { protegerCamposDelTeclado } from './utils/teclado';
import './styles/fonts.css';
import './styles/base.css';
import './styles/components.css';
import './styles/public.css';
// admin.css se importa desde AdminLayout (chunk diferido del panel)

// Si un archivo de una versión anterior ya no existe, recargar con la nueva (no pantalla en blanco)
window.addEventListener('vite:preloadError', (e) => { if (recargarPorVersion()) e.preventDefault(); });

protegerCamposDelTeclado();

precargarRuta(window.location.pathname);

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
                <TooltipGlobal />
              </ConfirmProvider>
            </CartProvider>
          </RealtimeProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);

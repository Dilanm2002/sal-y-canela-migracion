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

// Quita el ?v=… que dejó la recarga por versión nueva (solo servía para saltar la caché de la red)
if (new URLSearchParams(window.location.search).has('v')) {
  const url = new URL(window.location.href);
  url.searchParams.delete('v');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

protegerCamposDelTeclado();

precargarRuta(window.location.pathname);

// Orden de providers (02 §20.7): Toast > Auth > Realtime > Cart > Confirm
// Vuelta de Google (Supabase Auth): si Supabase devolvió el #access_token a otra página (por ejemplo,
// la principal, cuando /login no está en sus «Redirect URLs»), se lleva a /login, que termina el ingreso
if (/[#&](access_token|error_description)=/.test(window.location.hash) && window.location.pathname !== '/login') {
  window.history.replaceState(null, '', `/login${window.location.hash}`);
}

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

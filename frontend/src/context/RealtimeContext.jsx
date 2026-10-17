import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { realtime } from '../api/realtime';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const RealtimeCtx = createContext({ estado: 'cerrado', conectado: false });

/**
 * Conecta el WebSocket solo para el personal (isStaff) y lo cierra al salir.
 * Reconecta cuando cambia el token (login, switch-role). Si llega `session:revoked`,
 * cierra la sesión con un aviso (02 §20.7).
 */
export function RealtimeProvider({ children }) {
  const { isStaff, user, logout } = useAuth();
  const toast = useToast();
  const [estado, setEstado] = useState(realtime.estado);

  useEffect(() => realtime.onEstado(setEstado), []);

  // Un id de sesión estable: cambia con el usuario o con el rol activo (switch-role emite token nuevo)
  const sesion = isStaff && user ? `${user.id}:${user.rolActivo}` : null;
  useEffect(() => {
    if (!sesion) return undefined;
    realtime.conectar(); // abre con el token actual de sessionStorage
    return () => realtime.desconectar();
  }, [sesion]);

  useEffect(() => realtime.on('session:revoked', () => {
    logout(true);
    toast('Tu cuenta fue desactivada. Contacta al administrador.', 'warning');
  }), [logout, toast]);

  return <RealtimeCtx.Provider value={{ estado, conectado: estado === 'conectado' }}>{children}</RealtimeCtx.Provider>;
}

/** { estado: 'conectando'|'conectado'|'desconectado'|'cerrado', conectado: boolean } */
export const useRealtime = () => useContext(RealtimeCtx);

/**
 * Se suscribe a un canal mientras el componente está montado.
 *   useCanal('orders:changed', (payload) => recargar());
 * El handler se lee siempre en su versión más reciente (no hace falta useCallback).
 */
export function useCanal(canal, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => realtime.on(canal, (payload, msg) => ref.current?.(payload, msg)), [canal]);
}

/**
 * Recarga periódica de RESPALDO: cada `ms` mientras el socket NO está conectado (Caja/Pedidos 15 s,
 * Cocina 10 s) y cada 30 s aunque esté conectado; también al volver a la pestaña. Los cambios en vivo
 * siguen llegando con useCanal; esto solo garantiza que ninguna pantalla se quede con datos viejos.
 * Al RECONECTAR (no conectado → conectado) recarga una vez: los eventos emitidos durante el
 * corte no se reenvían, así que sin esto un pedido nuevo podía quedar oculto hasta el siguiente evento.
 */
export function usePollingRespaldo(fn, ms) {
  const { conectado } = useRealtime();
  const ref = useRef(fn);
  ref.current = fn;
  const previo = useRef(conectado);
  const yaConecto = useRef(conectado);
  useEffect(() => {
    const antes = previo.current;
    previo.current = conectado;
    // Solo al RE-conectar tras un corte: en la primera conexión la pantalla acaba de cargar sus datos
    // (antes recargaba igual y cada pantalla pedía todo dos veces)
    if (conectado && !antes && yaConecto.current) ref.current?.();
    if (conectado) yaConecto.current = true;
  }, [conectado]);
  useEffect(() => {
    if (!ms) return undefined;
    // Sin socket: cada `ms`. Con socket: igual se reconcilia cada RECONCILIAR_MS, porque un cambio que
    // no emitió evento (o un evento perdido) dejaba pantallas desiguales: Mesero con un pedido que
    // Cocina ya no tenía. Así todas convergen a lo que hay en la base.
    const cada = conectado ? Math.max(ms, RECONCILIAR_MS) : ms;
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') ref.current?.(); }, cada);
    return () => clearInterval(t);
  }, [conectado, ms]);
  // Al volver a la pestaña o a la app (celular en reposo), recarga: pudo perderse algo mientras no se veía
  useEffect(() => {
    if (!ms) return undefined;
    const alVolver = () => { if (document.visibilityState === 'visible') ref.current?.(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [ms]);
}

/** Con el socket conectado, cada cuánto se reconcilia igual con la API (ms). */
const RECONCILIAR_MS = 30000;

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
 * Recarga periódica de RESPALDO: corre cada `ms` solo mientras el socket NO está conectado
 * (Caja/Pedidos 15 s, Cocina 10 s). Con el socket conectado, recargar con useCanal.
 * Al RECONECTAR (no conectado → conectado) recarga una vez: los eventos emitidos durante el
 * corte no se reenvían, así que sin esto un pedido nuevo podía quedar oculto hasta el siguiente evento.
 */
export function usePollingRespaldo(fn, ms) {
  const { conectado } = useRealtime();
  const ref = useRef(fn);
  ref.current = fn;
  const previo = useRef(conectado);
  useEffect(() => {
    const antes = previo.current;
    previo.current = conectado;
    if (conectado && !antes) ref.current?.();
  }, [conectado]);
  useEffect(() => {
    if (conectado || !ms) return undefined;
    const t = setInterval(() => { if (document.visibilityState !== 'hidden') ref.current?.(); }, ms);
    return () => clearInterval(t);
  }, [conectado, ms]);
}

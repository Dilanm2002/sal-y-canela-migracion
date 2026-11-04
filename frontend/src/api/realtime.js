import { API_URL, tokenStore } from './client';

/**
 * Cliente WebSocket de tiempo real (03 §11.4): GET /api/v1/ws?token=<jwt>.
 * El socket es UNIDIRECCIONAL: el servidor envía { canal, payload, ts } y el cliente nunca escribe.
 *
 * Canales: 'connected', 'orders:changed', 'expenses:changed', 'stock:changed', 'products:changed',
 *          'menu:changed', 'waiter:called', 'session:revoked', 'notifications:new'.
 *
 * Uso directo (fuera de React):
 *   const off = realtime.on('orders:changed', (payload, msg) => …);   // suscribirse a un canal
 *   const off2 = realtime.on('*', (payload, msg) => …);               // todos los canales
 *   realtime.onEstado((estado) => …);  // 'conectando' | 'conectado' | 'desconectado' | 'cerrado'
 *   realtime.conectar(); realtime.desconectar();
 * En componentes usar useCanal() / useRealtime() de context/RealtimeContext.jsx.
 */
export const WS_URL = `${API_URL.replace(/^http/, 'ws')}/ws`;

/** Códigos de cierre con los que NO se reintenta (sesión inválida). */
const SIN_REINTENTO = new Set([1008, 4001, 4401, 4403]);

function crearCliente() {
  const canales = new EventTarget();
  const estados = new Set();
  let ws = null;
  let intento = 0;
  let timer = null;
  let activo = false; // true entre conectar() y desconectar()
  let estado = 'cerrado';

  const setEstado = (e) => {
    if (estado === e) return;
    estado = e;
    estados.forEach((fn) => { try { fn(e); } catch (err) { console.error(err); } });
  };

  const programarReintento = () => {
    clearTimeout(timer);
    // Backoff exponencial 1 s … 30 s con un poco de azar para no reconectar todos a la vez
    const espera = Math.min(30_000, 1000 * 2 ** intento++) + Math.floor(Math.random() * 400);
    timer = setTimeout(abrir, espera);
  };

  function abrir() {
    clearTimeout(timer);
    const token = tokenStore.get();
    if (!activo || !token) { setEstado('cerrado'); return; }
    if (typeof WebSocket === 'undefined') return;
    setEstado('conectando');
    let socket;
    try {
      socket = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);
    } catch {
      programarReintento();
      return;
    }
    ws = socket;
    socket.onopen = () => { intento = 0; setEstado('conectado'); };
    socket.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg?.canal) return;
      canales.dispatchEvent(new CustomEvent(msg.canal, { detail: msg }));
      canales.dispatchEvent(new CustomEvent('*', { detail: msg }));
    };
    socket.onerror = () => { /* onclose decide si reintentar */ };
    socket.onclose = (e) => {
      if (ws !== socket) return; // un socket viejo que se cerró tarde
      ws = null;
      if (!activo) { setEstado('cerrado'); return; }
      setEstado('desconectado');
      if (SIN_REINTENTO.has(e.code)) return; // token inválido o sesión revocada
      programarReintento();
    };
  }

  // Al volver la conexión o la pestaña al frente, reintentar de inmediato
  const reanudar = () => {
    if (activo && !ws && document.visibilityState !== 'hidden') { intento = 0; abrir(); }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', reanudar);
    document.addEventListener('visibilitychange', reanudar);
  }

  return {
    /** Abre la conexión (idempotente). Requiere token en sessionStorage. */
    conectar() {
      activo = true;
      if (!ws) { intento = 0; abrir(); }
    },
    /** Cierra la conexión y deja de reintentar. */
    desconectar() {
      activo = false;
      clearTimeout(timer);
      const s = ws;
      ws = null;
      s?.close(1000, 'Cierre del cliente');
      setEstado('cerrado');
    },
    /** Reabre con el token actual (p. ej. tras switch-role, que emite un token nuevo). */
    reconectar() {
      const s = ws;
      ws = null;
      s?.close(1000, 'Reconexión');
      if (activo) { intento = 0; abrir(); }
    },
    /** Suscribe `handler(payload, msg)` a un canal ('*' = todos). Devuelve la función para desuscribirse. */
    on(canal, handler) {
      const fn = (e) => handler(e.detail?.payload, e.detail);
      canales.addEventListener(canal, fn);
      return () => canales.removeEventListener(canal, fn);
    },
    /** Escucha cambios de estado. Devuelve la función para dejar de escuchar. */
    onEstado(fn) {
      estados.add(fn);
      return () => estados.delete(fn);
    },
    get estado() { return estado; },
  };
}

export const realtime = crearCliente();

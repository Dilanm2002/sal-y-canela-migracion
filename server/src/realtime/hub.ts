import type { WebSocket } from 'ws';

/**
 * Reemplaza los canales de Supabase Realtime (§9 de DOCUMENTACION-MIGRACION.md):
 * realtime-pedidos, realtime-gastos, realtime-stock, realtime-platos,
 * broadcast llamado-mesero, y realtime-usuarios-estado (cierre forzado).
 * Un solo WebSocket por cliente; cada evento lleva su propio `canal` para
 * que el front filtre, igual que hace hoy con los distintos canales.
 */
type Canal = 'orders:changed' | 'expenses:changed' | 'stock:changed' | 'products:changed' | 'waiter:called' | 'session:revoked';

interface Cliente {
  socket: WebSocket;
  usuId: string;
}

const clientes = new Set<Cliente>();

export function registrarCliente(socket: WebSocket, usuId: string) {
  const c: Cliente = { socket, usuId };
  clientes.add(c);
  socket.on('close', () => clientes.delete(c));
}

/** Difunde a TODOS los clientes conectados (pedidos, gastos, stock, platos — mismo alcance que hoy). */
export function difundir(canal: Canal, payload: unknown) {
  const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
  for (const c of clientes) {
    if (c.socket.readyState === 1 /* OPEN */) c.socket.send(msg);
  }
}

/** Llamado de mesero: dirigido solo a ese usuario (room por mesero, igual que hoy). */
export function avisarAUsuario(usuId: string, canal: Canal, payload: unknown) {
  const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
  for (const c of clientes) {
    if (c.usuId === usuId && c.socket.readyState === 1) c.socket.send(msg);
  }
}

/** Cierre forzado de sesión (inhabilitar usuario) — sustituye el polling de 5s actual. */
export function sesionRevocada(usuId: string) {
  avisarAUsuario(usuId, 'session:revoked', { usuId });
}

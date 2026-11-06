import { Injectable } from '@nestjs/common';
import type { WebSocket } from 'ws';

/**
 * Canales del WebSocket (03 §11.4 + 17.2). Mensaje: `{ canal, payload, ts }`.
 *
 * | canal              | emisor                                   | payload |
 * |--------------------|------------------------------------------|---------|
 * | orders:changed     | crear/editar/estado/cobrar/dividir/anular | { pedId, tipo: 'creado'|'editado'|'estado'|'cobrado'|'anulado' } · dividir: { pedId, tipo:'dividido', nuevoId } |
 * | expenses:changed   | registrar/eliminar gasto                 | { gastId, tipo: 'creado'|'eliminado' } |
 * | stock:changed      | crear/editar/anular pedido · ajustar stock | { pedId } · { platId, stock, disponible } |
 * | products:changed   | crear/actualizar/eliminar plato          | { platId, tipo: 'creado'|'actualizado'|'eliminado' } |
 * | waiter:called      | POST /tables/call-waiter                 | dirigido { meseroId } o a todos { meseroId: null } |
 * | session:revoked    | desactivar empleado/cliente              | { usuId } (solo a ese usuario) |
 * | menu:changed       | PUT/DELETE /menu-dia                     | { fecha } |
 *
 * Al conectar, el servidor envía `{ canal: 'connected', payload: { usuId } }` (sin ts).
 * Emite SIEMPRE después de que `db.tx(...)` resolvió (después del COMMIT).
 */
export const CANALES = [
  'orders:changed',
  'expenses:changed',
  'stock:changed',
  'products:changed',
  'waiter:called',
  'session:revoked',
  'menu:changed',
  'notifications:new',
  'attendance:mine',
] as const;
export type Canal = (typeof CANALES)[number];

/** Código de cierre que reciben los sockets de una sesión revocada o vencida. */
export const CIERRE_SESION_REVOCADA = 4001;

/**
 * Canales que recibe cualquier sesión (clientes incluidos): solo datos ya públicos del catálogo.
 * `orders:changed` llega a un cliente solo si el pedido es suyo; `stock:changed` le llega sin el
 * `pedId`. `expenses:changed` y `waiter:called` son exclusivos del personal (scope pedidos:leer).
 */
const CANALES_PUBLICOS: ReadonlySet<Canal> = new Set<Canal>(['menu:changed', 'products:changed']);

/** Datos de la sesión que abrió el socket. */
export interface SesionSocket {
  /** ses_id de `sesion_jwt` (permite cerrar los sockets de UNA sesión al revocarla). */
  jti?: string;
  /** Vencimiento del JWT (segundos epoch): el gateway cierra el socket al pasar. */
  exp?: number;
  /** Personal (scope pedidos:leer): recibe todas las difusiones internas del POS. */
  personal?: boolean;
}

interface Cliente extends SesionSocket {
  socket: WebSocket;
  usuId: string;
}

/** Lo que un cliente (no personal) puede ver de un `stock:changed`: nunca el pedId. */
function stockPublico(payload: unknown): Record<string, unknown> {
  const p = (payload ?? {}) as Record<string, unknown>;
  return 'platId' in p ? { platId: p.platId, stock: p.stock, disponible: p.disponible } : {};
}

@Injectable()
export class RealtimeService {
  private readonly clientes = new Set<Cliente>();

  /** Lo usa el gateway al aceptar una conexión autenticada. */
  registrar(socket: WebSocket, usuId: string, sesion: SesionSocket = {}) {
    const c: Cliente = { socket, usuId, ...sesion, personal: !!sesion.personal };
    this.clientes.add(c);
    socket.on('close', () => this.clientes.delete(c));
  }

  /**
   * Difusión: el personal recibe todo; un cliente solo los canales públicos, `stock:changed` sin
   * identificadores internos y `orders:changed` de sus propios pedidos (`duenoId` = usu_id del pedido).
   */
  difundir(canal: Canal, payload: unknown, duenoId?: string | null) {
    const ts = new Date().toISOString();
    const completo = JSON.stringify({ canal, payload, ts });
    const publico = canal === 'stock:changed' ? JSON.stringify({ canal, payload: stockPublico(payload), ts }) : completo;
    for (const c of this.clientes) {
      if (c.socket.readyState !== 1) continue;
      if (c.personal) c.socket.send(completo);
      else if (CANALES_PUBLICOS.has(canal) || canal === 'stock:changed') c.socket.send(publico);
      else if (canal === 'orders:changed' && duenoId && c.usuId === duenoId) c.socket.send(completo);
    }
  }

  /** Solo a las conexiones de un usuario (todas sus pestañas/dispositivos). */
  aUsuario(usuId: string, canal: Canal, payload: unknown) {
    this.enviar((c) => c.usuId === usuId, canal, payload);
  }

  /** Alias con el nombre de migracion/server (hub.ts). */
  avisarAUsuario(usuId: string, canal: Canal, payload: unknown) {
    this.aUsuario(usuId, canal, payload);
  }

  /** Avisa `session:revoked` al usuario. Llama luego a `cerrarSesionesDe` para cortar sus sockets. */
  sesionRevocada(usuId: string) {
    this.aUsuario(usuId, 'session:revoked', { usuId });
  }

  /** Cierra los sockets del usuario (desactivación, cambio de contraseña) menos los de la sesión `exceptoJti`. */
  cerrarSesionesDe(usuId: string, exceptoJti?: string) {
    for (const c of [...this.clientes]) {
      if (c.usuId === usuId && (!exceptoJti || c.jti !== exceptoJti)) this.cerrar(c, 'Sesión revocada');
    }
  }

  /** Cierra los sockets abiertos con una sesión concreta (logout, switch-role). */
  cerrarSesion(jti: string | undefined) {
    if (!jti) return;
    for (const c of [...this.clientes]) if (c.jti === jti) this.cerrar(c, 'Sesión revocada');
  }

  /** Conexiones abiertas (para /health). */
  conectados(): number {
    return this.clientes.size;
  }

  /** Cierra todo (apagado ordenado). */
  cerrarTodo() {
    for (const c of this.clientes) c.socket.close(1001, 'Servidor reiniciando');
    this.clientes.clear();
  }

  private cerrar(c: Cliente, motivo: string) {
    this.clientes.delete(c);
    c.socket.close(CIERRE_SESION_REVOCADA, motivo);
  }

  private enviar(filtro: (c: Cliente) => boolean, canal: Canal, payload: unknown) {
    const msg = JSON.stringify({ canal, payload, ts: new Date().toISOString() });
    for (const c of this.clientes) if (filtro(c) && c.socket.readyState === 1) c.socket.send(msg);
  }
}

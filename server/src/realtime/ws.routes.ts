import type { FastifyInstance } from 'fastify';
import { resolverSesion } from '../modules/auth/session.service.js';
import type { AuthUser } from '../modules/auth/scopes.js';
import { registrarCliente } from './hub.js';

/**
 * WS en /api/v1/ws?token=<jwt>. El navegador WebSocket API no manda headers
 * custom, así que el token va en el query string (práctica estándar) — se
 * valida con el mismo resolverSesion() que usa requireAuth, nada especial.
 */
export async function wsRoutes(app: FastifyInstance) {
  app.get('/ws', { websocket: true }, async (socket, req) => {
    const token = (req.query as any)?.token;
    if (!token) { socket.close(1008, 'Falta token'); return; }

    let payload: AuthUser;
    try {
      payload = app.jwt.verify<AuthUser>(token);
    } catch {
      socket.close(1008, 'Token inválido o expirado');
      return;
    }
    const user = await resolverSesion(payload);
    if (!user) { socket.close(1008, 'Sesión no válida'); return; }

    registrarCliente(socket, user.sub);
    socket.send(JSON.stringify({ canal: 'connected', payload: { usuId: user.sub } }));
  });
}

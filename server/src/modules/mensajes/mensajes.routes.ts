import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES } from '../auth/scopes.js';
import { MensajesService } from './mensajes.service.js';

export async function mensajesRoutes(app: FastifyInstance) {
  const svc = new MensajesService(app);
  const leer = requireAuth(SCOPES.MENSAJES_LEER);

  app.post('/messages', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req) => svc.enviar(req.body as any));
  app.get('/messages', { preHandler: leer }, async () => svc.listar());
  app.patch('/messages/:id/read', { preHandler: leer }, async (req, reply) => {
    await svc.marcarLeido((req.params as any).id);
    reply.code(204);
  });
  app.get('/messages/unread-count', { preHandler: leer }, async () => ({ count: await svc.contarNoLeidos() }));
}

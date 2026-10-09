import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES, type AuthUser } from '../auth/scopes.js';
import { PushService } from '../../services/push.service.js';

export async function pushRoutes(app: FastifyInstance) {
  const svc = new PushService();

  // Cualquier cuenta de staff logueada puede suscribir su dispositivo (no
  // hace falta un scope específico — es una preferencia personal, no una
  // acción de negocio).
  app.post('/push/subscribe', { preHandler: requireAuth() }, async (req) => {
    await svc.registrarSuscripcion((req.user as AuthUser).sub, req.body as any);
    return { ok: true };
  });

  // Reemplaza la Edge Function enviar-llamado-mesero. Puede llamar caja O
  // cocina (igual que el original: rolValido incluía cajero/cocinero/admin)
  // — un solo scope no alcanza, se valida a mano.
  app.post('/tables/call-waiter', { preHandler: requireAuth() }, async (req, reply) => {
    const user = req.user as AuthUser;
    if (!user.scope.includes(SCOPES.CAJA_GESTIONAR) && !user.scope.includes(SCOPES.PEDIDOS_GESTIONAR)) {
      return reply.code(403).send({ error: 'No tienes permisos suficientes.' });
    }
    const { meseroId } = (req.body as any) ?? {};
    return svc.llamarMesero(meseroId);
  });
}

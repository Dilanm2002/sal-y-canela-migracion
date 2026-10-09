import type { FastifyInstance } from 'fastify';
import { optionalAuth, requireAuth } from '../auth/auth.guard.js';
import { SCOPES, type AuthUser } from '../auth/scopes.js';
import { EmailService } from '../../services/email.service.js';
import { PedidosService } from './pedidos.service.js';

export async function pedidosRoutes(app: FastifyInstance) {
  const svc = new PedidosService(app);
  const email = new EmailService();

  // Público (invitado) o logueado — igual que hoy. Rate-limit por IP como
  // única defensa anti-abuso para quien no tiene cuenta (mismo criterio que
  // POST /messages).
  app.post('/pedidos', { preHandler: optionalAuth, config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } }, async (req) => {
    return svc.crear(req.user as AuthUser | undefined, req.body as any);
  });

  app.get('/pedidos/activos', { preHandler: requireAuth(SCOPES.PEDIDOS_LEER) }, async () => {
    return svc.listarActivos();
  });

  app.post('/pedidos/:id/cobrar', { preHandler: requireAuth(SCOPES.PEDIDOS_COBRAR) }, async (req) => {
    const { id } = req.params as any;
    return svc.cobrar(req.user as AuthUser, id, req.body as any);
  });

  app.post('/pedidos/:id/dividir', { preHandler: requireAuth(SCOPES.PEDIDOS_CREAR) }, async (req) => {
    const { id } = req.params as any;
    const { items } = req.body as any;
    return svc.dividir(req.user as AuthUser, id, items ?? []);
  });

  app.post('/pedidos/:id/anular', { preHandler: requireAuth(SCOPES.PEDIDOS_ANULAR) }, async (req) => {
    const { id } = req.params as any;
    const { motivo } = (req.body as any) ?? {};
    await svc.anular(req.user as AuthUser, id, motivo);
    return { ok: true };
  });

  // Reemplaza la Edge Function enviar-nota-venta — el guard ya exige sesión de cajero/administrador.
  app.post('/pedidos/:id/email-receipt', { preHandler: requireAuth(SCOPES.CAJA_GESTIONAR) }, async (req, reply) => {
    const { email: destino, html, numNota } = req.body as any;
    if (!destino || !html) return reply.code(400).send({ error: 'Faltan email o contenido.' });
    try {
      await email.enviarNotaVenta(destino, html, numNota);
      return { ok: true };
    } catch (e: any) {
      return reply.code(502).send({ error: e.message });
    }
  });
}

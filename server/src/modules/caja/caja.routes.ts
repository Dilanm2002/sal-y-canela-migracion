import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES, type AuthUser } from '../auth/scopes.js';
import { CajaService } from './caja.service.js';

export async function cajaRoutes(app: FastifyInstance) {
  const svc = new CajaService(app);
  const gestionar = requireAuth(SCOPES.CAJA_GESTIONAR);

  app.post('/gastos', { preHandler: gestionar }, async (req) => svc.registrarGasto(req.user as AuthUser, req.body as any));
  app.delete('/gastos/:id', { preHandler: gestionar }, async (req, reply) => {
    await svc.eliminarGasto((req.params as any).id);
    reply.code(204);
  });
  app.get('/gastos', { preHandler: gestionar }, async (req) => {
    const { desde, hasta } = req.query as any;
    return svc.listarGastos(desde, hasta);
  });
  app.get('/gastos/categorias', { preHandler: gestionar }, async () => svc.categoriasGasto());

  app.get('/cash/summary', { preHandler: gestionar }, async (req) => {
    const fecha = (req.query as any).fecha ?? new Date().toISOString().slice(0, 10);
    return svc.resumenDia(fecha);
  });

  app.post('/cash/close', { preHandler: gestionar }, async (req) => {
    const { fecha, fondoInicial, efectivoContado, notas } = req.body as any;
    return svc.cerrarCaja(req.user as AuthUser, fecha, Number(fondoInicial), Number(efectivoContado), notas);
  });
}

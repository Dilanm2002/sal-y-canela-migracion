import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES } from '../auth/scopes.js';
import { CatalogoService } from './catalogo.service.js';

/** Lectura PÚBLICA a propósito (igual que hoy: invitado sin login ve el menú completo). Solo escritura exige sesión + scope. */
export async function catalogoRoutes(app: FastifyInstance) {
  const svc = new CatalogoService(app);
  const escribir = requireAuth(SCOPES.CATALOGO_ESCRIBIR);

  app.get('/categorias', async () => svc.categorias());
  app.post('/categorias', { preHandler: escribir }, async (req) => {
    const { nombre, color } = req.body as any;
    return svc.crearCategoria(nombre, color);
  });

  app.get('/ingredientes', async () => svc.ingredientes());

  app.get('/mesas', async () => svc.mesas());
  app.patch('/mesas/:id/estado', { preHandler: requireAuth(SCOPES.PEDIDOS_CREAR) }, async (req) => {
    const { estado } = req.body as any;
    return svc.cambiarEstadoMesa((req.params as any).id, estado);
  });

  app.get('/platos', async () => svc.platos());
  app.get('/platos/:id/ingredientes', async (req) => svc.ingredientesDePlato((req.params as any).id));
  app.post('/platos', { preHandler: escribir }, async (req) => svc.crearPlato(req.body as any));
  app.patch('/platos/:id', { preHandler: escribir }, async (req) => svc.actualizarPlato((req.params as any).id, req.body as any));
  app.delete('/platos/:id', { preHandler: escribir }, async (req, reply) => {
    await svc.eliminarPlato((req.params as any).id);
    reply.code(204);
  });
  app.patch('/platos/:id/stock', { preHandler: escribir }, async (req) => {
    const { stock, disponible } = req.body as any;
    return svc.ajustarStock((req.params as any).id, Number(stock), disponible);
  });

  app.get('/menu-dia', async (req) => {
    const fecha = (req.query as any).fecha ?? new Date().toISOString().slice(0, 10);
    return svc.menuDia(fecha);
  });
  app.put('/menu-dia', { preHandler: escribir }, async (req) => {
    const { fecha, ...resto } = req.body as any;
    return svc.guardarMenuDia(fecha, resto);
  });
}

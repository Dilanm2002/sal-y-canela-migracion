import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES } from '../auth/scopes.js';
import { RecetasService } from './recetas.service.js';

export async function recetasRoutes(app: FastifyInstance) {
  const svc = new RecetasService(app);
  const leer = requireAuth(SCOPES.EMPLEADOS_LEER); // recetas = info interna de cocina, mismo nivel que ver empleados
  const escribir = requireAuth(SCOPES.ADMIN);

  app.get('/recipes', { preHandler: leer }, async () => svc.listar());
  app.get('/recipes/:id', { preHandler: leer }, async (req) => svc.una((req.params as any).id));
  app.post('/recipes', { preHandler: escribir }, async (req) => {
    const { titulo, secciones } = req.body as any;
    return svc.crear(titulo, secciones ?? []);
  });
  app.delete('/recipes/:id', { preHandler: escribir }, async (req, reply) => {
    await svc.eliminar((req.params as any).id);
    reply.code(204);
  });
}

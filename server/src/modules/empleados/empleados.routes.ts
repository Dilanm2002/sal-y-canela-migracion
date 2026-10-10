import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES, type AuthUser } from '../auth/scopes.js';
import { EmpleadosService } from './empleados.service.js';

export async function empleadosRoutes(app: FastifyInstance) {
  const svc = new EmpleadosService(app);
  const leer = requireAuth(SCOPES.EMPLEADOS_LEER);
  const gestionar = requireAuth(SCOPES.EMPLEADOS_GESTIONAR);
  const rrhh = requireAuth(SCOPES.RRHH_GESTIONAR);
  const propia = requireAuth(SCOPES.ASISTENCIA_PROPIA);

  app.get('/employees', { preHandler: leer }, async () => svc.listar());
  app.post('/employees', { preHandler: gestionar }, async (req) => svc.crear(req.body as any));
  app.patch('/employees/:id', { preHandler: gestionar }, async (req) => svc.actualizar((req.params as any).id, req.body as any));
  app.delete('/employees/:id', { preHandler: gestionar }, async (req, reply) => {
    await svc.eliminar((req.params as any).id);
    reply.code(204);
  });

  app.get('/attendance/today', { preHandler: propia }, async (req) => svc.estadoAsistenciaHoy((req.user as AuthUser).sub));
  app.post('/attendance', { preHandler: propia }, async (req) => svc.marcarAsistencia((req.user as AuthUser).sub));
  app.get('/attendance', { preHandler: rrhh }, async (req) => {
    const { desde, hasta } = req.query as any;
    return svc.listarAsistencias(desde, hasta);
  });

  app.get('/employees/advances', { preHandler: rrhh }, async () => svc.listarAdelantos());
  app.post('/employees/:id/advances', { preHandler: rrhh }, async (req) => {
    const { monto, motivo } = req.body as any;
    return svc.registrarAdelanto((req.params as any).id, Number(monto), motivo, (req.user as AuthUser).sub);
  });

  app.get('/employees/pending-balances', { preHandler: rrhh }, async () => svc.listarSaldosPendientes());
  app.post('/employees/:id/pending-balances', { preHandler: rrhh }, async (req) => {
    const { monto, motivo } = req.body as any;
    return svc.registrarSaldoPendiente((req.params as any).id, Number(monto), motivo, (req.user as AuthUser).sub);
  });

  app.get('/employees/:id/discounts', { preHandler: rrhh }, async (req) => {
    const { desde, hasta } = req.query as any;
    return svc.listarDescuentos(desde, hasta);
  });

  app.post('/employees/:id/payroll', { preHandler: rrhh }, async (req) => {
    const usuId = (req.params as any).id;
    const body = req.body as any;
    return svc.registrarPago(usuId, { ...body, registradoPor: (req.user as AuthUser).sub });
  });

  app.get('/customers', { preHandler: leer }, async () => svc.listarClientes());
}

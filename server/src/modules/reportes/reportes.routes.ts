import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../auth/auth.guard.js';
import { SCOPES } from '../auth/scopes.js';
import { ReportesService } from './reportes.service.js';

const rango = (q: any) => ({
  desde: q.desde ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
  hasta: q.hasta ?? new Date().toISOString().slice(0, 10),
});

export async function reportesRoutes(app: FastifyInstance) {
  const svc = new ReportesService();
  const leer = requireAuth(SCOPES.CAJA_GESTIONAR); // mismos roles que ven caja (cajero/admin) ven reportes

  app.get('/reports/sales', { preHandler: leer }, async (req) => {
    const { desde, hasta } = rango(req.query);
    return svc.ventasDiarias(desde, hasta);
  });
  app.get('/reports/expenses', { preHandler: leer }, async (req) => {
    const { desde, hasta } = rango(req.query);
    return svc.gastosDiarios(desde, hasta);
  });
  app.get('/reports/dashboard', { preHandler: leer }, async (req) => {
    const { desde, hasta } = rango(req.query);
    return svc.resultadoDiario(desde, hasta);
  });
  app.get('/reports/top-products', { preHandler: leer }, async () => svc.topPlatos());
  app.get('/reports/monthly-profit', { preHandler: leer }, async () => svc.utilidadMensual());
  app.get('/reports/cash-reconciliation', { preHandler: leer }, async (req) => {
    const { desde, hasta } = rango(req.query);
    return svc.cuadreCaja(desde, hasta);
  });
  app.get('/reports/sales-by-hour', { preHandler: leer }, async (req) => {
    const { desde, hasta } = rango(req.query);
    return svc.ventasPorHora(desde, hasta);
  });

  app.get('/reports/export.xlsx', { preHandler: leer }, async (req, reply) => {
    const { desde, hasta } = rango(req.query);
    const buffer = await svc.exportarExcel(desde, hasta);
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="reporte_${desde}_${hasta}.xlsx"`)
      .send(buffer);
  });
}

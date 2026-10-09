import { pathToFileURL } from 'url';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { wsRoutes } from './realtime/ws.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { pedidosRoutes } from './modules/pedidos/pedidos.routes.js';
import { cajaRoutes } from './modules/caja/caja.routes.js';
import { catalogoRoutes } from './modules/catalogo/catalogo.routes.js';
import { empleadosRoutes } from './modules/empleados/empleados.routes.js';
import { mensajesRoutes } from './modules/mensajes/mensajes.routes.js';
import { reportesRoutes } from './modules/reportes/reportes.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { recetasRoutes } from './modules/recetas/recetas.routes.js';

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-cambiar-en-produccion-min-32-caracteres!!';
if (JWT_SECRET.length < 32 && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción.');
}

export function buildApp() {
  const app = Fastify({ logger: true });

  app.register(sensible);
  app.register(cors, { origin: true });
  app.register(rateLimit, { global: false });
  app.register(jwt, { secret: JWT_SECRET });
  app.register(websocket);

  app.register(wsRoutes, { prefix: '/api/v1' });
  app.register(authRoutes, { prefix: '/api/v1' });
  app.register(pedidosRoutes, { prefix: '/api/v1' });
  app.register(cajaRoutes, { prefix: '/api/v1' });
  app.register(catalogoRoutes, { prefix: '/api/v1' });
  app.register(empleadosRoutes, { prefix: '/api/v1' });
  app.register(mensajesRoutes, { prefix: '/api/v1' });
  app.register(reportesRoutes, { prefix: '/api/v1' });
  app.register(pushRoutes, { prefix: '/api/v1' });
  app.register(recetasRoutes, { prefix: '/api/v1' });

  app.get('/health', async () => ({ ok: true, ts: new Date().toISOString() }));

  return app;
}

// Comparar contra pathToFileURL (no un template string a mano) es lo único
// que funciona igual en Windows y Unix — en Windows import.meta.url trae
// barras '/' y process.argv[1] trae '\', así que `file://${argv[1]}` nunca
// calzaba y el servidor arrancaba y se cerraba solo sin escuchar (bug real,
// encontrado al levantarlo de verdad — 2026-10-09).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = buildApp();
  app.listen({ port: Number(process.env.PORT ?? 3001), host: '0.0.0.0' }).catch((e) => {
    app.log.error(e);
    process.exit(1);
  });
}

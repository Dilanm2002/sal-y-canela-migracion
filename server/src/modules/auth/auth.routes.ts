import type { FastifyInstance } from 'fastify';
import { AuthService } from './auth.service.js';
import { requireAuth } from './auth.guard.js';
import type { AuthUser } from './scopes.js';

const ctxDe = (req: any) => ({ ip: req.ip, userAgent: req.headers['user-agent'] });

export async function authRoutes(app: FastifyInstance) {
  const auth = new AuthService(app);

  app.post('/auth/register', {
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
  }, async (req) => {
    const body = req.body as any;
    const r = await auth.register(body, ctxDe(req));
    return r;
  });

  app.post('/auth/login', {
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, async (req) => {
    const body = req.body as any;
    return auth.login(body, ctxDe(req));
  });

  app.post('/auth/google', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (req) => {
    const { access_token } = req.body as any;
    return auth.loginGoogle(access_token, ctxDe(req));
  });

  app.post('/auth/logout', { preHandler: requireAuth() }, async (req, reply) => {
    await auth.logout(req.user as AuthUser);
    reply.code(204);
  });

  app.get('/auth/me', { preHandler: requireAuth() }, async (req) => auth.me((req.user as AuthUser).sub));

  app.post('/auth/switch-role', { preHandler: requireAuth() }, async (req) => {
    const { rol } = req.body as any;
    return auth.switchRole(req.user as AuthUser, rol, ctxDe(req));
  });

  app.post('/auth/change-password', {
    preHandler: requireAuth(),
    config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const { actual, nueva } = req.body as any;
    await auth.changePassword(req.user as AuthUser, actual, nueva);
    reply.code(204);
  });
}

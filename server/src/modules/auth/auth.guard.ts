import type { FastifyReply, FastifyRequest } from 'fastify';
import { resolverSesion } from './session.service.js';
import type { AuthUser, Scope } from './scopes.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

/**
 * Valida el Bearer JWT, confirma en sesion_jwt que la sesión siga vigente y
 * el usuario activo (recalcula roles/scope desde la base, no del token), y
 * si se pasó `requiredScope`, exige que lo tenga. 401 sin sesión válida,
 * 403 sin permisos — mismo contrato que JwtAuthGuard de DescubreEC.
 */
export function requireAuth(requiredScope?: Scope) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: 'Debes iniciar sesión para realizar esta acción.' });
    }
    let payload: AuthUser;
    try {
      payload = req.server.jwt.verify<AuthUser>(header.slice(7));
    } catch {
      return reply.code(401).send({ error: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    }
    const user = await resolverSesion(payload);
    if (!user) {
      return reply.code(401).send({ error: 'Tu cuenta ya no está activa o la sesión fue cerrada.' });
    }
    if (requiredScope && !user.scope.includes(requiredScope)) {
      return reply.code(403).send({ error: `No tienes permisos suficientes (requiere: ${requiredScope}).` });
    }
    req.user = user;
  };
}

/**
 * Dejar pasar peticiones anónimas (req.user queda undefined) — para rutas
 * que un invitado SIN login puede usar (crear pedido, contacto), igual que
 * hoy (§6/§16.3 de DOCUMENTACION-MIGRACION.md: "invitado | catálogo, crear
 * pedido, contacto"). Si viene un Bearer válido, igual se resuelve el
 * usuario (un cliente logueado también puede pedir, con su usu_id).
 */
export async function optionalAuth(req: FastifyRequest) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return;
  try {
    const payload = req.server.jwt.verify<AuthUser>(header.slice(7));
    req.user = (await resolverSesion(payload)) ?? undefined;
  } catch {
    req.user = undefined;
  }
}

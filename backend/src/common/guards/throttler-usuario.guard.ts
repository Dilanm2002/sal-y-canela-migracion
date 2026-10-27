import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  InjectThrottlerOptions, InjectThrottlerStorage, ThrottlerGuard, ThrottlerModuleOptions, ThrottlerStorage,
} from '@nestjs/throttler';

/**
 * Límite de peticiones por USUARIO (01 B.9.3): en el restaurante todas las tablets salen por
 * una sola IP pública, así que limitar solo por IP haría que mesero, caja y cocina compartan
 * el contador. Con token VÁLIDO (firma y expiración verificadas) se agrupa por `sub`; sin token
 * o con un token que no verifica, por IP. Nunca se usa un `sub` sin verificar: si no, un
 * atacante cambiaría el `sub` en cada petición y saltaría los límites de login/register/pedidos.
 */
@Injectable()
export class ThrottlerUsuarioGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly jwt: JwtService,
  ) {
    super(options, storage, reflector);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> { // eslint-disable-line @typescript-eslint/no-explicit-any
    return trackerDe(req, (t) => this.jwt.verify<{ sub?: unknown }>(t));
  }
}

/** `verificar` debe lanzar si la firma o la expiración no son válidas (JwtService.verify). */
export function trackerDe(
  req: { headers?: Record<string, unknown>; ip?: string },
  verificar: (token: string) => { sub?: unknown },
): string {
  const auth = req.headers?.authorization;
  // Mismos esquemas que acepta JwtAuthGuard: «Bearer» y «DPoP»
  const token = typeof auth === 'string' ? /^(?:Bearer|DPoP) (.+)$/i.exec(auth)?.[1] : undefined;
  if (token) {
    try {
      const p = verificar(token.trim());
      if (typeof p?.sub === 'string' && p.sub) return `u:${p.sub}`;
    } catch {
      /* token falsificado, vencido o ilegible → cuenta por IP */
    }
  }
  return `ip:${req.ip}`;
}

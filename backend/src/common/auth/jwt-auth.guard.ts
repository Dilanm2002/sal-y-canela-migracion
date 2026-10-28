import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY, PERMITE_CAMBIO_PENDIENTE_KEY, SCOPES_ANY_KEY, SCOPES_KEY } from './auth.decorators';
import { AuthUser, Scope } from './scopes';
import { SessionService } from './session.service';

export type AuthRequest = Request & { user?: AuthUser; id?: string };

/** Acepta `Bearer <t>` y, por compatibilidad con DescubreEC, `DPoP <t>` (sin prueba de posesión). */
export function extractToken(req: Request): string | undefined {
  const [type, token] = req.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' || type === 'DPoP' ? token : undefined;
}

/**
 * Valida el token, confirma en la base que la sesión siga viva y el usuario activo (roles y
 * scopes recalculados desde la base, rol activo según D2) y aplica @Scopes / @ScopesAny.
 * 401 sin sesión válida, 403 sin permisos. Mensajes de 03 §4.3.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const objetivos = [context.getHandler(), context.getClass()];

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, objetivos)) {
      req.user = await usuarioOpcional(req, this.jwt, this.sessions);
      return true;
    }

    const token = extractToken(req);
    if (!token) throw new UnauthorizedException('Debes iniciar sesión para realizar esta acción.');

    let payload: AuthUser;
    try {
      payload = await this.jwt.verifyAsync<AuthUser>(token);
    } catch {
      throw new UnauthorizedException('Tu sesión expiró. Vuelve a iniciar sesión.');
    }
    const user = await this.sessions.resolver(payload);
    if (!user) throw new UnauthorizedException('Tu cuenta ya no está activa o la sesión fue cerrada.');
    req.user = user;

    // Contraseña temporal (la puso el administrador): solo puede ver su perfil, cambiarla o salir
    if (user.debeCambiarPassword && !this.reflector.getAllAndOverride<boolean>(PERMITE_CAMBIO_PENDIENTE_KEY, objetivos)) {
      throw new ForbiddenException({ message: 'Debes crear una contraseña nueva antes de continuar.', code: 'CAMBIO_PASSWORD_REQUERIDO' });
    }

    const required = this.reflector.getAllAndOverride<Scope[]>(SCOPES_KEY, objetivos);
    if (required?.length) {
      const granted = new Set(user.scope);
      const missing = required.filter((s) => !granted.has(s));
      if (missing.length) throw new ForbiddenException(`No tienes permisos suficientes (requiere: ${missing.join(', ')}).`);
    }

    const any = this.reflector.getAllAndOverride<Scope[]>(SCOPES_ANY_KEY, objetivos);
    if (any?.length && !any.some((s) => user.scope.includes(s))) {
      throw new ForbiddenException(`No tienes permisos suficientes (requiere uno de: ${any.join(', ')}).`);
    }
    return true;
  }
}

/** Igual que JwtAuthGuard pero deja pasar peticiones anónimas (req.user queda undefined). */
@Injectable()
export class OptionalJwtGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    req.user = await usuarioOpcional(req, this.jwt, this.sessions);
    return true;
  }
}

/** Token válido → usuario; sin token o cualquier fallo → invitado silencioso (undefined). */
async function usuarioOpcional(req: Request, jwt: JwtService, sessions: SessionService): Promise<AuthUser | undefined> {
  const token = extractToken(req);
  if (!token) return undefined;
  try {
    const payload = await jwt.verifyAsync<AuthUser>(token);
    return (await sessions.resolver(payload)) ?? undefined;
  } catch {
    return undefined;
  }
}

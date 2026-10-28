import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { AuthUser, Scope } from './scopes';

export const SCOPES_KEY = 'required_scopes';
export const SCOPES_ANY_KEY = 'any_scopes';
export const IS_PUBLIC_KEY = 'is_public';
export const PERMITE_CAMBIO_PENDIENTE_KEY = 'permite_cambio_pendiente';

/** Exige que la sesión tenga TODOS los scopes indicados (403 si falta alguno). */
export const Scopes = (...scopes: Scope[]) => SetMetadata(SCOPES_KEY, scopes);

/** Exige AL MENOS UNO de los scopes indicados (p. ej. recetas: empleados:leer o pedidos:gestionar). */
export const ScopesAny = (...scopes: Scope[]) => SetMetadata(SCOPES_ANY_KEY, scopes);

/**
 * Marca una ruta como pública dentro de un controlador protegido con `@UseGuards(JwtAuthGuard)`:
 * el guard no exige token; si llega uno válido, igual deja el usuario en `req.user`.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Ruta que puede usar quien tiene una contraseña temporal pendiente de cambiar (me, change-password, logout). */
export const PermiteCambioPendiente = () => SetMetadata(PERMITE_CAMBIO_PENDIENTE_KEY, true);

/** Inyecta el usuario autenticado (o undefined si la ruta es pública u OptionalJwtGuard). */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined => ctx.switchToHttp().getRequest().user,
);

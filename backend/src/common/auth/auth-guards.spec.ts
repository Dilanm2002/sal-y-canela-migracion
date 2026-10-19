import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'crypto';
import { IS_PUBLIC_KEY, SCOPES_ANY_KEY, SCOPES_KEY } from './auth.decorators';
import { JwtAuthGuard, OptionalJwtGuard } from './jwt-auth.guard';
import { AuthUser, Rol, SCOPES, diaPermitido, scopesDe } from './scopes';
import { SessionService } from './session.service';

const jwt = new JwtService({ secret: randomBytes(32).toString('hex') });
const cajero: AuthUser = { sub: 'usu000000001', nombre: 'QA', email: null, roles: [Rol.CAJERO], rolActivo: Rol.CAJERO, scope: scopesDe(Rol.CAJERO), jti: 'j1' };

function ctx(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ctx,
    getClass: () => Object,
  } as unknown as ExecutionContext;
}

function reflector(meta: Record<string, unknown>): Reflector {
  return { getAllAndOverride: (key: string) => meta[key] } as unknown as Reflector;
}

const sesiones = (u: AuthUser | null) => ({ resolver: jest.fn().mockResolvedValue(u) }) as unknown as SessionService;

describe('JwtAuthGuard', () => {
  it('401 sin token', async () => {
    const g = new JwtAuthGuard(jwt, reflector({}), sesiones(cajero));
    await expect(g.canActivate(ctx({ headers: {} }))).rejects.toThrow(new UnauthorizedException('Debes iniciar sesión para realizar esta acción.'));
  });

  it('401 con token inválido', async () => {
    const g = new JwtAuthGuard(jwt, reflector({}), sesiones(cajero));
    await expect(g.canActivate(ctx({ headers: { authorization: 'Bearer x.y.z' } }))).rejects.toThrow('Tu sesión expiró. Vuelve a iniciar sesión.');
  });

  it('401 si la sesión fue revocada', async () => {
    const token = await jwt.signAsync({ ...cajero });
    const g = new JwtAuthGuard(jwt, reflector({}), sesiones(null));
    await expect(g.canActivate(ctx({ headers: { authorization: `Bearer ${token}` } }))).rejects.toThrow(
      'Tu cuenta ya no está activa o la sesión fue cerrada.',
    );
  });

  it('deja req.user y respeta @Scopes', async () => {
    const token = await jwt.signAsync({ ...cajero });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await expect(new JwtAuthGuard(jwt, reflector({ [SCOPES_KEY]: [SCOPES.CAJA_GESTIONAR] }), sesiones(cajero)).canActivate(ctx(req))).resolves.toBe(true);
    expect((req.user as AuthUser).sub).toBe(cajero.sub);
    await expect(
      new JwtAuthGuard(jwt, reflector({ [SCOPES_KEY]: [SCOPES.ADMIN] }), sesiones(cajero)).canActivate(ctx({ headers: { authorization: `Bearer ${token}` } })),
    ).rejects.toThrow(new ForbiddenException('No tienes permisos suficientes (requiere: admin:full).'));
  });

  it('@ScopesAny exige al menos uno', async () => {
    const token = await jwt.signAsync({ ...cajero });
    const h = { headers: { authorization: `Bearer ${token}` } };
    await expect(
      new JwtAuthGuard(jwt, reflector({ [SCOPES_ANY_KEY]: [SCOPES.EMPLEADOS_LEER, SCOPES.PEDIDOS_GESTIONAR] }), sesiones(cajero)).canActivate(ctx(h)),
    ).resolves.toBe(true);
    await expect(
      new JwtAuthGuard(jwt, reflector({ [SCOPES_ANY_KEY]: [SCOPES.ADMIN, SCOPES.PEDIDOS_GESTIONAR] }), sesiones(cajero)).canActivate(ctx(h)),
    ).rejects.toThrow('requiere uno de: admin:full, pedidos:gestionar');
  });

  it('@Public deja pasar sin token', async () => {
    const req: Record<string, unknown> = { headers: {} };
    await expect(new JwtAuthGuard(jwt, reflector({ [IS_PUBLIC_KEY]: true }), sesiones(cajero)).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });
});

describe('OptionalJwtGuard', () => {
  it('nunca lanza: token roto → invitado', async () => {
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer roto' } };
    await expect(new OptionalJwtGuard(jwt, sesiones(cajero)).canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('token válido → usuario', async () => {
    const token = await jwt.signAsync({ ...cajero });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await new OptionalJwtGuard(jwt, sesiones(cajero)).canActivate(ctx(req));
    expect((req.user as AuthUser).rolActivo).toBe(Rol.CAJERO);
  });
});

describe('SessionService.resolver', () => {
  const svc = (fila: unknown) => new SessionService({ one: jest.fn().mockResolvedValue(fila) } as never, jwt);

  it('respeta el rol activo del token si sigue asignado (D2)', async () => {
    const u = await svc({ activo: true, vigente: true, roles: ['administrador', 'mesero'] }).resolver({ ...cajero, rolActivo: Rol.MESERO });
    expect(u?.rolActivo).toBe(Rol.MESERO);
    expect(u?.scope).toEqual(scopesDe(Rol.MESERO));
  });

  it('si el rol del token ya no está asignado usa el principal', async () => {
    const u = await svc({ activo: true, vigente: true, roles: ['cajero'] }).resolver({ ...cajero, rolActivo: Rol.ADMINISTRADOR });
    expect(u?.rolActivo).toBe(Rol.CAJERO);
  });

  it.each([
    ['inactivo', { activo: false, vigente: true, roles: ['cajero'] }],
    ['revocada o vencida', { activo: true, vigente: false, roles: ['cajero'] }],
    ['sin roles', { activo: true, vigente: true, roles: [] }],
    ['sin sesión', null],
  ])('null si %s', async (_c, fila) => {
    expect(await svc(fila).resolver(cajero)).toBeNull();
  });

  it('null si falta jti o sub', async () => {
    expect(await svc({}).resolver({ ...cajero, jti: undefined })).toBeNull();
    expect(await svc({}).resolver({ ...cajero, sub: '' })).toBeNull();
  });
});

describe('diaPermitido (historial de caja solo para el administrador)', () => {
  const admin: AuthUser = { ...cajero, roles: [Rol.ADMINISTRADOR], rolActivo: Rol.ADMINISTRADOR, scope: scopesDe(Rol.ADMINISTRADOR) };
  it('el cajero siempre consulta hoy, pida el día que pida', () => {
    expect(diaPermitido(cajero, '2026-10-13', '2026-10-19')).toBe('2026-10-19');
    expect(diaPermitido(cajero, undefined, '2026-10-19')).toBe('2026-10-19');
  });
  it('el administrador consulta el día que pida', () => {
    expect(diaPermitido(admin, '2026-10-13', '2026-10-19')).toBe('2026-10-13');
  });
});

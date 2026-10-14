import { esAdmin, esRolValido, Rol, rolPrincipal, SCOPES, scopesDe, tieneScope, AuthUser } from './scopes';

describe('scopes', () => {
  it('rolPrincipal sigue la prioridad admin > cajero > cocinero > mesero > usuario', () => {
    expect(rolPrincipal(['mesero', 'cajero'])).toBe(Rol.CAJERO);
    expect(rolPrincipal(['usuario', 'administrador'])).toBe(Rol.ADMINISTRADOR);
    expect(rolPrincipal([])).toBe(Rol.USUARIO);
    expect(rolPrincipal(['desconocido'])).toBe(Rol.USUARIO);
  });

  it('scopesDe devuelve solo los del rol activo (no la unión)', () => {
    expect(scopesDe(Rol.MESERO)).not.toContain(SCOPES.PEDIDOS_COBRAR);
    expect(scopesDe(Rol.CAJERO)).toContain(SCOPES.PEDIDOS_COBRAR);
    expect(scopesDe('otro' as Rol)).toEqual(scopesDe(Rol.USUARIO));
  });

  it('el administrador NO tiene asistencia:propia', () => {
    expect(scopesDe(Rol.ADMINISTRADOR)).not.toContain(SCOPES.ASISTENCIA_PROPIA);
    expect(scopesDe(Rol.ADMINISTRADOR)).toContain(SCOPES.ADMIN);
  });

  it('esRolValido / tieneScope / esAdmin', () => {
    expect(esRolValido('cocinero')).toBe(true);
    expect(esRolValido('invitado')).toBe(false);
    const u: AuthUser = { sub: 'usu1', nombre: 'QA', email: null, roles: [Rol.CAJERO], rolActivo: Rol.CAJERO, scope: scopesDe(Rol.CAJERO) };
    expect(tieneScope(u, SCOPES.CAJA_GESTIONAR)).toBe(true);
    expect(esAdmin(u)).toBe(false);
    expect(esAdmin({ ...u, scope: scopesDe(Rol.ADMINISTRADOR) })).toBe(true);
    expect(esAdmin(undefined)).toBe(false);
  });
});

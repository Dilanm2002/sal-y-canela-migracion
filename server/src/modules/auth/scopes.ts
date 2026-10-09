/**
 * Roles y permisos de Sal y Canela (5 roles reales, ver DOCUMENTACION-MIGRACION.md
 * §6 y §16.3). Igual que en DescubreEC, las rutas se protegen por *scope*, no
 * por nombre de rol suelto — así un cambio de política de permisos no obliga
 * a tocar cada controlador.
 */
export enum Rol {
  ADMINISTRADOR = 'administrador',
  CAJERO = 'cajero',
  MESERO = 'mesero',
  COCINERO = 'cocinero',
  USUARIO = 'usuario',
}

export const SCOPES = {
  CATALOGO_LEER: 'catalogo:leer',
  CATALOGO_ESCRIBIR: 'catalogo:escribir',
  PEDIDOS_LEER: 'pedidos:leer',
  PEDIDOS_CREAR: 'pedidos:crear',
  PEDIDOS_COBRAR: 'pedidos:cobrar',
  PEDIDOS_ANULAR: 'pedidos:anular',
  PEDIDOS_GESTIONAR: 'pedidos:gestionar', // estados cocina/bar, prioridad
  CAJA_GESTIONAR: 'caja:gestionar', // gastos, cierre, resumen
  EMPLEADOS_LEER: 'empleados:leer',
  EMPLEADOS_GESTIONAR: 'empleados:gestionar',
  RRHH_GESTIONAR: 'rrhh:gestionar',
  MENSAJES_LEER: 'mensajes:leer',
  ASISTENCIA_PROPIA: 'asistencia:propia',
  ADMIN: 'admin:full',
} as const;

export type Scope = (typeof SCOPES)[keyof typeof SCOPES];

/**
 * cocinero es EXCLUSIVO (regla de negocio actual, §11.7 — no se combina con
 * cajero/mesero); los demás roles sí pueden coexistir en un mismo usuario.
 */
export const SCOPES_POR_ROL: Record<Rol, Scope[]> = {
  [Rol.USUARIO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_CREAR],
  [Rol.MESERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.ASISTENCIA_PROPIA],
  [Rol.COCINERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_GESTIONAR, SCOPES.ASISTENCIA_PROPIA],
  [Rol.CAJERO]: [
    SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR, SCOPES.PEDIDOS_ANULAR,
    SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER, SCOPES.MENSAJES_LEER, SCOPES.ASISTENCIA_PROPIA,
  ],
  [Rol.ADMINISTRADOR]: [
    SCOPES.CATALOGO_LEER, SCOPES.CATALOGO_ESCRIBIR, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR,
    SCOPES.PEDIDOS_ANULAR, SCOPES.PEDIDOS_GESTIONAR, SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER,
    SCOPES.EMPLEADOS_GESTIONAR, SCOPES.RRHH_GESTIONAR, SCOPES.MENSAJES_LEER, SCOPES.ADMIN,
  ],
};

const PRIORIDAD: Rol[] = [Rol.ADMINISTRADOR, Rol.CAJERO, Rol.COCINERO, Rol.MESERO, Rol.USUARIO];

/** Rol principal (prioridad más alta) de un conjunto de roles asignados. */
export const rolPrincipal = (roles: string[]): Rol =>
  PRIORIDAD.find((r) => roles.includes(r)) ?? Rol.USUARIO;

export const esRolValido = (r: string): r is Rol => Object.values(Rol).includes(r as Rol);

export const scopesDe = (rol: Rol): Scope[] => SCOPES_POR_ROL[rol] ?? SCOPES_POR_ROL[Rol.USUARIO];

export interface AuthUser {
  /** usu_id */
  sub: string;
  nombre: string;
  email: string | null;
  /** todos los roles que tiene asignados (multi-rol, ej. cajero+mesero) */
  roles: Rol[];
  /** el rol con el que está operando AHORA la sesión (cambia con /auth/switch-role) */
  rolActivo: Rol;
  scope: Scope[];
  /** ses_id (fila en sesion_jwt): permite revocar esta sesión puntual */
  jti?: string;
}

export const tieneScope = (u: AuthUser, s: Scope) => u.scope.includes(s);

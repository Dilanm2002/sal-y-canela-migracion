/**
 * Roles y scopes de Sal y Canela — copia LITERAL de migracion/server/src/modules/auth/scopes.ts
 * (spec 03 §4.1). Los roles vienen de la tabla `roles`: rol001 administrador, rol002 cajero,
 * rol003 mesero, rol004 usuario, rol005 cocinero.
 *
 * Diferencia con DescubreEC que se conserva: la sesión opera con UN rol activo (cambia con
 * POST /auth/switch-role) y los scopes son los de ese rol, NO la unión de todos (D2).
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

/** cocinero es EXCLUSIVO (no se combina con cajero/mesero); los demás roles pueden coexistir. */
export const SCOPES_POR_ROL: Record<Rol, Scope[]> = {
  [Rol.USUARIO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_CREAR],
  [Rol.MESERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.ASISTENCIA_PROPIA],
  [Rol.COCINERO]: [SCOPES.CATALOGO_LEER, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_GESTIONAR, SCOPES.ASISTENCIA_PROPIA],
  // El cajero crea y edita productos desde Caja (sin entrar al panel, que tiene información sensible)
  [Rol.CAJERO]: [
    SCOPES.CATALOGO_LEER, SCOPES.CATALOGO_ESCRIBIR, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR, SCOPES.PEDIDOS_ANULAR,
    SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER, SCOPES.MENSAJES_LEER, SCOPES.ASISTENCIA_PROPIA,
  ],
  [Rol.ADMINISTRADOR]: [
    SCOPES.CATALOGO_LEER, SCOPES.CATALOGO_ESCRIBIR, SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR, SCOPES.PEDIDOS_COBRAR,
    SCOPES.PEDIDOS_ANULAR, SCOPES.PEDIDOS_GESTIONAR, SCOPES.CAJA_GESTIONAR, SCOPES.EMPLEADOS_LEER,
    SCOPES.EMPLEADOS_GESTIONAR, SCOPES.RRHH_GESTIONAR, SCOPES.MENSAJES_LEER, SCOPES.ADMIN,
  ],
};

export const PRIORIDAD: Rol[] = [Rol.ADMINISTRADOR, Rol.CAJERO, Rol.COCINERO, Rol.MESERO, Rol.USUARIO];
export const rolPrincipal = (roles: string[]): Rol => PRIORIDAD.find((r) => roles.includes(r)) ?? Rol.USUARIO;
export const esRolValido = (r: string): r is Rol => Object.values(Rol).includes(r as Rol);
export const scopesDe = (rol: Rol): Scope[] => SCOPES_POR_ROL[rol] ?? SCOPES_POR_ROL[Rol.USUARIO];

export interface AuthUser {
  sub: string; // usu_id
  nombre: string;
  email: string | null;
  roles: Rol[]; // todos los asignados (multi-rol)
  rolActivo: Rol; // con el que opera la sesión (cambia con /auth/switch-role)
  scope: Scope[];
  jti?: string; // ses_id en sesion_jwt
  /** Contraseña temporal puesta por el administrador: debe cambiarla antes de seguir (cambio-password.ts). */
  debeCambiarPassword?: boolean;
}
export const tieneScope = (u: AuthUser, s: Scope) => u.scope.includes(s);
export const esAdmin = (u: AuthUser | undefined | null) => !!u && u.scope.includes(SCOPES.ADMIN);

/**
 * Día que puede consultar la sesión: el administrador cualquiera; el resto del personal (caja) solo hoy.
 * Lo de días pasados (cobrados, gastos, resumen) es historial y queda para el panel del administrador.
 */
export const diaPermitido = (u: AuthUser | undefined | null, fecha: string | undefined, hoy: string): string | undefined =>
  esAdmin(u) ? fecha : hoy;

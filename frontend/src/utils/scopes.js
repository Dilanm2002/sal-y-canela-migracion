/** Scopes reales del backend (03 §4.1). No existen otros. */
export const SCOPES = {
  CATALOGO_LEER: 'catalogo:leer',
  CATALOGO_ESCRIBIR: 'catalogo:escribir',
  PEDIDOS_LEER: 'pedidos:leer',
  PEDIDOS_CREAR: 'pedidos:crear',
  PEDIDOS_COBRAR: 'pedidos:cobrar',
  PEDIDOS_ANULAR: 'pedidos:anular',
  PEDIDOS_GESTIONAR: 'pedidos:gestionar',
  CAJA_GESTIONAR: 'caja:gestionar',
  EMPLEADOS_LEER: 'empleados:leer',
  EMPLEADOS_GESTIONAR: 'empleados:gestionar',
  RRHH_GESTIONAR: 'rrhh:gestionar',
  MENSAJES_LEER: 'mensajes:leer',
  ASISTENCIA_PROPIA: 'asistencia:propia',
  ADMIN: 'admin:full',
};

/** Roles de la BD (tabla roles). */
export const ROLES = ['administrador', 'cajero', 'mesero', 'cocinero', 'usuario'];

/** Pantalla de inicio de cada rol: tras el login, tras switch-role y en /admin sin admin:full. */
export const INICIO_POR_ROL = { administrador: '/admin', cajero: '/caja', mesero: '/mesero', cocinero: '/cocina', usuario: '/' };

/**
 * Pantallas operativas del personal (rutas fuera del panel, con el header público).
 * `puede(auth)` decide si se muestra el acceso y si la ruta deja entrar.
 */
export const STAFF_PANTALLAS = {
  caja: { to: '/caja', label: 'Caja', puede: ({ hasScope }) => hasScope(SCOPES.CAJA_GESTIONAR) },
  // pedidos:crear también lo tiene el cliente: la vista de mesero es solo para personal que no es cocina
  mesero: {
    to: '/mesero',
    label: 'Mesero',
    puede: ({ hasScope, user }) => hasScope(SCOPES.PEDIDOS_CREAR) && ['mesero', 'cajero', 'administrador'].includes(user?.rolActivo),
  },
  cocina: { to: '/cocina', label: 'Cocina', puede: ({ hasScope }) => hasScope(SCOPES.PEDIDOS_GESTIONAR) },
};

import {
  BarChart3, Banknote, BookOpen, CalendarDays, ClipboardList, IdCard, LayoutGrid, Mail, Package, Receipt, Search, Users, UtensilsCrossed,
} from 'lucide-react';
import { SCOPES } from '../utils/scopes';

/**
 * Navegación del panel, agrupada como en DescubreEC. Vive aparte de AdminLayout para que el header
 * público pueda saber si mostrar «Admin» sin descargar el panel (ni admin.css).
 * Un ítem se ve si hasScope(scope) || hasScope(scopeAlt). `badge` = clave de counts (AdminCtx).
 */
export const NAV = [
  { group: 'GENERAL', items: [
    { to: '/admin', end: true, label: 'Dashboard', icon: LayoutGrid, scope: SCOPES.ADMIN },
  ] },
  { group: 'NEGOCIO', items: [
    { to: '/admin/productos', label: 'Productos', titulo: 'Catálogo de Productos', icon: UtensilsCrossed, scope: SCOPES.CATALOGO_ESCRIBIR },
    { to: '/admin/pedidos', label: 'Pedidos', titulo: 'Pedidos activos', icon: ClipboardList, scope: SCOPES.ADMIN, badge: 'pendientes' },
    { to: '/admin/stock', label: 'Stock', titulo: 'Gestión de Stock', icon: Package, scope: SCOPES.CATALOGO_ESCRIBIR, badge: 'stockBajo' },
    { to: '/admin/menu-dia', label: 'Menú del Día', icon: CalendarDays, scope: SCOPES.CATALOGO_ESCRIBIR },
    { to: '/admin/recetas', label: 'Recetas', icon: BookOpen, scope: SCOPES.EMPLEADOS_LEER, scopeAlt: SCOPES.PEDIDOS_GESTIONAR },
  ] },
  { group: 'PERSONAS', items: [
    { to: '/admin/empleados', label: 'Empleados', icon: IdCard, scope: SCOPES.EMPLEADOS_GESTIONAR },
    { to: '/admin/clientes', label: 'Clientes', icon: Users, scope: SCOPES.ADMIN },
    { to: '/admin/rrhh', label: 'Recursos Humanos', icon: Banknote, scope: SCOPES.RRHH_GESTIONAR },
  ] },
  { group: 'ANÁLISIS', items: [
    { to: '/admin/reportes', label: 'Reportes', titulo: 'Reportes de Ventas', icon: BarChart3, scope: SCOPES.ADMIN },
    { to: '/admin/consultas', label: 'Consultas', titulo: 'Consultas de Ventas', icon: Search, scope: SCOPES.ADMIN },
    { to: '/admin/gastos', label: 'Gastos', titulo: 'Control de Gastos', icon: Receipt, scope: SCOPES.CAJA_GESTIONAR },
    { to: '/admin/mensajes', label: 'Mensajes', titulo: 'Mensajes de contacto', icon: Mail, scope: SCOPES.MENSAJES_LEER, badge: 'unread' },
  ] },
];

/**
 * ¿El usuario puede ver este ítem del NAV? El panel es SOLO del administrador (la información del
 * negocio no se muestra a cajero, mesero ni cocina, que tienen su propia pantalla).
 */
export const puedeVer = (item, hasScope) =>
  hasScope(SCOPES.ADMIN) && (hasScope(item.scope) || (!!item.scopeAlt && hasScope(item.scopeAlt)));

/** NAV filtrado por permisos (grupos vacíos fuera). */
export const navVisible = (hasScope) =>
  NAV.map((g) => ({ ...g, items: g.items.filter((i) => puedeVer(i, hasScope)) })).filter((g) => g.items.length);

/** Primera ruta del panel que el usuario puede abrir (o null si ninguna). */
export const primeraRutaAdmin = (hasScope) => navVisible(hasScope)[0]?.items[0]?.to ?? null;

/** Ítem del NAV que corresponde a una ruta (para el título del topbar y el guard por ruta). */
export const itemDeRuta = (pathname) =>
  NAV.flatMap((g) => g.items).find((i) => (i.end ? pathname === i.to || pathname === `${i.to}/` : pathname.startsWith(i.to))) ?? null;

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import {
  BarChart3, BookOpen, CalendarClock, ChefHat, ClipboardList, Coffee, ExternalLink, Home,
  LayoutGrid, LogOut, Mail, Menu, Package, Users, UserCog, Wallet, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../stores/auth.store';

interface ItemNav {
  to: string;
  end?: boolean;
  label: string;
  icon: LucideIcon;
  badge?: 'pedidos' | 'mensajes';
}

/** Navegación agrupada — mismo criterio (estructura + íconos lucide-react en vez
 * de emojis) que el panel Admin de DescubreEC (Proyecto Ecommerce). */
const NAV: { group: string; items: ItemNav[] }[] = [
  { group: 'GENERAL', items: [{ to: '', end: true, label: 'Dashboard', icon: LayoutGrid }] },
  {
    group: 'NEGOCIO',
    items: [
      { to: 'productos', label: 'Productos', icon: ChefHat },
      { to: 'pedidos', label: 'Pedidos', icon: ClipboardList, badge: 'pedidos' },
      { to: 'stock', label: 'Stock', icon: Package },
      { to: 'menu-dia', label: 'Menú del Día', icon: CalendarClock },
      { to: 'recetas', label: 'Recetas', icon: BookOpen },
    ],
  },
  {
    group: 'PERSONAS',
    items: [
      { to: 'empleados', label: 'Empleados', icon: Users },
      { to: 'clientes', label: 'Clientes', icon: UserCog },
      { to: 'rrhh', label: 'Recursos Humanos', icon: Coffee },
    ],
  },
  {
    group: 'ANÁLISIS',
    items: [
      { to: 'reportes', label: 'Reportes', icon: BarChart3 },
      { to: 'gastos', label: 'Gastos', icon: Wallet },
      { to: 'mensajes', label: 'Mensajes', icon: Mail, badge: 'mensajes' },
    ],
  },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<{ pedidos: number; mensajes: number }>({ pedidos: 0, mensajes: 0 });
  const sidebarRef = useRef<HTMLElement>(null);

  const refrescarContadores = useCallback(() => {
    api.get<unknown[]>('/pedidos/activos').then((r) => setCounts((c) => ({ ...c, pedidos: r.length }))).catch(() => {});
    api.get<{ count: number }>('/messages/unread-count').then((r) => setCounts((c) => ({ ...c, mensajes: r.count }))).catch(() => {});
  }, []);

  useEffect(() => {
    refrescarContadores();
    const t = setInterval(refrescarContadores, 30000);
    return () => clearInterval(t);
  }, [refrescarContadores]);

  useEffect(() => { setOpen(false); }, [pathname]);

  const actual = NAV.flatMap((g) => g.items).find((i) => (i.end ? pathname === `/admin${i.to ? '/' + i.to : ''}` : pathname.startsWith(`/admin/${i.to}`))) ?? NAV[0].items[0];

  if (!user?.scope.includes('admin:full')) {
    return <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No tienes acceso al panel de administración.</p>;
  }

  return (
    <div className="adm-layout">
      <aside ref={sidebarRef} className={`adm-sidebar ${open ? 'open' : ''}`} aria-label="Navegación del panel">
        <button type="button" className="adm-icon-btn" style={{ position: 'absolute', top: 10, right: 10, display: open ? 'inline-grid' : 'none', color: '#fff', background: 'rgba(255,255,255,.1)', border: 'none' }} onClick={() => setOpen(false)} aria-label="Cerrar menú">
          <X size={18} aria-hidden="true" />
        </button>
        <Link to="/admin" className="adm-brand">
          <span className="adm-brand-mark" aria-hidden="true"><Coffee size={18} /></span>
          <span>
            <span className="adm-brand-name">Sal y Canela</span>
            <span className="adm-brand-sub">Panel Admin</span>
          </span>
        </Link>
        <nav className="adm-nav">
          {NAV.map((g) => (
            <div key={g.group} className="adm-nav-group">
              <span className="adm-nav-label">{g.group}</span>
              {g.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `adm-nav-item ${isActive ? 'active' : ''}`}>
                  <i.icon size={18} aria-hidden="true" />
                  {i.label}
                  {i.badge && counts[i.badge] > 0 && (
                    <span className="adm-nav-badge" aria-label={`${counts[i.badge]} ${i.badge === 'mensajes' ? 'sin leer' : 'pendientes'}`}>{counts[i.badge]}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="adm-sidebar-foot">
          <div className="adm-user">
            <span className="avatar" aria-hidden="true">{user.nombre.charAt(0).toUpperCase()}</span>
            <div style={{ minWidth: 0 }}>
              <span className="adm-user-name">{user.nombre}</span>
              <span className="adm-user-rol">{user.rolActivo}</span>
            </div>
          </div>
          <div className="adm-side-links">
            <Link to="/" className="adm-side-btn"><Home size={16} aria-hidden="true" /> Ir al sitio</Link>
            <button className="adm-side-btn logout" onClick={() => logout()}><LogOut size={16} aria-hidden="true" /> Cerrar sesión</button>
          </div>
        </div>
      </aside>

      <button type="button" className={`adm-overlay ${open ? 'open' : ''}`} onClick={() => setOpen(false)} aria-label="Cerrar menú" tabIndex={-1} />

      <div className="adm-main">
        <header className="adm-topbar">
          <button className="adm-icon-btn adm-menu-toggle" onClick={() => setOpen(true)} aria-label="Abrir menú" aria-expanded={open}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <h1>{actual.label}</h1>
          <div className="adm-topbar-right">
            <span className="adm-topbar-user">{user.nombre.split(' ')[0]} · {user.rolActivo}</span>
            <Link to="/" className="adm-icon-btn" aria-label="Ir al sitio público"><ExternalLink size={17} /></Link>
          </div>
        </header>
        <main className="adm-content">
          <Outlet context={{ refrescarContadores }} />
        </main>
      </div>
    </div>
  );
}

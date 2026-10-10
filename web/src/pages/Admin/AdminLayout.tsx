import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../stores/auth.store';

const GRUPOS: { label: string; items: { to: string; icon: string; label: string }[] }[] = [
  { label: 'GENERAL', items: [{ to: '', icon: '📊', label: 'Dashboard' }] },
  {
    label: 'NEGOCIO',
    items: [
      { to: 'productos', icon: '🍽️', label: 'Productos' },
      { to: 'pedidos', icon: '🧾', label: 'Pedidos' },
      { to: 'stock', icon: '📦', label: 'Stock' },
      { to: 'menu-dia', icon: '📅', label: 'Menú del Día' },
      { to: 'recetas', icon: '📖', label: 'Recetas' },
    ],
  },
  {
    label: 'PERSONAS',
    items: [
      { to: 'empleados', icon: '👥', label: 'Empleados' },
      { to: 'clientes', icon: '🙋', label: 'Clientes' },
      { to: 'rrhh', icon: '🕐', label: 'Recursos Humanos' },
    ],
  },
  {
    label: 'ANÁLISIS',
    items: [
      { to: 'reportes', icon: '📈', label: 'Reportes' },
      { to: 'gastos', icon: '💸', label: 'Gastos' },
      { to: 'mensajes', icon: '✉️', label: 'Mensajes' },
    ],
  },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [abierto, setAbierto] = useState(false);

  if (!user?.scope.includes('admin:full')) {
    return <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No tienes acceso al panel de administración.</p>;
  }

  return (
    <div style={{ display: 'flex', minHeight: 'calc(100vh - 64px)' }}>
      {abierto && (
        <div onClick={() => setAbierto(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', zIndex: 149, display: 'none' }} className="adm-overlay-mobile" />
      )}

      <aside
        style={{
          width: 230, flexShrink: 0, background: 'var(--brown-dark)', color: 'var(--cream)',
          padding: '1.25rem 0.9rem', position: 'sticky', top: 64, alignSelf: 'flex-start',
          height: 'calc(100vh - 64px)', overflowY: 'auto',
        }}
      >
        {GRUPOS.map((g) => (
          <div key={g.label} style={{ marginBottom: '1.1rem' }}>
            <div style={{ fontSize: '0.68rem', letterSpacing: '0.06em', color: 'rgba(253,246,238,.5)', padding: '0 0.6rem', marginBottom: '0.4rem' }}>{g.label}</div>
            {g.items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.to === ''}
                onClick={() => setAbierto(false)}
                style={({ isActive }) => ({
                  display: 'flex', alignItems: 'center', gap: '0.55rem', padding: '0.55rem 0.6rem', borderRadius: 'var(--radius-sm)',
                  textDecoration: 'none', color: isActive ? '#fff' : 'rgba(253,246,238,.78)',
                  background: isActive ? 'var(--cinnamon)' : 'transparent', fontSize: '0.86rem', fontWeight: isActive ? 700 : 500, marginBottom: '0.15rem',
                })}
              >
                <span>{it.icon}</span> {it.label}
              </NavLink>
            ))}
          </div>
        ))}

        <button
          onClick={() => logout()}
          style={{ marginTop: '1rem', width: '100%', background: 'rgba(255,255,255,.12)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', padding: '0.55rem', fontSize: '0.82rem', fontWeight: 600 }}
        >
          Cerrar sesión
        </button>
      </aside>

      <main style={{ flex: 1, minWidth: 0, background: 'var(--cream)' }}>
        <Outlet />
      </main>
    </div>
  );
}

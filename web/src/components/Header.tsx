import { Link } from 'react-router-dom';
import { useAuth } from '../stores/auth.store';
import { useCart } from '../stores/cart.store';

const AVATAR_ROL: Record<string, string> = {
  mesero: 'mesero', cajero: 'cajero', administrador: 'administrador', cocinero: 'cocinero', usuario: 'usuario',
};

export function Header() {
  const { user, logout } = useAuth();
  const { items, abrir } = useCart();
  const totalItems = items.reduce((s, i) => s + i.cantidad, 0);

  return (
    <header className="site-header">
      <div className="wrap">
        <Link to="/" className="logo" aria-label="Sal y Canela – Inicio">
          <div className="logo-icon" aria-hidden="true">
            <img src="/favicon.svg" alt="" width={36} height={36} style={{ display: 'block' }} />
          </div>
          <div>
            <span className="logo-text">Sal <span>y</span> Canela</span>
            <span className="logo-sub">Restaurante</span>
          </div>
        </Link>

        <div className="header-search-wrap">
          <span className="header-search-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} width={15} height={15}><circle cx={11} cy={11} r={7} /><path d="M21 21l-4.35-4.35" /></svg>
          </span>
          <input type="search" className="menu-search" placeholder="Buscar platillo o bebida…" aria-label="Buscar en el menú" />
        </div>

        <div style={{ marginLeft: user ? 0 : 'auto', display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          {user?.scope.includes('caja:gestionar') && (
            <Link to="/caja" className="caja-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><rect x={2} y={7} width={20} height={14} rx={2} /><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" /></svg>
              Caja
            </Link>
          )}
          {user?.scope.includes('pedidos:gestionar') && (
            <Link to="/cocina" className="caja-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx={12} cy={12} r={10} /><path d="M12 8v4l3 3" /></svg>
              Cocina
            </Link>
          )}
          {user?.scope.includes('admin:full') && (
            <Link to="/admin" className="caja-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx={12} cy={12} r={3} /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>
              Admin
            </Link>
          )}

          <button className="cart-btn" onClick={abrir} aria-label={`Carrito, ${totalItems} ítems`} aria-haspopup="dialog">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
              <line x1={3} y1={6} x2={21} y2={6} />
              <path d="M16 10a4 4 0 01-8 0" />
            </svg>
            <span>Mi Orden</span>
            <span className="cart-count" aria-live="polite">{totalItems}</span>
          </button>

          {user ? (
            <div className="user-chip">
              <span className={`user-chip__avatar ${AVATAR_ROL[user.rolActivo] ?? 'usuario'}`}>{user.nombre.charAt(0).toUpperCase()}</span>
              <div className="user-chip__info">
                <span className="user-chip__name">{user.nombre}</span>
              </div>
              <button onClick={() => logout()} className="btn-logout" title="Salir" aria-label="Salir">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1={21} y1={12} x2={9} y2={12} /></svg>
              </button>
            </div>
          ) : (
            <Link to="/login" className="btn-logout">Iniciar Sesión</Link>
          )}
        </div>
      </div>
    </header>
  );
}

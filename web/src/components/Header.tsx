import { Link } from 'react-router-dom';
import { useAuth } from '../stores/auth.store';
import { useCart } from '../stores/cart.store';

export function Header() {
  const { user, logout } = useAuth();
  const { items, abrir } = useCart();
  const totalItems = items.reduce((s, i) => s + i.cantidad, 0);

  return (
    <header style={{ background: 'var(--brown-dark)', color: 'var(--cream)', position: 'sticky', top: 0, zIndex: 100 }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0.85rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', textDecoration: 'none', color: 'inherit' }}>
          <span style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--cinnamon)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>☕</span>
          <span style={{ fontFamily: "'Dancing Script', cursive", fontSize: '1.35rem' }}>
            Sal <span style={{ color: 'var(--cinnamon-lt)' }}>y</span> Canela
          </span>
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {user?.scope.includes('caja:gestionar') && (
            <Link to="/caja" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', borderRadius: 999, padding: '0.4rem 0.9rem', fontSize: '0.82rem', textDecoration: 'none', fontWeight: 600 }}>
              💼 Caja
            </Link>
          )}
          {user?.scope.includes('pedidos:gestionar') && (
            <Link to="/cocina" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', borderRadius: 999, padding: '0.4rem 0.9rem', fontSize: '0.82rem', textDecoration: 'none', fontWeight: 600 }}>
              🔥 Cocina
            </Link>
          )}
          {user?.scope.includes('admin:full') && (
            <Link to="/admin" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', borderRadius: 999, padding: '0.4rem 0.9rem', fontSize: '0.82rem', textDecoration: 'none', fontWeight: 600 }}>
              ⚙️ Admin
            </Link>
          )}
          <button
            onClick={abrir}
            aria-label={`Carrito, ${totalItems} ítems`}
            style={{ background: 'var(--cinnamon)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.4rem 0.8rem', display: 'flex', gap: '0.4rem', alignItems: 'center', fontWeight: 600, fontSize: '0.85rem' }}
          >
            🛍️ <span style={{ background: '#fff', color: 'var(--cinnamon)', borderRadius: '50%', width: 20, height: 20, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem' }}>{totalItems}</span>
          </button>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--cinnamon-lt)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                {user.nombre.charAt(0).toUpperCase()}
              </span>
              <span style={{ fontSize: '0.82rem' }}>{user.nombre}</span>
              <button onClick={() => logout()} style={{ background: 'rgba(255,255,255,.15)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}>
                Salir
              </button>
            </div>
          ) : (
            <Link to="/login" style={{ background: 'rgba(255,255,255,.15)', color: '#fff', borderRadius: 999, padding: '0.4rem 0.9rem', fontSize: '0.85rem', textDecoration: 'none' }}>
              Iniciar Sesión
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

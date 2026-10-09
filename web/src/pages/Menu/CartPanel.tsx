import { useCart, totalCarrito } from '../../stores/cart.store';
import { api, ApiError } from '../../api/client';
import { useState } from 'react';
import { useAuth } from '../../stores/auth.store';

export function CartPanel() {
  const { items, abierto, cerrar, cambiarCantidad, vaciar } = useCart();
  const { user } = useAuth();
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nombreInvitado, setNombreInvitado] = useState('');
  const total = totalCarrito(items);

  // Invitado sin login: igual puede pedir (§6/§16.3), solo necesita decir su nombre.
  const faltaNombre = !user && !nombreInvitado.trim();

  async function confirmarPedido() {
    if (faltaNombre) { setMensaje('Escribe tu nombre para continuar.'); return; }
    setEnviando(true);
    setMensaje(null);
    try {
      await api.post('/pedidos', {
        items: items.map((i) => ({ plat_id: i.platId, cantidad: i.cantidad, exclusiones: i.exclusiones })),
        ...(user ? {} : { nombreInvitado: nombreInvitado.trim() }),
      });
      vaciar();
      setMensaje('¡Pedido enviado! Te avisaremos cuando esté listo.');
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo enviar el pedido.');
    } finally {
      setEnviando(false);
    }
  }

  if (!abierto) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200 }}>
      <div onClick={cerrar} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.4)' }} />
      <aside style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(420px, 100%)', background: 'var(--cream)', display: 'flex', flexDirection: 'column', boxShadow: '-8px 0 24px rgba(0,0,0,.15)' }}>
        <header style={{ padding: '1.25rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontFamily: "'Dancing Script', cursive", color: 'var(--brown-dark)', fontSize: '1.4rem' }}>Mi Orden</h2>
          <button onClick={cerrar} aria-label="Cerrar carrito" style={{ background: 'none', border: 'none', fontSize: '1.3rem', color: 'var(--text-muted)' }}>✕</button>
        </header>

        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.25rem' }}>
          {items.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '2rem' }}>Tu carrito está vacío.</p>
          ) : (
            items.map((i) => (
              <div key={i.platId + i.exclusiones.join()} style={{ display: 'flex', gap: '0.75rem', padding: '0.75rem 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ flex: 1 }}>
                  <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>{i.nombre}</p>
                  <p style={{ margin: '0.2rem 0 0', color: 'var(--cinnamon)', fontWeight: 700 }}>${(i.precio * i.cantidad).toFixed(2)}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button onClick={() => cambiarCantidad(i.platId, i.exclusiones, i.cantidad - 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--border)', background: '#fff' }}>−</button>
                  <span>{i.cantidad}</span>
                  <button onClick={() => cambiarCantidad(i.platId, i.exclusiones, i.cantidad + 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--border)', background: '#fff' }}>+</button>
                </div>
              </div>
            ))
          )}
          {mensaje && <p role="status" style={{ color: 'var(--cinnamon)', fontWeight: 600, marginTop: '1rem' }}>{mensaje}</p>}
        </div>

        <footer style={{ padding: '1.25rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1.1rem', marginBottom: '0.75rem' }}>
            <span>Total</span>
            <span style={{ color: 'var(--cinnamon)' }}>${total.toFixed(2)}</span>
          </div>

          {!user && (
            <input
              value={nombreInvitado}
              onChange={(e) => setNombreInvitado(e.target.value)}
              placeholder="Tu nombre (para identificar el pedido)"
              aria-label="Tu nombre"
              style={{ width: '100%', marginBottom: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)', fontSize: '0.9rem' }}
            />
          )}

          <button
            disabled={!items.length || enviando || faltaNombre}
            onClick={confirmarPedido}
            style={{ width: '100%', background: 'var(--cinnamon)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.85rem', fontWeight: 700, opacity: !items.length || faltaNombre ? 0.6 : 1 }}
          >
            {enviando ? 'Enviando…' : 'Confirmar pedido'}
          </button>
        </footer>
      </aside>
    </div>
  );
}

import { useState } from 'react';
import { api, ApiError } from '../../api/client';

export function PaymentModal({ pedido, onClose, onCobrado }: { pedido: { ped_id: string; ped_total: string }; onClose: () => void; onCobrado: () => void }) {
  const total = Number(pedido.ped_total);
  const [metodoId, setMetodoId] = useState('met001');
  const [recibido, setRecibido] = useState(total.toFixed(2));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambio = Math.max(0, Number(recibido || 0) - total);

  async function confirmar() {
    setEnviando(true);
    setError(null);
    try {
      await api.post(`/pedidos/${pedido.ped_id}/cobrar`, {
        metodoId,
        monto: metodoId === 'met001' ? Number(recibido || total) : total,
        cambio: metodoId === 'met001' ? cambio : 0,
      });
      onCobrado();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cobrar.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)' }} />
      <div style={{ position: 'relative', background: 'var(--white)', borderRadius: 'var(--radius)', padding: '1.75rem', width: 'min(380px, 92vw)', boxShadow: 'var(--shadow)' }}>
        <h2 style={{ margin: '0 0 1rem', color: 'var(--brown-dark)', fontFamily: "'Dancing Script', cursive", fontSize: '1.4rem' }}>Cobrar pedido</h2>
        <p style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--cinnamon)', margin: '0 0 1.25rem' }}>${total.toFixed(2)}</p>

        <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.75rem' }}>
          Método de pago
          <select value={metodoId} onChange={(e) => setMetodoId(e.target.value)} style={{ width: '100%', marginTop: '0.3rem', padding: '0.6rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)' }}>
            <option value="met001">Efectivo</option>
            <option value="met004">Transferencia</option>
          </select>
        </label>

        {metodoId === 'met001' && (
          <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.75rem' }}>
            Recibido
            <input type="number" step="0.01" value={recibido} onChange={(e) => setRecibido(e.target.value)} style={{ width: '100%', marginTop: '0.3rem', padding: '0.6rem', borderRadius: 'var(--radius-sm)', border: '1.5px solid var(--border)' }} />
            <span style={{ display: 'block', marginTop: '0.4rem', color: 'var(--text-muted)' }}>Cambio: <strong style={{ color: 'var(--brown-dark)' }}>${cambio.toFixed(2)}</strong></span>
          </label>
        )}

        {error && <p role="alert" style={{ color: '#dc2626', fontSize: '0.85rem' }}>{error}</p>}

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
          <button onClick={onClose} style={{ flex: 1, background: 'var(--cream-dk)', border: 'none', borderRadius: 999, padding: '0.7rem', fontWeight: 600 }}>Cancelar</button>
          <button onClick={confirmar} disabled={enviando} style={{ flex: 1, background: 'var(--cinnamon)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.7rem', fontWeight: 700 }}>
            {enviando ? 'Cobrando…' : 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
}

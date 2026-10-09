import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../stores/auth.store';
import { PaymentModal } from './PaymentModal';

interface ItemPedido {
  detped_id: string;
  plat_nombre: string;
  cantidad: number;
  para_llevar: boolean;
}

interface Pedido {
  ped_id: string;
  mes_id: string | null;
  ped_nombre_invitado: string | null;
  ped_estado: string;
  ped_subtotal: string;
  ped_total: string;
  ped_para_llevar: boolean;
  items: ItemPedido[];
}

export function Cashier() {
  const { user } = useAuth();
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [resumen, setResumen] = useState<{ ventas: any; gastos: any } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [paraCobrar, setParaCobrar] = useState<Pedido | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      const [p, r] = await Promise.all([
        api.get<Pedido[]>('/pedidos/activos'),
        api.get<{ ventas: any; gastos: any }>('/cash/summary'),
      ]);
      setPedidos(p);
      setResumen(r);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo cargar la caja.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 15000); // mismo auto-refresh de 15s que el sistema actual
    return () => clearInterval(t);
  }, []);

  async function anular(pedId: string) {
    const motivo = window.prompt('¿Motivo de la anulación? (opcional)') ?? undefined;
    try {
      await api.post(`/pedidos/${pedId}/anular`, { motivo });
      setMensaje('Pedido anulado.');
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo anular.');
    }
  }

  if (!user) {
    return <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Inicia sesión como cajero para ver esta vista.</p>;
  }

  const porCobrar = pedidos.reduce((s, p) => s + Number(p.ped_total), 0);

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '2rem 1.5rem' }}>
      <h1 style={{ fontFamily: "'Dancing Script', cursive", color: 'var(--brown-dark)', fontSize: '1.8rem', margin: '0 0 1.25rem' }}>💼 Pedidos en Caja</h1>

      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '1rem 1.5rem' }}>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--brown-dark)' }}>{pedidos.length}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>PEDIDOS PENDIENTES</div>
        </div>
        <div style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '1rem 1.5rem' }}>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--cinnamon)' }}>${porCobrar.toFixed(2)}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>POR COBRAR</div>
        </div>
        {resumen && (
          <div style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', padding: '1rem 1.5rem' }}>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--brown-mid)' }}>${Number(resumen.ventas.total).toFixed(2)}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>VENDIDO HOY</div>
          </div>
        )}
        <button onClick={cargar} style={{ background: 'var(--cream-dk)', border: '1.5px solid var(--border)', borderRadius: 999, padding: '0.5rem 1.1rem', alignSelf: 'center', fontWeight: 600, color: 'var(--brown-dark)' }}>
          ↻ Actualizar
        </button>
      </div>

      {mensaje && <p role="status" style={{ color: 'var(--cinnamon)', fontWeight: 600 }}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : pedidos.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '3rem' }}>No hay pedidos pendientes.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.25rem' }}>
          {pedidos.map((p) => (
            <div key={p.ped_id} style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
              <div style={{ padding: '0.9rem 1.1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: 'var(--brown-dark)' }}>{p.ped_para_llevar ? '🥡 Para llevar' : `🪑 Mesa ${p.mes_id ?? '—'}`}</strong>
              </div>
              <div style={{ padding: '0.5rem 1.1rem' }}>
                {p.ped_nombre_invitado && <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.3rem 0' }}>Pedido de: {p.ped_nombre_invitado.replace(/^PL:/, '')}</p>}
                {p.items.map((it) => (
                  <div key={it.detped_id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', fontSize: '0.88rem' }}>
                    <span>{it.cantidad}× {it.plat_nombre}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid var(--border)', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
                  <span>Total</span>
                  <span style={{ color: 'var(--cinnamon)' }}>${Number(p.ped_total).toFixed(2)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', padding: '0.9rem 1.1rem' }}>
                <button onClick={() => setParaCobrar(p)} style={{ flex: 1, background: 'var(--brown-dark)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.6rem', fontWeight: 700 }}>Cobrado ✓</button>
                <button onClick={() => anular(p.ped_id)} style={{ background: 'none', border: '1.5px solid #dc2626', color: '#dc2626', borderRadius: 999, padding: '0.6rem 1rem', fontWeight: 600 }}>Anular</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {paraCobrar && (
        <PaymentModal
          pedido={paraCobrar}
          onClose={() => setParaCobrar(null)}
          onCobrado={() => { setParaCobrar(null); setMensaje('Pedido cobrado ✓'); cargar(); }}
        />
      )}
    </div>
  );
}

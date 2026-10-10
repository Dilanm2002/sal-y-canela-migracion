import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useAuth } from '../../stores/auth.store';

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
  ped_hora: string;
  ped_para_llevar: boolean;
  ped_prioridad: boolean;
  ped_creado_rol: string | null;
  items: ItemPedido[];
}

const ROL_LABEL: Record<string, string> = { cajero: 'Caja', mesero: 'Mesero', usuario: 'Cliente' };

/** Cocina — solo lectura, sin acciones (igual que vista-cocina.js del sistema actual):
 * el cocinero solo necesita ver qué preparar, no puede tocar nada desde acá. */
export function Kitchen() {
  const { user } = useAuth();
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    try {
      const p = await api.get<Pedido[]>('/pedidos/activos');
      setPedidos(p);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la cocina.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 10000);
    return () => clearInterval(t);
  }, []);

  if (!user) {
    return <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Inicia sesión para ver esta vista.</p>;
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '2rem 1.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <h1 style={{ fontFamily: "'Dancing Script', cursive", color: 'var(--brown-dark)', fontSize: '1.8rem', margin: 0 }}>🔥 Cocina</h1>
        <div style={{ background: 'var(--white)', borderRadius: 999, boxShadow: 'var(--shadow)', padding: '0.5rem 1.1rem', fontWeight: 700, color: 'var(--brown-dark)' }}>
          {pedidos.length} pendiente{pedidos.length === 1 ? '' : 's'}
        </div>
      </div>

      {error && <p role="alert" style={{ color: '#dc2626', fontWeight: 600 }}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : pedidos.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '3rem' }}>No hay pedidos pendientes.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.25rem' }}>
          {pedidos.map((p) => (
            <div
              key={p.ped_id}
              style={{
                background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden',
                border: p.ped_prioridad ? '2px solid var(--cinnamon)' : 'none',
              }}
            >
              {p.ped_prioridad && (
                <div style={{ background: 'var(--cinnamon)', color: '#fff', textAlign: 'center', fontWeight: 700, fontSize: '0.78rem', padding: '0.3rem' }}>
                  🔥 PRIORIDAD
                </div>
              )}
              <div style={{ padding: '0.9rem 1.1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: 'var(--brown-dark)' }}>{p.ped_para_llevar ? '🥡 Para llevar' : `🪑 Mesa ${p.mes_id ?? '—'}`}</strong>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>🕐 {(p.ped_hora ?? '').slice(0, 5)}</span>
              </div>
              <div style={{ padding: '0.6rem 1.1rem' }}>
                {p.ped_creado_rol && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0.2rem 0 0.5rem' }}>
                    Tomado por: {ROL_LABEL[p.ped_creado_rol] ?? p.ped_creado_rol}
                  </p>
                )}
                {p.ped_nombre_invitado && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.2rem 0 0.5rem' }}>
                    👤 {p.ped_nombre_invitado.replace(/^PL:/, '')}
                  </p>
                )}
                {p.items.map((it) => (
                  <div key={it.detped_id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.35rem 0', fontSize: '0.92rem', borderBottom: '1px dashed var(--border)' }}>
                    <span>{it.cantidad}× {it.plat_nombre}</span>
                    {it.para_llevar && !p.ped_para_llevar && <span style={{ fontSize: '0.72rem', color: 'var(--cinnamon)' }}>🥡</span>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

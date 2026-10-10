import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, money } from './ui';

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
  ped_fecha: string;
  ped_hora: string;
  ped_subtotal: string;
  ped_total: string;
  ped_para_llevar: boolean;
  ped_prioridad: boolean;
  ped_creado_rol: string | null;
  items: ItemPedido[];
}

export function Pedidos() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      const data = await api.get<Pedido[]>('/pedidos/activos');
      setPedidos(data);
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudieron cargar los pedidos.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 15000);
    return () => clearInterval(t);
  }, []);

  async function cobrar(pedId: string) {
    try {
      await api.post(`/pedidos/${pedId}/cobrar`, { metodoId: 'met001' });
      setMensaje('Pedido cobrado ✓');
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo cobrar el pedido.');
    }
  }

  async function anular(pedId: string) {
    const motivo = window.prompt('¿Motivo de la anulación? (opcional)') ?? undefined;
    try {
      await api.post(`/pedidos/${pedId}/anular`, { motivo });
      setMensaje('Pedido anulado.');
      cargar();
    } catch (e) {
      setMensaje(e instanceof ApiError ? e.message : 'No se pudo anular el pedido.');
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Pedidos activos</h1>

      <div style={ui.toolbar}>
        <div style={ui.kpi}>
          <div style={ui.kpiVal}>{pedidos.length}</div>
          <div style={ui.kpiLabel}>PEDIDOS ACTIVOS</div>
        </div>
        <button onClick={cargar} style={ui.btnGhost}>↻ Actualizar</button>
      </div>

      {mensaje && <p role="status" style={ui.success}>{mensaje}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : pedidos.length === 0 ? (
        <p style={ui.empty}>No hay pedidos activos.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.25rem' }}>
          {pedidos.map((p) => (
            <div
              key={p.ped_id}
              style={{
                ...ui.card,
                padding: 0,
                overflow: 'hidden',
                border: p.ped_prioridad ? '2px solid var(--cinnamon)' : undefined,
              }}
            >
              <div style={{ padding: '0.9rem 1.1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: 'var(--brown-dark)' }}>{p.ped_para_llevar ? '🥡 Para llevar' : `🪑 Mesa ${p.mes_id ?? '—'}`}</strong>
                {p.ped_prioridad && <span style={{ ...ui.badge, background: 'var(--cinnamon)', color: '#fff' }}>Prioridad</span>}
              </div>
              <div style={{ padding: '0.5rem 1.1rem' }}>
                {p.ped_nombre_invitado && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.3rem 0' }}>
                    Pedido de: {p.ped_nombre_invitado.replace(/^PL:/, '')}
                  </p>
                )}
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0.2rem 0' }}>
                  {p.ped_fecha} — {p.ped_hora}
                </p>
                {p.items.map((it) => (
                  <div key={it.detped_id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', fontSize: '0.88rem' }}>
                    <span>{it.cantidad}× {it.plat_nombre}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid var(--border)', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
                  <span>Total</span>
                  <span style={{ color: 'var(--cinnamon)' }}>{money(p.ped_total)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', padding: '0.9rem 1.1rem' }}>
                <button onClick={() => cobrar(p.ped_id)} style={{ ...ui.btn, flex: 1 }}>Cobrar ✓</button>
                <button onClick={() => anular(p.ped_id)} style={ui.btnDanger}>Anular</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

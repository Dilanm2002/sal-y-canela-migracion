import { useEffect, useMemo, useRef, useState } from 'react';
import { ChefHat, Clock, Flame, RefreshCw, ShoppingBag, User, UtensilsCrossed } from 'lucide-react';
import { Pedidos } from '../api/client';
import { ROL_LABEL } from '../context/AuthContext';
import { useCanal, usePollingRespaldo, useRealtime } from '../context/RealtimeContext';
import { EmptyState, ErrorState, StatusBadge, useAsync, usePageTitle } from '../components/ui';
import LineasPedido from '../components/staff/LineasPedido';
import LlamarMesero from '../components/staff/LlamarMesero';
import { esActivo, minutosDesde, porLlegada, prioridadPrimero } from '../components/staff/pedidoUtils';
import { fmtHora, nombrePedido, textoMesa } from '../utils/format';
import { beep } from '../utils/push';
import '../components/staff/staff.css';

/**
 * Cocina (05 §6, 04 §6.6): comandas pendientes de hoy, SOLO LECTURA.
 * Orden de llegada y luego prioritarios primero (sort estable). En vivo por WebSocket
 * (`orders:changed`) con polling de respaldo cada 10 s. Botón «Llamar mesero».
 */
export default function Cocina() {
  usePageTitle('Cocina');
  const { conectado } = useRealtime();
  const { data, loading, error, reload } = useAsync(() => Pedidos.activos(), []);
  const [ahora, setAhora] = useState(() => Date.now());
  const vistos = useRef(null);

  useCanal('orders:changed', reload);
  usePollingRespaldo(reload, 10000);

  // Reloj para «hace N min»
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const comandas = useMemo(() => prioridadPrimero(porLlegada((data ?? []).filter(esActivo))), [data]);

  // Aviso sonoro cuando entra una comanda nueva (no en la primera carga)
  useEffect(() => {
    if (!data) return;
    const ids = new Set(comandas.map((p) => p.ped_id));
    if (vistos.current && [...ids].some((id) => !vistos.current.has(id))) beep({ ms: 250, freq: 990 });
    vistos.current = ids;
  }, [data, comandas]);

  const n = comandas.length;
  return (
    <div className="container staff-page cocina">
      <div className="staff-head">
        <div>
          <h1>Cocina</h1>
          <p>
            <span className="badge badge-primary" aria-live="polite">{n} {n === 1 ? 'pendiente' : 'pendientes'}</span>{' '}
            Comandas de hoy, las prioritarias primero.
          </p>
        </div>
        <div className="staff-head-actions">
          <span className={`live-dot ${conectado ? 'on' : ''}`}>{conectado ? 'En vivo' : 'Actualizando cada 10 s'}</span>
          <button type="button" className="icon-btn" onClick={reload} aria-label="Actualizar comandas" data-tip="Actualizar">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          <LlamarMesero />
        </div>
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="staff-grid" aria-busy="true">
          {[0, 1, 2].map((k) => <div key={k} className="card skeleton" style={{ height: 220 }} />)}
        </div>
      ) : !n ? (
        <EmptyState icon={ChefHat} title="No hay comandas pendientes">Cuando llegue un pedido aparecerá aquí al instante.</EmptyState>
      ) : (
        <div className="staff-grid">
          {comandas.map((p) => {
            const min = minutosDesde(p.ped_created_at, ahora);
            const cliente = nombrePedido(p);
            return (
              <article
                key={p.ped_id}
                className={`card staff-pedido ${p.ped_prioridad ? 'prioridad' : ''} ${p.ped_despachado ? 'staff-despachado' : ''}`}
                aria-label={`${p.ped_prioridad ? 'Prioritario, ' : ''}${textoMesa(p)}${p.ped_despachado ? ', despachado' : ''}`}
              >
                {p.ped_prioridad && (
                  <div className="staff-banner-prioridad"><Flame size={16} aria-hidden="true" /> PRIORIDAD</div>
                )}
                <div className="staff-pedido-head">
                  <h2 className="staff-pedido-mesa">
                    {p.es_para_llevar ? <ShoppingBag size={18} aria-hidden="true" /> : <UtensilsCrossed size={18} aria-hidden="true" />}
                    {textoMesa(p)}
                  </h2>
                  <div style={{ textAlign: 'right' }}>
                    <span className="staff-hora"><Clock size={14} aria-hidden="true" /> {fmtHora(p.ped_hora ?? p.ped_created_at)}</span>
                    {min != null && <div className={`tiny ${min >= 20 ? 'dif-mal' : 'muted'}`}>hace {min} min</div>}
                  </div>
                </div>
                <div className="staff-pedido-meta">
                  <span className="row" style={{ gap: 6 }}>
                    Tomado por <span className={`rol-pill rol-${p.rol}`}>{ROL_LABEL[p.rol] ?? p.rol}</span>
                    {p.nombre_usuario && <strong>{p.nombre_usuario}</strong>}
                  </span>
                  {cliente && cliente !== p.nombre_usuario && (
                    <span><User size={13} aria-hidden="true" /> Pedido de: <strong>{cliente}</strong></span>
                  )}
                  {p.ped_estado !== 'pendiente' && <span><StatusBadge status={p.ped_estado} /></span>}
                </div>
                <div className="staff-pedido-body">
                  <LineasPedido pedido={p} conPrecio={false} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Admin › Pedidos (05 §10 + 04 §7.5, plantilla 02 §8.2).
 * Pestañas Activos | Historial. Activos se refresca por WebSocket (orders:changed) con polling
 * de respaldo de 15 s; Historial muestra cobrados y anulados de un día con flechas ‹ ›.
 */
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, DollarSign, Flame, History, RefreshCw, Search } from 'lucide-react';
import { Pedidos, descartarClaveIdem, newIdempotencyKey } from '../api/client';
import { EmptyState, ErrorState, Segmented, useAsync, useConfirm } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCanal, usePollingRespaldo, useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { addDays, dinero, fmtDateLong, fmtMoney, nombrePedido, num, textoMesa, todayEc } from '../utils/format';
import { SCOPES } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import { useAdmin } from './AdminLayout';
import { Kpi, SkeletonBloque, normalizar } from './personas/comunes';
import PedidoCard from './personas/PedidoCard';
import { ModalAnular, ModalCorreo } from './personas/PedidosModales';
import { imprimirNotaVenta } from '../utils/notaVenta';

const VISTAS = [
  { value: 'activos', label: 'Activos' },
  { value: 'historial', label: 'Historial' },
];

const coincide = (p, q) =>
  !q || normalizar(`${textoMesa(p)} ${nombrePedido(p)} ${(p.items ?? []).map((i) => i.plat_nombre).join(' ')}`).includes(q);

export default function PedidosAdmin() {
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') === 'historial' ? 'historial' : 'activos';
  const [q, setQ] = useState('');
  const cambiarVista = (v) => setParams(v === 'activos' ? {} : { vista: v }, { replace: true });

  return (
    <>
      <div className="adm-module-head">
        <div>
          <h2>Pedidos</h2>
          <p>Pedidos del día en curso y el historial de cobrados y anulados.</p>
        </div>
        <Segmented options={VISTAS} value={vista} onChange={cambiarVista} label="Vista de pedidos" />
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            data-shortcut-search
            aria-label="Buscar por mesa, cliente o plato"
            placeholder="Buscar por mesa, cliente o plato…"
            maxLength={LIMITES.busqueda}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      {vista === 'activos' ? <Activos q={normalizar(q.trim())} /> : <Historial q={normalizar(q.trim())} />}
    </>
  );
}

function Activos({ q }) {
  const { hasScope } = useAuth();
  const { refreshCounts } = useAdmin();
  const { conectado } = useRealtime();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useAsync(() => Pedidos.activos(), []);
  const [anular, setAnular] = useState(null);
  const [ocupado, setOcupado] = useState(null);
  const idems = useRef(new Map());

  useCanal('orders:changed', reload);
  usePollingRespaldo(reload, 15000);

  const pedidos = useMemo(() => (data ?? []).filter((p) => coincide(p, q)), [data, q]);
  const todos = data ?? [];
  const porCobrar = todos.reduce((s, p) => s + num(p.ped_total), 0);
  const prioritarios = todos.filter((p) => p.ped_prioridad).length;

  const cobrar = async (p) => {
    const ok = await confirm({
      title: 'Cobrar en efectivo',
      message: <>Se registrará el cobro de <strong>{textoMesa(p)}</strong> ({nombrePedido(p)}) por <strong>{dinero(p.ped_total)}</strong> en efectivo. Para pagos con transferencia, mixtos o con cambio usa la pantalla de Caja.</>,
      confirmText: 'Cobrar',
    });
    if (!ok) return;
    setOcupado(p.ped_id);
    if (!idems.current.has(p.ped_id)) idems.current.set(p.ped_id, newIdempotencyKey());
    try {
      const r = await Pedidos.cobrar(p.ped_id, { metodoId: 'met001' }, idems.current.get(p.ped_id));
      idems.current.delete(p.ped_id);
      toast(`Pedido cobrado${r?.factNumero ? ` · ${r.factNumero}` : ''}`, 'success');
      reload();
      refreshCounts();
    } catch (e) {
      if (descartarClaveIdem(e)) idems.current.delete(p.ped_id);
      toast(e.message, 'error');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <div className="pa-kpis">
        <Kpi icon={ClipboardList} tone="brand" value={todos.length} label="Pedidos activos" />
        <Kpi icon={DollarSign} tone="ok" value={fmtMoney(porCobrar)} label="Por cobrar" />
        <Kpi icon={Flame} tone="warn" value={prioritarios} label="Con prioridad" />
      </div>

      <div className="row-between" style={{ marginBottom: 14 }}>
        <span className={`live-dot${conectado ? ' on' : ''}`}>{conectado ? 'En vivo' : 'Actualizando cada 15 s'}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { reload(); refreshCounts(); }}>
          <RefreshCw size={16} aria-hidden="true" /> Actualizar
        </button>
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="staff-grid">{[0, 1, 2].map((i) => <SkeletonBloque key={i} alto={280} />)}</div>
      ) : !todos.length ? (
        <EmptyState icon={ClipboardList} title="No hay pedidos activos">Los pedidos nuevos aparecerán aquí al instante.</EmptyState>
      ) : !pedidos.length ? (
        <EmptyState icon={Search} title="Sin resultados">Ningún pedido activo coincide con la búsqueda.</EmptyState>
      ) : (
        <div className="staff-grid" aria-live="polite">
          {pedidos.map((p) => (
            <PedidoCard
              key={p.ped_id}
              p={p}
              modo="activo"
              puedeCobrar={hasScope(SCOPES.PEDIDOS_COBRAR) && p.ped_estado === 'pendiente'}
              puedeAnular={hasScope(SCOPES.PEDIDOS_ANULAR)}
              ocupado={ocupado === p.ped_id}
              onCobrar={cobrar}
              onAnular={setAnular}
            />
          ))}
        </div>
      )}

      {anular && (
        <ModalAnular
          pedido={anular}
          onClose={() => setAnular(null)}
          onDone={() => { setAnular(null); reload(); refreshCounts(); }}
        />
      )}
    </>
  );
}

const etiquetaDia = (fecha, hoy) => {
  if (fecha === hoy) return 'de hoy';
  if (fecha === addDays(hoy, -1)) return 'de ayer';
  return `del ${fmtDateLong(fecha).toLowerCase()}`;
};

function Historial({ q }) {
  const toast = useToast();
  const hoy = todayEc();
  const [fecha, setFecha] = useState(hoy);
  const [correo, setCorreo] = useState(null);
  // La respuesta lleva su fecha: así una recarga en vivo no parpadea y un cambio de día sí muestra el esqueleto
  const { data, loading, error, reload } = useAsync(() => Pedidos.historial(fecha).then((rows) => ({ fecha, rows: rows ?? [] })), [fecha]);
  const filas = data?.fecha === fecha ? data.rows : null;

  useCanal('orders:changed', () => { if (fecha === todayEc()) reload(); });

  const todos = useMemo(
    () =>
      [...(filas ?? [])].sort((a, b) =>
        String(b.ped_cobrado_en ?? b.ped_anulado_en ?? '').localeCompare(String(a.ped_cobrado_en ?? a.ped_anulado_en ?? '')),
      ),
    [filas],
  );
  const pedidos = todos.filter((p) => coincide(p, q));
  const cobrados = todos.filter((p) => p.ped_estado === 'cobrado');
  const anulados = todos.filter((p) => p.ped_estado === 'anulado');
  const vendido = cobrados.reduce((s, p) => s + num(p.ped_total), 0);
  const label = etiquetaDia(fecha, hoy);

  const nota = (p) => {
    if (!imprimirNotaVenta(p)) toast('El navegador bloqueó la ventana emergente: autorízala para imprimir.', 'error');
  };

  return (
    <>
      <div className="adm-toolbar">
        <div className="date-nav" role="group" aria-label="Día del historial">
          <button type="button" className="icon-btn sm" onClick={() => setFecha(addDays(fecha, -1))} aria-label="Día anterior" data-tip="Día anterior">
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span aria-live="polite">{fecha === hoy ? 'Hoy' : fmtDateLong(fecha)}</span>
          <button type="button" className="icon-btn sm" onClick={() => setFecha(addDays(fecha, 1))} disabled={fecha >= hoy} aria-label="Día siguiente" data-tip="Día siguiente">
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <label className="sr-only" htmlFor="ped-hist-fecha">Ir a una fecha</label>
        <input id="ped-hist-fecha" type="date" className="input" value={fecha} max={hoy} onChange={(e) => e.target.value && setFecha(e.target.value)} style={{ maxWidth: 180 }} />
        {fecha !== hoy && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFecha(hoy)}>
            <CalendarDays size={16} aria-hidden="true" /> Volver a hoy
          </button>
        )}
      </div>

      <div className="pa-kpis">
        <Kpi icon={History} tone="ok" value={cobrados.length} label={`Cobrados ${label}`} />
        <Kpi icon={DollarSign} tone="brand" value={fmtMoney(vendido)} label="Total cobrado" />
        <Kpi icon={Ban} tone="warn" value={anulados.length} label="Anulados" />
      </div>

      {error && !filas ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !filas ? (
        <div className="staff-grid">{[0, 1, 2].map((i) => <SkeletonBloque key={i} alto={280} />)}</div>
      ) : !todos.length ? (
        <EmptyState icon={History} title={`No hay pedidos cobrados ni anulados ${label}`}>Usa las flechas para ver otros días.</EmptyState>
      ) : !pedidos.length ? (
        <EmptyState icon={Search} title="Sin resultados">Ningún pedido de este día coincide con la búsqueda.</EmptyState>
      ) : (
        <div className="staff-grid">
          {pedidos.map((p) => (
            <PedidoCard key={p.ped_id} p={p} modo="historial" onNota={nota} onCorreo={setCorreo} />
          ))}
        </div>
      )}

      {correo && <ModalCorreo pedido={correo} onClose={() => setCorreo(null)} />}
    </>
  );
}

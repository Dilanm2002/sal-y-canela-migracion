/**
 * Admin › Pedidos (05 §10 + 04 §7.5, plantilla 02 §8.2).
 * Pestañas Activos | Historial y «Refrescar», como el panel estático. Activos se refresca por WebSocket
 * (orders:changed) con polling de respaldo de 15 s; Historial muestra cobrados y anulados de un día con flechas ‹ ›.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ClipboardList, History, RefreshCw } from 'lucide-react';
import { Pedidos } from '../api/client';
import { EmptyState, ErrorState, Segmented, useAsync } from '../components/ui';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { addDays, fmtDateLong, todayEc } from '../utils/format';
import { useAdmin } from './AdminLayout';
import { SkeletonBloque } from './personas/comunes';
import PedidoCard from './personas/PedidoCard';
import { ModalCorreo } from './personas/PedidosModales';
import { imprimirNotaVenta } from '../utils/notaVenta';
import { useHoy } from '../utils/useHoy';

const VISTAS = [
  { value: 'activos', label: 'Activos' },
  { value: 'historial', label: 'Historial' },
];

/**
 * Como la sección Pedidos del panel estático: pestañas «Activos / Historial» y «Refrescar»; las
 * tarjetas son de consulta (el cobro y la anulación se hacen en Caja).
 */
export default function PedidosAdmin() {
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') === 'historial' ? 'historial' : 'activos';
  const [tick, setTick] = useState(0); // «Refrescar» → vuelve a pedir la pestaña visible
  const hoy = useHoy((nuevo) => setFecha(nuevo));
  const [fecha, setFecha] = useState(hoy); // día del historial
  const { refreshCounts } = useAdmin();
  const cambiarVista = (v) => setParams(v === 'activos' ? {} : { vista: v }, { replace: true });

  return (
    <>
      <div className="ped-toolbar">
        <Segmented options={VISTAS} value={vista} onChange={cambiarVista} label="Vista de pedidos" className="ped-tabs" />
        {vista === 'historial' && (
          <div className="ped-dia" role="group" aria-label="Día del historial">
            <button type="button" onClick={() => setFecha(addDays(fecha, -1))} aria-label="Día anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
            <span aria-live="polite">{etiquetaCorta(fecha, hoy)}</span>
            <button type="button" onClick={() => setFecha(addDays(fecha, 1))} disabled={fecha >= hoy} aria-label="Día siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        )}
        <button type="button" className="ped-refrescar" onClick={() => { setTick((t) => t + 1); refreshCounts(); }}>
          <RefreshCw size={17} aria-hidden="true" /> Refrescar
        </button>
      </div>

      {vista === 'activos' ? <Activos tick={tick} /> : <Historial tick={tick} fecha={fecha} />}
    </>
  );
}

/** Recarga cuando se pulsa «Refrescar» (sin recargar al montar: useAsync ya trae los datos). */
function useRefrescar(tick, reload) {
  const atendido = useRef(tick);
  useEffect(() => {
    if (tick === atendido.current) return;
    atendido.current = tick;
    reload();
  }, [tick, reload]);
}

function Activos({ tick }) {
  const { data, loading, error, reload } = useAsync(() => Pedidos.activos(), [], { clave: 'pedidos:activos' });
  useCanal('orders:changed', reload);
  usePollingRespaldo(reload, 15000);
  useRefrescar(tick, reload);
  const pedidos = data ?? [];

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <div className="ped-grid">{[0, 1, 2].map((i) => <SkeletonBloque key={i} alto={280} />)}</div>;
  if (!pedidos.length) {
    return <EmptyState icon={ClipboardList} title="No hay pedidos activos">Los pedidos de meseros y clientes aparecerán aquí.</EmptyState>;
  }
  return (
    <>
      {/* Título de sección (oculto a la vista): las tarjetas usan h3 y no deben saltar desde el h1 */}
      <h2 className="sr-only">Pedidos en curso</h2>
      <div className="ped-grid" aria-live="polite">
        {pedidos.map((p) => <PedidoCard key={p.ped_id} p={p} modo="activo" />)}
      </div>
    </>
  );
}

/** «Hoy», «Ayer» o «13/10» para el selector de día. */
const etiquetaCorta = (fecha, hoy) => {
  if (fecha === hoy) return 'Hoy';
  if (fecha === addDays(hoy, -1)) return 'Ayer';
  const [, m, d] = fecha.split('-');
  return `${d}/${m}`;
};

const etiquetaDia = (fecha, hoy) => {
  if (fecha === hoy) return 'de hoy';
  if (fecha === addDays(hoy, -1)) return 'de ayer';
  return `del ${fmtDateLong(fecha).toLowerCase()}`;
};

function Historial({ tick, fecha }) {
  const toast = useToast();
  const hoy = todayEc();
  const [correo, setCorreo] = useState(null);
  // La respuesta lleva su fecha: así una recarga en vivo no parpadea y un cambio de día sí muestra el esqueleto
  const { data, loading, error, reload } = useAsync(() => Pedidos.historial(fecha).then((rows) => ({ fecha, rows: rows ?? [] })), [fecha]);
  const filas = data?.fecha === fecha ? data.rows : null;

  useCanal('orders:changed', () => { if (fecha === todayEc()) reload(); });
  useRefrescar(tick, reload);

  const todos = useMemo(
    () =>
      [...(filas ?? [])].sort((a, b) =>
        String(b.ped_cobrado_en ?? b.ped_anulado_en ?? '').localeCompare(String(a.ped_cobrado_en ?? a.ped_anulado_en ?? '')),
      ),
    [filas],
  );
  const label = etiquetaDia(fecha, hoy);

  const nota = (p) => {
    if (!imprimirNotaVenta(p)) toast('El navegador bloqueó la ventana emergente: autorízala para imprimir.', 'error');
  };

  return (
    <>
      {error && !filas ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !filas ? (
        <div className="ped-grid">{[0, 1, 2].map((i) => <SkeletonBloque key={i} alto={280} />)}</div>
      ) : !todos.length ? (
        <EmptyState icon={History} title={`No hay pedidos cobrados ni anulados ${label}`}>Usa las flechas para ver otros días.</EmptyState>
      ) : (
        <div className="ped-grid">
          <h2 className="sr-only">Pedidos cobrados y anulados</h2>
          {todos.map((p) => (
            <PedidoCard key={p.ped_id} p={p} modo="historial" onNota={nota} onCorreo={setCorreo} />
          ))}
        </div>
      )}

      {correo && <ModalCorreo pedido={correo} onClose={() => setCorreo(null)} />}
    </>
  );
}

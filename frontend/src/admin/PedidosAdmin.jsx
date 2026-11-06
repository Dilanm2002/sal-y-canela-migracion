/**
 * Admin › Pedidos (05 §10 + 04 §7.5, plantilla 02 §8.2).
 * Pestañas Activos | Historial y «Refrescar», como el panel estático. Activos se refresca por WebSocket
 * (orders:changed) con polling de respaldo de 15 s; Historial muestra cobrados y anulados de un día con flechas ‹ ›.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownWideNarrow, Banknote, Coins, ChevronLeft, ChevronRight, ClipboardList, Clock, History, Landmark, RefreshCw, Search, Shuffle, X, XCircle } from 'lucide-react';
import { Pedidos } from '../api/client';
import { EmptyState, ErrorState, Segmented, useAsync } from '../components/ui';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { addDays, dinero, fmtDateLong, num, textoMesa, todayEc } from '../utils/format';
import { minutosDesde } from '../components/staff/pedidoUtils';
import { useAdmin } from './AdminLayout';
import { SkeletonBloque } from './personas/comunes';
import PedidoCard, { tipoMetodo } from './personas/PedidoCard';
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

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Coincide con la búsqueda: mesa, cliente, quién lo tomó o un plato (sin tildes ni mayúsculas). */
const coincide = (p, q) => {
  if (!q) return true;
  const texto = [textoMesa(p), p.cliente_nombre, p.nombre_usuario, p.ped_nombre_invitado, ...(p.items ?? []).map((i) => i.plat_nombre)].join(' ');
  return sinTildes(texto).includes(q);
};

/** Buscador de la lista (mesa, cliente, mesero o plato). */
function Buscar({ valor, onChange }) {
  return (
    <div className="ped-buscar" role="search">
      <Search size={18} aria-hidden="true" />
      <input
        type="text"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onChange('')}
        placeholder="Buscar mesa, cliente, mesero o plato"
        aria-label="Buscar pedido por mesa, cliente, mesero o plato"
        maxLength={80}
        autoComplete="off"
      />
      {valor && (
        <button type="button" className="ped-buscar__borrar" onClick={() => onChange('')} aria-label="Borrar búsqueda">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Hora actual cada 30 s, para el «hace N min» de los pedidos activos. */
function useAhora(ms = 30_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return ahora;
}

function Activos({ tick }) {
  const { data, loading, error, reload } = useAsync(() => Pedidos.activos(), [], { clave: 'pedidos:activos' });
  useCanal('orders:changed', reload);
  usePollingRespaldo(reload, 15000);
  useRefrescar(tick, reload);
  const ahora = useAhora();
  const [buscar, setBuscar] = useState('');
  const q = sinTildes(buscar.trim());
  // Prioridad primero; luego el que más espera
  const lista = useMemo(
    () => (data ?? [])
      .filter((p) => coincide(p, q))
      .sort((a, b) => Number(b.ped_prioridad) - Number(a.ped_prioridad) || String(a.ped_created_at).localeCompare(String(b.ped_created_at))),
    [data, q],
  );

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <div className="ped-grid">{[0, 1, 2].map((i) => <SkeletonBloque key={i} alto={280} />)}</div>;
  const pedidos = data ?? [];
  if (!pedidos.length) {
    return <EmptyState icon={ClipboardList} title="No hay pedidos activos">Los pedidos de meseros y clientes aparecerán aquí al instante.</EmptyState>;
  }
  const porCobrar = pedidos.reduce((t, p) => t + num(p.ped_total), 0);
  const masAntiguo = Math.max(...pedidos.map((p) => minutosDesde(p.ped_created_at, ahora) ?? 0));
  return (
    <>
      <div className="ped-resumen" role="group" aria-label="Resumen de pedidos activos">
        <div className="ped-resumen__dato"><strong><ClipboardList size={18} aria-hidden="true" /> {pedidos.length}</strong><span>{pedidos.length === 1 ? 'pedido por cobrar' : 'pedidos por cobrar'}</span></div>
        <div className="ped-resumen__dato ped-resumen__dato--dinero"><strong><Coins size={18} aria-hidden="true" /> {dinero(porCobrar)}</strong><span>total por cobrar</span></div>
        <div className={`ped-resumen__dato ${masAntiguo >= 30 ? 'ped-resumen__dato--alerta' : 'ped-resumen__dato--espera'}`}>
          <strong><Clock size={18} aria-hidden="true" /> {masAntiguo} min</strong><span>espera el más antiguo</span>
        </div>
      </div>
      <div className="ped-filtros">
        <p className="ped-filtros__info" aria-live="polite">
          {q
            ? <>{lista.length === 1 ? 'Coincide' : 'Coinciden'} {lista.length} de {pedidos.length} {pedidos.length === 1 ? 'pedido' : 'pedidos'}</>
            : <><ArrowDownWideNarrow size={16} aria-hidden="true" /> Primero la prioridad y los que más esperan</>}
        </p>
        <Buscar valor={buscar} onChange={setBuscar} />
      </div>
      {/* Título de sección (oculto a la vista): las tarjetas usan h3 y no deben saltar desde el h1 */}
      <h2 className="sr-only">Pedidos en curso</h2>
      {lista.length ? (
        <div className="ped-grid" aria-live="polite">
          {lista.map((p) => <PedidoCard key={p.ped_id} p={p} modo="activo" ahora={ahora} />)}
        </div>
      ) : (
        <EmptyState icon={Search} title="Ningún pedido coincide">Prueba con otra mesa, cliente o plato.</EmptyState>
      )}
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
  const [filtro, setFiltro] = useState('todos');
  const [buscar, setBuscar] = useState('');
  const q = sinTildes(buscar.trim());

  // Resumen del día: lo cobrado (sin anulados) y cuánto entró por cada método (un pago mixto aporta a cada uno)
  const resumen = useMemo(() => {
    const r = { cobrados: 0, total: 0, efectivo: 0, transferencia: 0, anulados: 0, por: { efectivo: 0, transferencia: 0, tarjeta: 0, mixto: 0 } };
    for (const p of todos) {
      if (p.ped_estado === 'anulado') { r.anulados += 1; continue; }
      r.cobrados += 1;
      r.total += num(p.ped_total);
      const m = tipoMetodo(p.pagos);
      if (m) r.por[m] += 1;
      for (const pg of p.pagos ?? []) {
        const neto = num(pg.pago_monto) - num(pg.pago_cambio);
        if (pg.metodo_id === 'met001') r.efectivo += neto;
        else if (pg.metodo_id === 'met004') r.transferencia += neto;
      }
    }
    return r;
  }, [todos]);

  const filtros = [
    { id: 'todos', label: 'Todos', n: todos.length },
    { id: 'efectivo', label: 'Efectivo', n: resumen.por.efectivo, Icono: Banknote },
    { id: 'transferencia', label: 'Transferencia', n: resumen.por.transferencia, Icono: Landmark },
    { id: 'mixto', label: 'Mixto', n: resumen.por.mixto, Icono: Shuffle },
    { id: 'anulados', label: 'Anulados', n: resumen.anulados, Icono: XCircle },
  ].filter((f) => f.id === 'todos' || f.n > 0 || f.id === filtro);
  const visibles = todos.filter((p) => {
    if (!coincide(p, q)) return false;
    if (filtro === 'todos') return true;
    if (filtro === 'anulados') return p.ped_estado === 'anulado';
    return p.ped_estado === 'cobrado' && tipoMetodo(p.pagos) === filtro;
  });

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
        <>
          <div className="ped-resumen" role="group" aria-label={`Resumen ${label}`}>
            <div className="ped-resumen__dato ped-resumen__dato--dinero"><strong><Coins size={18} aria-hidden="true" /> {dinero(resumen.total)}</strong><span>vendido {label} · {resumen.cobrados} {resumen.cobrados === 1 ? 'cobro' : 'cobros'}</span></div>
            <div className="ped-resumen__dato ped-resumen__dato--efectivo"><strong><Banknote size={18} aria-hidden="true" /> {dinero(resumen.efectivo)}</strong><span>en efectivo</span></div>
            <div className="ped-resumen__dato ped-resumen__dato--transferencia"><strong><Landmark size={18} aria-hidden="true" /> {dinero(resumen.transferencia)}</strong><span>por transferencia</span></div>
            {resumen.anulados > 0 && (
              <div className="ped-resumen__dato ped-resumen__dato--anulado"><strong><XCircle size={18} aria-hidden="true" /> {resumen.anulados}</strong><span>{resumen.anulados === 1 ? 'anulado' : 'anulados'}</span></div>
            )}
          </div>

          <div className="ped-filtros">
            <div className="ped-chips" role="group" aria-label="Filtrar por estado o método de pago">
              {filtros.map(({ id, label: texto, n, Icono }) => (
                <button key={id} type="button" className={`ped-chip ped-chip--${id}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>
                  {Icono && <Icono size={15} aria-hidden="true" />} {texto} <span className="ped-chip__n">{n}</span>
                </button>
              ))}
            </div>
            <Buscar valor={buscar} onChange={setBuscar} />
          </div>

          <h2 className="sr-only">Pedidos cobrados y anulados</h2>
          {visibles.length ? (
            <div className="ped-grid">
              {visibles.map((p) => (
                <PedidoCard key={p.ped_id} p={p} modo="historial" onNota={nota} onCorreo={setCorreo} />
              ))}
            </div>
          ) : (
            <EmptyState icon={Search} title="Ningún pedido coincide" action={<button type="button" className="btn" onClick={() => { setFiltro('todos'); setBuscar(''); }}>Ver todos</button>}>
              Cambia el filtro o la búsqueda.
            </EmptyState>
          )}
        </>
      )}

      {correo && <ModalCorreo pedido={correo} onClose={() => setCorreo(null)} />}
    </>
  );
}

import { Suspense, lazy, useMemo, useRef, useState } from 'react';
import {
  Ban, CheckCircle2, ChevronLeft, ChevronRight, Clock, Flame, Receipt, RefreshCw, Scissors, ShoppingBag, User, UtensilsCrossed, Wallet,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Caja as CajaApi, Gastos, Pedidos, descartarClaveIdem, newIdempotencyKey } from '../api/client';
import { ROL_LABEL, useAuth } from '../context/AuthContext';
import { useCanal, usePollingRespaldo, useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, StatusBadge, useAsync, usePageTitle } from '../components/ui';
import { AsistenciaButton } from '../components/StaffTools';
import LineasPedido from '../components/staff/LineasPedido';
import LlamarMesero from '../components/staff/LlamarMesero';
import { esActivo, porLlegada, prioridadPrimero } from '../components/staff/pedidoUtils';
import { addDays, dinero, fmtDate, fmtHora, nombrePedido, num, round2, textoMesa, todayEc } from '../utils/format';
import { SCOPES } from '../utils/scopes';
import CierreCaja from './caja/CierreCaja';
import CobradosHoy from './caja/CobradosHoy';
import GastosDelDia from './caja/GastosDelDia';
import ModalAnular from './caja/ModalAnular';
import { enviarNotaPorCorreo } from './caja/ModalCorreoNota';
import ModalDividirCuenta from './caja/ModalDividirCuenta';
import ModalPago from './caja/ModalPago';
import ModalPostCobro from './caja/ModalPostCobro';
import '../components/staff/staff.css';

// Catálogo de productos (el mismo del panel), cargado solo al abrir la pestaña
const ProductosCaja = lazy(() => import('./caja/ProductosCaja'));

const TABS = [
  { id: 'pendientes', label: 'Por cobrar' },
  { id: 'cobrados', label: 'Cobrados' },
  { id: 'gastos', label: 'Gastos' },
  { id: 'productos', label: 'Productos' },
  { id: 'stock', label: 'Stock' },
  { id: 'cierre', label: 'Cierre de caja' },
];

/**
 * ‹ fecha › para revisar días anteriores en «Cobrados» y «Gastos» (vista-cajero.js, _diaOffset).
 * › se deshabilita en hoy. Los días pasados son de solo lectura.
 */
function DiaNav({ fecha, hoy, onChange }) {
  const esHoy = fecha >= hoy;
  return (
    <div className="staff-date-nav" role="group" aria-label="Día a revisar">
      <button type="button" className="icon-btn sm" onClick={() => onChange(addDays(fecha, -1))} aria-label="Día anterior" data-tip="Día anterior">
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <strong aria-live="polite">{esHoy ? 'Hoy' : fmtDate(fecha)}</strong>
      <button type="button" className="icon-btn sm" onClick={() => onChange(addDays(fecha, 1) > hoy ? hoy : addDays(fecha, 1))} disabled={esHoy} aria-label="Día siguiente" data-tip="Día siguiente">
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

const puedeDividir = (p) => (p.items?.length ?? 0) > 1 || num(p.items?.[0]?.cantidad) > 1;

/**
 * Caja (05 §7, vista-cajero.js): pedidos activos en vivo (prioritarios primero) con cobrar
 * (efectivo / transferencia / mixto con cambio), dividir cuenta, prioridad y anular (editar ítems se hace en Mesero);
 * nota de venta imprimible y por correo; cobrados de hoy, gastos del día y cierre de caja.
 */
export default function Caja() {
  usePageTitle('Caja');
  const { hasScope } = useAuth();
  const verVentas = hasScope(SCOPES.ADMIN);
  const toast = useToast();
  const { conectado } = useRealtime();
  const hoy = todayEc();
  const [tab, setTab] = useState('pendientes');
  const [, setParams] = useSearchParams();
  // Día que se revisa en «Cobrados» y «Gastos» (el resumen y el cierre son siempre de hoy)
  const [diaVer, setDiaVer] = useState(hoy);
  const fechaVer = diaVer > hoy ? hoy : diaVer;
  const esHoyVer = fechaVer === hoy;

  const activos = useAsync(() => Pedidos.activos(), [], { clave: 'pedidos:activos' });
  const cobrados = useAsync(() => Pedidos.cobrados(fechaVer), [fechaVer], { clave: 'pedidos:cobrados' });
  const resumen = useAsync(() => CajaApi.resumen(hoy), [hoy], { clave: 'caja:resumen' });
  const gastos = useAsync(() => Gastos.list(fechaVer, fechaVer), [fechaVer], { clave: 'gastos:dia' });

  // Modales: pago = { pedido, division?: { seleccion, subtotal, items } }
  const [pago, setPago] = useState(null);
  const [dividir, setDividir] = useState(null);
  const [anular, setAnular] = useState(null);
  const [postCobro, setPostCobro] = useState(null);
  const [prioBusy, setPrioBusy] = useState(null);
  const idemCobro = useRef(null);
  const idemDividir = useRef(null);
  const divisionHecha = useRef(null); // pedIdNuevo si la división ya se creó en este intento

  const recargarPedidos = () => { activos.reload(); cobrados.reload(); resumen.reload(); };
  const recargarGastos = () => { gastos.reload(); resumen.reload(); };
  useCanal('orders:changed', recargarPedidos);
  useCanal('expenses:changed', recargarGastos);
  usePollingRespaldo(() => { recargarPedidos(); gastos.reload(); }, 15000);

  const pendientes = useMemo(() => prioridadPrimero(porLlegada((activos.data ?? []).filter(esActivo))), [activos.data]);
  const porCobrar = round2(pendientes.reduce((s, p) => s + num(p.ped_total), 0));
  const r = resumen.data;

  // ── Cobro ──
  const abrirPago = (pedido, division = null) => {
    idemCobro.current = null;
    idemDividir.current = null;
    divisionHecha.current = null;
    setPago({ pedido, division });
  };

  const cerrarPago = () => {
    // Si la división se creó pero el cobro no se completó, el hijo queda como pedido pendiente normal
    if (divisionHecha.current) recargarPedidos();
    setPago(null);
  };

  const cobrar = async (body, info) => {
    const { pedido, division } = pago;
    let pedId = pedido.ped_id;
    let pedidoNota = pedido;

    if (division) {
      if (!divisionHecha.current) {
        idemDividir.current ??= newIdempotencyKey();
        try {
          const res = await Pedidos.dividir(pedido.ped_id, division.seleccion, idemDividir.current);
          idemDividir.current = null;
          divisionHecha.current = res.pedIdNuevo;
        } catch (e) {
          if (descartarClaveIdem(e)) idemDividir.current = null;
          throw e;
        }
      }
      pedId = divisionHecha.current;
      pedidoNota = { ...pedido, ped_id: pedId, items: division.items, ped_total: division.subtotal, ped_subtotal: division.subtotal };
    }

    idemCobro.current ??= newIdempotencyKey();
    let res;
    try {
      res = await Pedidos.cobrar(pedId, body, idemCobro.current);
      idemCobro.current = null;
    } catch (e) {
      if (descartarClaveIdem(e)) idemCobro.current = null;
      throw e;
    }

    divisionHecha.current = null;
    setPago(null);
    toast(`${textoMesa(pedido)} cobrado: ${dinero(pedidoNota.ped_total)}`, 'success');
    setPostCobro({ pedido: pedidoNota, factNumero: res.factNumero, cobradoEn: res.cobradoEn, metodoTexto: info.metodoTexto, recibido: info.recibido, cambio: info.cambio });
    recargarPedidos();

    if (info.email) {
      enviarNotaPorCorreo(pedidoNota, res.factNumero, info.metodoTexto, res.cobradoEn, info.email)
        .then(() => toast(`Nota de venta enviada a ${info.email}`, 'success'))
        .catch((e) => toast(`No se pudo enviar la nota por correo: ${e.message}`, 'error', { duration: 8000 }));
    }
  };

  // ── Prioridad ──
  const togglePrioridad = async (p) => {
    const nueva = !p.ped_prioridad;
    setPrioBusy(p.ped_id);
    activos.setData((lista) => (lista ?? []).map((x) => (x.ped_id === p.ped_id ? { ...x, ped_prioridad: nueva } : x)));
    try {
      await Pedidos.prioridad(p.ped_id, nueva);
      toast(nueva ? `${textoMesa(p)} marcado como prioritario` : `${textoMesa(p)} ya no es prioritario`, 'info');
    } catch (e) {
      activos.setData((lista) => (lista ?? []).map((x) => (x.ped_id === p.ped_id ? { ...x, ped_prioridad: !nueva } : x)));
      toast(e.message, 'error');
    } finally {
      setPrioBusy(null);
    }
  };

  const contadores = {
    pendientes: pendientes.length,
    cobrados: cobrados.data?.length ?? 0,
    gastos: (gastos.data ?? []).filter((g) => String(g.gast_fecha ?? '').slice(0, 10) === fechaVer).length,
  };

  return (
    <div className="container staff-page">
      <div className="staff-head">
        <div>
          <h1>Caja</h1>
          <p>{verVentas ? 'Cobra los pedidos, revisa lo vendido hoy y cierra la caja.' : 'Cobra los pedidos, registra los gastos y cierra la caja.'}</p>
        </div>
        <div className="staff-head-actions">
          <span className={`live-dot ${conectado ? 'on' : ''}`}>{conectado ? 'En vivo' : 'Actualizando cada 15 s'}</span>
          <button type="button" className="icon-btn" onClick={() => { recargarPedidos(); gastos.reload(); }} aria-label="Actualizar caja" data-tip="Actualizar">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          {hasScope(SCOPES.ASISTENCIA_PROPIA) && <AsistenciaButton />}
          <LlamarMesero />
        </div>
      </div>

      {/* Resumen del día */}
      <div className="staff-kpis" aria-live="polite">
        <div className="staff-kpi">
          <span className="staff-kpi-val">{pendientes.length}</span>
          <span className="staff-kpi-lbl">Pedidos por cobrar</span>
        </div>
        <div className="staff-kpi">
          <span className="staff-kpi-val money">{dinero(porCobrar)}</span>
          <span className="staff-kpi-lbl">Total por cobrar</span>
        </div>
        {/* Ventas del día: solo el administrador (el cajero no ve la información de ventas del negocio) */}
        {verVentas && (
          <>
            <div className="staff-kpi">
              <span className="staff-kpi-val money">{r?.ventas ? dinero(r.ventas.total) : '—'}</span>
              <span className="staff-kpi-lbl">Vendido hoy{r?.ventas ? ` · ${num(r.ventas.num_facturas)} notas` : ''}</span>
            </div>
            <div className="staff-kpi">
              <span className="staff-kpi-val">{r?.ventas ? dinero(r.ventas.efectivo_neto) : '—'}</span>
              <span className="staff-kpi-lbl">
                Efectivo{r?.ventas ? ` · transf. ${dinero(r.ventas.transferencia)}` : ''}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="tabs staff-tabs" role="group" aria-label="Secciones de caja">
        {TABS.filter((t) => !['productos', 'stock'].includes(t.id) || hasScope(SCOPES.CATALOGO_ESCRIBIR)).map((t) => (
          <button key={t.id} type="button" className="tab" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
            {contadores[t.id] != null && <span className="count">{contadores[t.id]}</span>}
          </button>
        ))}
      </div>

      {tab === 'pendientes' && (
        activos.error && !activos.data ? (
          <ErrorState error={activos.error} onRetry={activos.reload} />
        ) : activos.loading && !activos.data ? (
          <div className="staff-grid" aria-busy="true">
            {[0, 1, 2].map((k) => <div key={k} className="card skeleton" style={{ height: 260 }} />)}
          </div>
        ) : !pendientes.length ? (
          <EmptyState icon={Receipt} title="No hay pedidos por cobrar">Los pedidos nuevos aparecerán aquí al instante.</EmptyState>
        ) : (
          <div className="staff-grid">
            {pendientes.map((p) => {
              const cliente = nombrePedido(p);
              const esPendiente = p.ped_estado === 'pendiente';
              return (
                <article
                  key={p.ped_id}
                  className={`card staff-pedido ${p.ped_prioridad ? 'prioridad' : ''}`}
                  aria-label={`${p.ped_prioridad ? 'Prioritario, ' : ''}${textoMesa(p)}, ${dinero(p.ped_total)}`}
                >
                  {p.ped_prioridad && <div className="staff-banner-prioridad"><Flame size={16} aria-hidden="true" /> PRIORIDAD</div>}
                  <div className="staff-pedido-head">
                    <h2 className="staff-pedido-mesa">
                      {p.es_para_llevar ? <ShoppingBag size={18} aria-hidden="true" /> : <UtensilsCrossed size={18} aria-hidden="true" />}
                      {textoMesa(p)}
                    </h2>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <span className="staff-hora"><Clock size={14} aria-hidden="true" /> {fmtHora(p.ped_hora ?? p.ped_created_at)}</span>
                      {esPendiente && (
                        <button
                          type="button"
                          className={`icon-btn sm ${p.ped_prioridad ? 'is-on' : ''}`}
                          onClick={() => togglePrioridad(p)}
                          disabled={prioBusy === p.ped_id}
                          aria-pressed={!!p.ped_prioridad}
                          aria-label={p.ped_prioridad ? `Quitar prioridad a ${textoMesa(p)}` : `Marcar ${textoMesa(p)} como prioritario`}
                          data-tip={p.ped_prioridad ? 'Quitar prioridad' : 'Prioridad'}
                        >
                          <Flame size={16} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="staff-pedido-meta">
                    <span className="row" style={{ gap: 6 }}>
                      Tomado por <span className={`rol-pill rol-${p.rol}`}>{ROL_LABEL[p.rol] ?? p.rol ?? 'Invitado'}</span>
                      {p.nombre_usuario && <strong>{p.nombre_usuario}</strong>}
                    </span>
                    {cliente && cliente !== p.nombre_usuario && (
                      <span><User size={13} aria-hidden="true" /> Pedido de: <strong>{cliente}</strong></span>
                    )}
                    {(!esPendiente || p.ped_despachado) && (
                      <span className="row" style={{ gap: 6 }}>
                        {!esPendiente && <StatusBadge status={p.ped_estado} />}
                        {p.ped_despachado && <span className="badge badge-success">Despachado</span>}
                      </span>
                    )}
                  </div>
                  <div className="staff-pedido-body">
                    <LineasPedido pedido={p} />
                  </div>
                  <div className="staff-pedido-total">
                    <span>Total</span>
                    <strong>{dinero(p.ped_total)}</strong>
                  </div>
                  <div className="staff-pedido-actions">
                    {hasScope(SCOPES.PEDIDOS_COBRAR) && (
                      <button type="button" className="btn btn-primary btn-cobrar" onClick={() => abrirPago(p)} aria-haspopup="dialog">
                        <CheckCircle2 size={16} aria-hidden="true" /> Cobrar
                      </button>
                    )}
                    {hasScope(SCOPES.PEDIDOS_COBRAR) && puedeDividir(p) && (
                      <button type="button" className="btn btn-grow" onClick={() => setDividir(p)} aria-haspopup="dialog">
                        <Scissors size={16} aria-hidden="true" /> Dividir
                      </button>
                    )}
                    {hasScope(SCOPES.PEDIDOS_ANULAR) && (
                      <button type="button" className="btn btn-outline-danger btn-grow" onClick={() => setAnular(p)} aria-haspopup="dialog">
                        <Ban size={16} aria-hidden="true" /> Anular
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {(tab === 'cobrados' || tab === 'gastos') && (
        <div className="row-between" style={{ marginBottom: 12 }}>
          <DiaNav fecha={fechaVer} hoy={hoy} onChange={setDiaVer} />
          {!esHoyVer && <span className="muted small">Día anterior: solo lectura</span>}
        </div>
      )}

      {tab === 'cobrados' && <CobradosHoy query={cobrados} fecha={fechaVer} esHoy={esHoyVer} verTotal={verVentas} />}

      {tab === 'gastos' && <GastosDelDia fecha={fechaVer} soloLectura={!esHoyVer} query={gastos} onCambio={resumen.reload} />}

      {(tab === 'productos' || tab === 'stock') && (
        <Suspense fallback={<p className="muted">Cargando…</p>}>
          <ProductosCaja
            seccion={tab}
            onIrAStock={(p) => { setParams({ buscar: p.plat_nombre }, { replace: true }); setTab('stock'); }}
          />
        </Suspense>
      )}

      {tab === 'cierre' && (
        resumen.error && !resumen.data ? (
          <ErrorState error={resumen.error} onRetry={resumen.reload} />
        ) : (
          <CierreCaja fecha={hoy} resumen={r} onCerrado={resumen.reload} verCuadre={verVentas} />
        )
      )}

      {/* Modales */}
      {dividir && (
        <ModalDividirCuenta
          pedido={dividir}
          onClose={() => setDividir(null)}
          onContinuar={(division) => { const p = dividir; setDividir(null); abrirPago(p, division); }}
        />
      )}
      {pago && (
        <ModalPago
          pedido={pago.pedido}
          total={pago.division ? pago.division.subtotal : undefined}
          titulo={pago.division ? 'Cobrar parte de la cuenta' : 'Cobrar pedido'}
          descripcion={pago.division ? `${textoMesa(pago.pedido)} · cuenta dividida` : undefined}
          onClose={cerrarPago}
          onCobrar={cobrar}
        />
      )}
      {anular && (
        <ModalAnular pedido={anular} onClose={() => setAnular(null)} onDone={() => { setAnular(null); recargarPedidos(); }} />
      )}
      {postCobro && <ModalPostCobro cobro={postCobro} onClose={() => setPostCobro(null)} />}

      {tab === 'pendientes' && pendientes.length > 0 && (
        <p className="muted small" style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Wallet size={14} aria-hidden="true" /> Los pedidos marcados con prioridad aparecen primero, también en cocina.
        </p>
      )}
    </div>
  );
}

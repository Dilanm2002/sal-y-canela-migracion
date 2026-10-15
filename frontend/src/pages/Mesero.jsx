import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ClipboardList, Flame, Pencil, RefreshCw, Search, Settings2, ShoppingBag, Trash2, User, UtensilsCrossed, X } from 'lucide-react';
import { Catalogo, Pedidos } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useCanal, usePollingRespaldo, useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { DetalleLinea } from '../components/CartDrawer';
import { EmptyState, ErrorState, Qty, Spinner, Switch, useAsync, useDebounce, usePageTitle } from '../components/ui';
import ModalCambiarMesa from '../components/staff/ModalCambiarMesa';
import ModalOpcionesPlato from '../components/staff/ModalOpcionesPlato';
import {
  agregarLinea, contarUnidades, esActivo, itemADto, lineaDesdePlato, mismasLineas, nombreConDetalle, platoTieneOpciones,
  porLlegada, prioridadPrimero, subtotalLinea, totalLineas,
} from '../components/staff/pedidoUtils';
import { dinero, nombrePedido, num, sinAcentos, textoMesa } from '../utils/format';
import { MESAS_FISICAS, STOCK_BAJO } from '../utils/negocio';
import { activarPushMesero, beep } from '../utils/push';
import { CATEGORIA_ALMUERZOS } from '../utils/reglas-pedido';
import { CategoryIcon } from '../utils/icons';
import '../components/staff/staff.css';


/**
 * Vista del mesero (05 §5, vista-menu.js): mesas activas (prioritarias primero) con prioridad y
 * despachado, mapa de mesas ocupadas, edición de un pedido (agregar/quitar platos, opciones,
 * cambiar mesa) y toma de pedidos nuevos con el drawer «Mi Orden» (mesa o para llevar).
 */
export default function Mesero() {
  usePageTitle('Mesas');
  const { user } = useAuth();
  const toast = useToast();
  const cart = useCart();
  const { conectado } = useRealtime();

  const activos = useAsync(() => Pedidos.activos(), []);
  const ocupadasQ = useAsync(() => Catalogo.mesasOcupadas(), []);
  const platosQ = useAsync(() => Catalogo.platos(), []);

  const [target, setTarget] = useState(null); // { pedId, original: items[], lineas: items[] }
  const [llevarProximos, setLlevarProximos] = useState(false);
  const [opcionesDe, setOpcionesDe] = useState(null); // { plato, idx?: número de línea que se edita }
  const [cambiarMesa, setCambiarMesa] = useState(null);
  const [busy, setBusy] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [buscar, setBuscar] = useState('');
  const q = useDebounce(buscar, 200);

  const recargar = () => { activos.reload(); ocupadasQ.reload(); };
  useCanal('orders:changed', recargar);
  useCanal('stock:changed', platosQ.reload);
  useCanal('products:changed', platosQ.reload);
  usePollingRespaldo(recargar, 15000);

  // Push «Caja te está llamando» (20 §8)
  useEffect(() => { activarPushMesero(user); }, [user]);
  useCanal('waiter:called', (payload) => {
    const meseroId = payload?.meseroId ?? payload?.mesero_id ?? null;
    if (meseroId == null || meseroId === user?.id) {
      beep();
      toast('Caja te está llamando: acércate al despacho', 'warning', { duration: 8000 });
    }
  });

  const pedidos = useMemo(() => prioridadPrimero(porLlegada((activos.data ?? []).filter(esActivo))), [activos.data]);
  const pedidoSel = target ? pedidos.find((p) => p.ped_id === target.pedId) : null;

  // Si el pedido que se editaba ya no está (lo cobraron o anularon), se suelta
  useEffect(() => {
    if (target && activos.data && !pedidoSel) {
      setTarget(null);
      toast('El pedido que estabas editando ya no está activo (fue cobrado o anulado).', 'warning');
    }
  }, [target, activos.data, pedidoSel, toast]);

  const ocupadas = useMemo(() => {
    const s = new Set(ocupadasQ.data ?? []);
    pedidos.forEach((p) => { if (!p.es_para_llevar && p.mes_numero != null) s.add(p.mes_numero); });
    return [...s];
  }, [ocupadasQ.data, pedidos]);

  const platos = useMemo(() => (platosQ.data ?? []).filter((p) => p.plat_activo !== false), [platosQ.data]);
  const porId = useMemo(() => Object.fromEntries(platos.map((p) => [p.plat_id, p])), [platos]);
  const categorias = useMemo(() => {
    const filtro = sinAcentos(q.trim());
    const grupos = new Map();
    for (const p of platos) {
      if (filtro && !sinAcentos(p.plat_nombre).includes(filtro)) continue;
      const cat = p.cat_nombre ?? 'Otros';
      if (!grupos.has(cat)) grupos.set(cat, { nombre: cat, color: p.cat_color, platos: [] });
      grupos.get(cat).platos.push(p);
    }
    // «Almuerzos» primero (05 §5)
    return [...grupos.values()].sort((a, b) => (b.nombre === CATEGORIA_ALMUERZOS) - (a.nombre === CATEGORIA_ALMUERZOS) || a.nombre.localeCompare(b.nombre, 'es'));
  }, [platos, q]);

  // ── Selección del pedido destino ─────────────────────────────────────
  const seleccionar = (p) => {
    setLlevarProximos(false);
    if (target?.pedId === p.ped_id) return setTarget(null);
    if (target && !mismasLineas(target.original, target.lineas)) {
      toast('Guarda o cancela los cambios del pedido abierto antes de cambiar de mesa.', 'warning');
      return;
    }
    setTarget({ pedId: p.ped_id, original: p.items ?? [], lineas: (p.items ?? []).map((i) => ({ ...i })) });
  };
  const cancelar = () => { setTarget(null); setLlevarProximos(false); };

  const setLineas = (fn) => setTarget((t) => (t ? { ...t, lineas: fn(t.lineas) } : t));

  // ── Agregar un plato (al pedido abierto o a «Mi Orden») ──────────────
  const agregarConfirmado = (plato, { exclusiones = [], opciones = [], paraLlevar = false } = {}) => {
    if (target && pedidoSel) {
      const llevar = pedidoSel.es_para_llevar ? false : paraLlevar || llevarProximos;
      setLineas((ls) => agregarLinea(ls, lineaDesdePlato(plato, { exclusiones, opciones, paraLlevar: llevar })));
      toast(`"${nombreConDetalle(plato.plat_nombre, exclusiones)}" agregado a ${textoMesa(pedidoSel)}${llevar ? ' (para llevar)' : ''}`, 'success', { duration: 2500 });
    } else {
      cart.agregar(
        plato,
        exclusiones,
        paraLlevar,
        opciones.map((o) => ({ grupoId: o.grupo_id, grupoNombre: o.grupo_nombre, opcionId: o.opcion_id, opcionNombre: o.opcion_nombre })),
      );
    }
  };
  const tocarPlato = (plato) => {
    if (platoTieneOpciones(plato)) setOpcionesDe({ plato });
    else agregarConfirmado(plato, { paraLlevar: false });
  };

  const confirmarOpciones = (sel) => {
    const { plato, idx } = opcionesDe;
    setOpcionesDe(null);
    if (idx == null) return agregarConfirmado(plato, sel);
    // Editar una línea existente: se reemplaza por la variante nueva (y se fusiona si ya existía)
    setLineas((ls) => {
      const vieja = ls[idx];
      const nueva = { ...lineaDesdePlato(plato, { ...sel, paraLlevar: vieja.para_llevar }), cantidad: vieja.cantidad };
      return agregarLinea(ls.filter((_, k) => k !== idx), nueva);
    });
  };

  const guardar = async () => {
    if (!target) return;
    if (!target.lineas.length) {
      toast('Un pedido no puede quedar sin ítems. Si ya no se va a servir, pide en Caja que lo anulen.', 'error');
      return;
    }
    setGuardando(true);
    try {
      await Pedidos.editarItems(target.pedId, target.lineas.map(itemADto));
      toast(`${textoMesa(pedidoSel)} actualizada`, 'success');
      cancelar();
      recargar();
      platosQ.reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setGuardando(false);
    }
  };

  // ── Prioridad / despachado ───────────────────────────────────────────
  const flag = async (p, tipo) => {
    const k = `${p.ped_id}:${tipo}`;
    setBusy((b) => ({ ...b, [k]: true }));
    try {
      if (tipo === 'prioridad') {
        await Pedidos.prioridad(p.ped_id, !p.ped_prioridad);
        toast(p.ped_prioridad ? 'Prioridad quitada' : 'Pedido marcado como prioritario', 'success');
      } else {
        await Pedidos.despachado(p.ped_id, !p.ped_despachado);
        toast(p.ped_despachado ? 'Marcado como no despachado' : 'Pedido despachado', 'success');
      }
      activos.setData((lista) => (lista ?? []).map((x) => (x.ped_id === p.ped_id
        ? { ...x, ...(tipo === 'prioridad' ? { ped_prioridad: !p.ped_prioridad } : { ped_despachado: !p.ped_despachado }) }
        : x)));
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [k]: false }));
    }
  };

  const hayCambios = target && !mismasLineas(target.original, target.lineas);
  const totalDraft = target ? totalLineas(target.lineas) : 0;

  return (
    <div className="container staff-page">
      <div className="staff-head">
        <div>
          <h1>Mesas</h1>
          <p>Toca una mesa para agregarle platos, o arma un pedido nuevo desde la carta.</p>
        </div>
        <div className="staff-head-actions">
          <span className={`live-dot ${conectado ? 'on' : ''}`}>{conectado ? 'En vivo' : 'Actualizando cada 15 s'}</span>
          <button type="button" className="icon-btn" onClick={recargar} aria-label="Actualizar mesas" data-tip="Actualizar">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mesero-layout">
        <aside className="mesero-aside" aria-label="Mesas activas">
          {/* Mapa de mesas */}
          <section className="card card-pad" aria-labelledby="mapa-mesas">
            <h2 id="mapa-mesas" className="panel-title">Mapa de mesas</h2>
            <div className="mesa-grid" role="group" aria-label="Mesas del local">
              {Array.from({ length: MESAS_FISICAS }, (_, k) => k + 1).map((n) => {
                const p = pedidos.find((x) => !x.es_para_llevar && x.mes_numero === n);
                const ocupada = ocupadas.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    className={ocupada ? 'ocupada' : p ? '' : 'libre'}
                    aria-pressed={!!p && target?.pedId === p.ped_id}
                    disabled={!p}
                    onClick={() => p && seleccionar(p)}
                    aria-label={`Mesa ${n}: ${ocupada ? 'ocupada' : 'libre'}`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
            <p className="hint" style={{ marginTop: 8 }}>
              {ocupadas.length ? `${ocupadas.length} ${ocupadas.length === 1 ? 'mesa ocupada' : 'mesas ocupadas'}.` : 'Todas las mesas están libres.'} Las libres se eligen al confirmar en «Mi Orden».
            </p>
          </section>

          {/* Pedido abierto */}
          {target && pedidoSel && (
            <section className="card mesero-detalle" aria-labelledby="detalle-titulo">
              <div className="row-between">
                <h2 id="detalle-titulo" className="staff-pedido-mesa">
                  {pedidoSel.es_para_llevar ? <ShoppingBag size={18} aria-hidden="true" /> : <UtensilsCrossed size={18} aria-hidden="true" />}
                  {textoMesa(pedidoSel)}
                  {!pedidoSel.es_para_llevar && (
                    <button type="button" className="icon-btn sm" onClick={() => setCambiarMesa(pedidoSel)} aria-label="Cambiar número de mesa" data-tip="Cambiar mesa">
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  )}
                </h2>
                <strong className="price" style={{ color: 'var(--primary)', fontSize: '1.2rem' }}>{dinero(totalDraft)}</strong>
              </div>
              <p className="muted small" style={{ margin: '2px 0 10px' }}><User size={13} aria-hidden="true" /> {nombrePedido(pedidoSel)}</p>
              {!pedidoSel.es_para_llevar && (
                <Switch checked={llevarProximos} onChange={setLlevarProximos} label="Los próximos platos son para llevar" />
              )}
              <div style={{ marginTop: 8 }}>
                {target.lineas.length === 0 && <p className="muted small">El pedido quedó sin platos. Agrega alguno o cancela.</p>}
                {target.lineas.map((l, idx) => {
                  const plato = porId[l.plat_id];
                  return (
                    <div key={`${l.detped_id ?? 'n'}-${idx}`} className="mesero-detalle-linea">
                      <div>
                        <span className="staff-linea-nombre">{l.plat_nombre}</span>
                        {l._nueva && <span className="badge badge-success" style={{ marginLeft: 6 }}>Nuevo</span>}
                        <DetalleLinea exclusiones={l.exclusiones} opciones={l.opciones} paraLlevar={l.para_llevar} pedidoParaLlevar={!!pedidoSel.es_para_llevar} />
                      </div>
                      <span className="staff-linea-precio">{dinero(subtotalLinea(l))}</span>
                      <div className="mesero-detalle-ctrl">
                        <Qty
                          value={num(l.cantidad)}
                          min={0}
                          max={99}
                          label={l.plat_nombre}
                          onChange={(n) => setLineas((ls) => (n <= 0 ? ls.filter((_, k) => k !== idx) : ls.map((x, k) => (k === idx ? { ...x, cantidad: n } : x))))}
                        />
                        <div className="row" style={{ gap: 4 }}>
                          {platoTieneOpciones(plato) && (
                            <button type="button" className="icon-btn sm" onClick={() => setOpcionesDe({ plato, idx })} aria-label={`Editar opciones de ${l.plat_nombre}`} data-tip="Opciones">
                              <Settings2 size={16} aria-hidden="true" />
                            </button>
                          )}
                          <button type="button" className="icon-btn sm" onClick={() => setLineas((ls) => ls.filter((_, k) => k !== idx))} aria-label={`Quitar ${l.plat_nombre}`} data-tip="Quitar">
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="hint">Toca platos de la carta para agregarlos a esta mesa.</p>
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="btn" onClick={cancelar}><X size={16} aria-hidden="true" /> {hayCambios ? 'Descartar' : 'Cerrar'}</button>
                {hayCambios && (
                  <button type="button" className="btn btn-primary" onClick={guardar} disabled={guardando}>
                    {guardando ? <Spinner /> : <Check size={16} aria-hidden="true" />} Guardar cambios
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Mesas activas */}
          <section aria-labelledby="mesas-activas">
            <h2 id="mesas-activas" className="panel-title">
              <ClipboardList size={18} aria-hidden="true" /> Pedidos activos <span className="badge badge-primary">{pedidos.length}</span>
            </h2>
            {activos.error && !activos.data ? (
              <ErrorState error={activos.error} onRetry={activos.reload} />
            ) : activos.loading && !activos.data ? (
              <div className="mesero-mesas" aria-busy="true">{[0, 1].map((k) => <div key={k} className="card skeleton" style={{ height: 110 }} />)}</div>
            ) : !pedidos.length ? (
              <EmptyState icon={UtensilsCrossed} title="No hay mesas activas">Los pedidos aparecerán aquí en cuanto se envíen.</EmptyState>
            ) : (
              <div className="mesero-mesas">
                {pedidos.map((p) => {
                  const sel = target?.pedId === p.ped_id;
                  const u = contarUnidades(p);
                  return (
                    <article key={p.ped_id} className={`card mesero-mesa ${sel ? 'selected' : ''} ${p.ped_prioridad ? 'prioridad' : ''}`}>
                      <button type="button" className="mesero-mesa-sel" aria-pressed={sel} onClick={() => seleccionar(p)}>
                        <strong className="staff-pedido-mesa" style={{ fontSize: '1rem' }}>
                          {p.ped_prioridad && <><Flame size={16} color="var(--danger)" aria-hidden="true" /><span className="sr-only">Prioritario:</span></>}
                          {p.es_para_llevar ? <ShoppingBag size={16} aria-hidden="true" /> : <UtensilsCrossed size={16} aria-hidden="true" />}
                          {textoMesa(p)}
                        </strong>
                        <span className="total">{dinero(p.ped_total)}</span>
                        <span className="muted small">{nombrePedido(p)} · {u} {u === 1 ? 'ítem' : 'ítems'}</span>
                        <span className="small" style={{ textAlign: 'right' }}>{sel ? 'Abierta' : 'Editar'}</span>
                      </button>
                      <div className="mesero-mesa-acciones">
                        <button
                          type="button"
                          className={`btn btn-sm ${p.ped_prioridad ? 'is-on' : ''}`}
                          aria-pressed={!!p.ped_prioridad}
                          onClick={() => flag(p, 'prioridad')}
                          disabled={busy[`${p.ped_id}:prioridad`] || p.ped_estado !== 'pendiente'}
                        >
                          <Flame size={15} aria-hidden="true" /> Prioridad
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${p.ped_despachado ? 'is-ok' : ''}`}
                          aria-pressed={!!p.ped_despachado}
                          onClick={() => flag(p, 'despachado')}
                          disabled={busy[`${p.ped_id}:despachado`]}
                        >
                          <Check size={15} aria-hidden="true" /> {p.ped_despachado ? 'Despachado' : 'Despachar'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </aside>

        {/* Carta */}
        <section aria-labelledby="carta-mesero">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <h2 id="carta-mesero" className="panel-title" style={{ margin: 0 }}>Carta</h2>
            <div className="mesero-destino small" aria-live="polite">
              {target && pedidoSel ? (
                <span className="badge badge-primary">Agregando a {textoMesa(pedidoSel)}{llevarProximos ? ' · para llevar' : ''}</span>
              ) : (
                <span className="badge badge-info">Pedido nuevo · «Mi Orden»</span>
              )}
            </div>
          </div>
          <div className="input-icon" style={{ marginBottom: 12 }}>
            <Search size={18} aria-hidden="true" />
            <label htmlFor="mesero-buscar" className="sr-only">Buscar plato</label>
            <input id="mesero-buscar" type="search" className="input" placeholder="Buscar plato…" value={buscar} onChange={(e) => setBuscar(e.target.value)} maxLength={120} autoComplete="off" />
          </div>
          {platosQ.error && !platosQ.data ? (
            <ErrorState error={platosQ.error} onRetry={platosQ.reload} />
          ) : platosQ.loading && !platosQ.data ? (
            <div aria-busy="true">{[0, 1, 2].map((k) => <div key={k} className="skeleton" style={{ height: 48, marginBottom: 10, borderRadius: 8 }} />)}</div>
          ) : !categorias.length ? (
            <EmptyState icon={Search} title="Sin resultados">No hay platos que coincidan con «{buscar}».</EmptyState>
          ) : (
            categorias.map((c, k) => (
              <details key={c.nombre} className="mesero-cat" open={!!q.trim() || k === 0} style={{ '--cat-c': c.color || undefined }}>
                <summary>
                  <CategoryIcon categoria={c.nombre} size={18} />
                  {c.nombre}
                  <span className="muted small">({c.platos.length})</span>
                  <ChevronDown size={18} className="chev" aria-hidden="true" />
                </summary>
                <div className="mesero-platos">
                  {c.platos.map((p) => {
                    const stock = num(p.stock);
                    const agotado = p.disponible === false || stock <= 0;
                    const bajo = !agotado && stock <= STOCK_BAJO;
                    return (
                      <button
                        key={p.plat_id}
                        type="button"
                        className="mesero-plato"
                        onClick={() => tocarPlato(p)}
                        disabled={agotado}
                        aria-label={`Agregar ${p.plat_nombre}, ${dinero(p.plat_precio)}${agotado ? ', agotado' : bajo ? `, quedan ${stock}` : ''}`}
                      >
                        <span className="nombre">{p.plat_nombre}</span>
                        <span className="precio">{dinero(p.plat_precio)}</span>
                        {(agotado || bajo || platoTieneOpciones(p)) && (
                          <span className={`sub ${agotado ? 'agotado' : bajo ? 'bajo' : ''}`}>
                            {agotado ? 'Agotado' : bajo ? `Quedan ${stock}` : 'Con opciones'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </details>
            ))
          )}
          {!target && cart.count > 0 && (
            <div className="mesero-barra">
              <button type="button" className="btn btn-cta btn-lg btn-block" onClick={cart.abrir} aria-haspopup="dialog">
                <ShoppingBag size={18} aria-hidden="true" /> Ver «Mi Orden» · {cart.count} · {dinero(cart.total)}
              </button>
            </div>
          )}
        </section>
      </div>

      {opcionesDe && (
        <ModalOpcionesPlato
          plato={opcionesDe.plato}
          inicial={opcionesDe.idx != null ? { exclusiones: target?.lineas[opcionesDe.idx]?.exclusiones, opciones: target?.lineas[opcionesDe.idx]?.opciones } : { paraLlevar: !!(target && llevarProximos) }}
          mostrarParaLlevar={opcionesDe.idx == null && !(pedidoSel?.es_para_llevar)}
          confirmText={opcionesDe.idx != null ? 'Guardar' : 'Agregar'}
          onClose={() => setOpcionesDe(null)}
          onConfirm={confirmarOpciones}
        />
      )}
      {cambiarMesa && (
        <ModalCambiarMesa
          pedido={cambiarMesa}
          ocupadas={ocupadas}
          onClose={() => setCambiarMesa(null)}
          onDone={() => { setCambiarMesa(null); recargar(); }}
        />
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ClipboardList, Flame, Info, Minus, Pencil, Plus, RefreshCw, Search, Settings2, ShoppingBag, UserRound, UtensilsCrossed } from 'lucide-react';
import { Catalogo, Pedidos } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useCanal, usePollingRespaldo } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { DetalleLinea } from '../components/CartDrawer';
import { EmptyState, ErrorState, Spinner, useAsync, useDebounce, usePageTitle } from '../components/ui';
import ModalCambiarMesa from '../components/staff/ModalCambiarMesa';
import ModalOpcionesPlato from '../components/staff/ModalOpcionesPlato';
import {
  agregarLinea, contarUnidades, esActivo, itemADto, lineaDesdePlato, mismasLineas, platoTieneOpciones,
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
/** Nombre del cliente del pedido (el que se dio al pedir o el de su cuenta); null si no hay. */
const cliente = (p) => {
  const n = (p?.cliente_nombre || p?.nombre_mostrar || '').trim();
  return n && n !== 'Invitado' ? n : null;
};

export default function Mesero() {
  usePageTitle('Mesas');
  const { user } = useAuth();
  const toast = useToast();
  const cart = useCart();

  const activos = useAsync(() => Pedidos.activos(), [], { clave: 'pedidos:activos' });
  const ocupadasQ = useAsync(() => Catalogo.mesasOcupadas(), [], { clave: 'mesas:ocupadas' });
  const platosQ = useAsync(() => Catalogo.platos(), [], { clave: 'platos:carta' });

  const [infoDe, setInfoDe] = useState(null); // plat_id cuyo globo de ingredientes está abierto («i» de la carta)
  // El globo se cierra al tocar fuera o con Escape
  useEffect(() => {
    if (!infoDe) return undefined;
    const fuera = (e) => { if (!e.target.closest?.('.mesero-plato-wrap.info-abierta')) setInfoDe(null); };
    const esc = (e) => { if (e.key === 'Escape') setInfoDe(null); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [infoDe]);
  const [target, setTarget] = useState(null); // { pedId, original: items[], lineas: items[] }
  const [llevarProximos, setLlevarProximos] = useState(false);
  const [opcionesDe, setOpcionesDe] = useState(null); // { plato, idx?: número de línea que se edita }
  const [cambiarMesa, setCambiarMesa] = useState(null);
  // Prioridad/despachado tocados y aún no confirmados por el servidor: { 'pedId:campo': valor }.
  // Mandan sobre los datos (también sobre recargas viejas de la caché), así el botón no parpadea.
  const [forzados, setForzados] = useState({});
  const forzadosRef = useRef(forzados);
  forzadosRef.current = forzados;
  const enviando = useRef({});
  const toques = useRef({}); // n.º de toque por botón: un aviso viejo nunca suelta un toque nuevo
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

  const pedidos = useMemo(() => {
    const conToques = (activos.data ?? []).map((x) => {
      const pr = forzados[`${x.ped_id}:ped_prioridad`];
      const de = forzados[`${x.ped_id}:ped_despachado`];
      return pr === undefined && de === undefined ? x : { ...x, ...(pr !== undefined && { ped_prioridad: pr }), ...(de !== undefined && { ped_despachado: de }) };
    });
    return prioridadPrimero(porLlegada(conToques.filter(esActivo)));
  }, [activos.data, forzados]);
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

  // Stock al editar un pedido abierto: lo que ya tenía el pedido está descontado, así que el
  // máximo de un plato es stock actual + unidades originales del pedido (todas sus variantes)
  const maxEnPedido = (platId) => {
    const st = porId[platId]?.stock;
    if (st == null || !target) return Infinity;
    return num(st) + (target.original ?? []).filter((x) => x.plat_id === platId).reduce((t, x) => t + num(x.cantidad), 0);
  };
  const unidadesEnPedido = (platId, lineas = target?.lineas ?? []) => lineas.filter((x) => x.plat_id === platId).reduce((t, x) => t + num(x.cantidad), 0);
  const avisoStock = (platId) => {
    const max = maxEnPedido(platId);
    toast(max <= 0 ? `"${porId[platId]?.plat_nombre ?? 'Ese plato'}" está agotado` : `Solo hay ${max} de "${porId[platId]?.plat_nombre ?? 'ese plato'}" para este pedido`, 'warning');
  };

  // ── Agregar un plato (al pedido abierto o a «Mi Orden») ──────────────
  const agregarConfirmado = (plato, { exclusiones = [], opciones = [], paraLlevar = false } = {}) => {
    if (target && pedidoSel) {
      if (unidadesEnPedido(plato.plat_id) + 1 > maxEnPedido(plato.plat_id)) { avisoStock(plato.plat_id); return; }
      const llevar = pedidoSel.es_para_llevar ? false : paraLlevar || llevarProximos;
      // Se agrega y listo: la línea nueva ya se ve resaltada en la mesa (sin confirmación)
      setLineas((ls) => agregarLinea(ls, lineaDesdePlato(plato, { exclusiones, opciones, paraLlevar: llevar, pedidoParaLlevar: !!pedidoSel.es_para_llevar })));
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
      const nueva = { ...lineaDesdePlato(plato, { ...sel, paraLlevar: vieja.para_llevar, pedidoParaLlevar: !!pedidoSel?.es_para_llevar }), cantidad: vieja.cantidad };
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
      if (e.status === 404) {
        // El pedido ya no existe (lo cobraron o anularon desde otra pantalla): se sale de la edición y se refresca
        toast('Ese pedido ya no está activo: lo cobraron o lo anularon. Se actualizó la lista.', 'error');
        cancelar();
        recargar();
      } else {
        toast(e.message, 'error');
      }
    } finally {
      setGuardando(false);
    }
  };

  // ── Prioridad / despachado ───────────────────────────────────────────
  // Botones críticos: cambian AL INSTANTE (sin ventana ni confirmación); si el servidor falla, se revierte
  const flag = async (p, tipo) => {
    const campo = tipo === 'prioridad' ? 'ped_prioridad' : 'ped_despachado';
    const k = `${p.ped_id}:${campo}`;
    const kPrio = `${p.ped_id}:ped_prioridad`;
    // Suelta lo forzado (y la prioridad apagada por «despachado», si nadie la está tocando)
    const quitar = () => setForzados((fz) => {
      const { [k]: _, ...resto } = fz;
      if (campo === 'ped_despachado' && !enviando.current[kPrio]) delete resto[kPrio];
      return resto;
    });
    // Se ve al instante; varios toques seguidos se envían en orden y gana el último
    const valor = !p[campo];
    toques.current[k] = (toques.current[k] ?? 0) + 1;
    // Al marcar despachado, la prioridad se quita sola (también en el servidor)
    const extra = campo === 'ped_despachado' && valor ? { [`${p.ped_id}:ped_prioridad`]: false } : {};
    setForzados((fz) => ({ ...fz, [k]: valor, ...extra }));
    forzadosRef.current = { ...forzadosRef.current, [k]: valor, ...extra };
    if (enviando.current[k]) return;
    enviando.current[k] = true;
    let enviado = valor;
    let toque;
    try {
      do {
        toque = toques.current[k];
        const v = forzadosRef.current[k];
        if (typeof v === 'boolean') enviado = v; // siempre se envía un sí/no
        if (tipo === 'prioridad') await Pedidos.prioridad(p.ped_id, enviado);
        else await Pedidos.despachado(p.ped_id, enviado);
      } while (toques.current[k] !== toque);
      activos.setData((lista) => (lista ?? []).map((x) => (x.ped_id === p.ped_id ? { ...x, [campo]: enviado, ...(campo === 'ped_despachado' && enviado ? { ped_prioridad: false } : {}) } : x)));
      // Se suelta cuando la recarga en vivo ya trae el valor nuevo (si no hubo otro toque entretanto)
      setTimeout(() => { if (toques.current[k] === toque && !enviando.current[k]) quitar(); }, 4000);
    } catch (e) {
      quitar();
      toast(e.message, 'error');
    } finally {
      enviando.current[k] = false;
    }
  };

  const hayCambios = target && !mismasLineas(target.original, target.lineas);
  const totalDraft = target ? totalLineas(target.lineas) : 0;

  return (
    <div className="container staff-page">
      <div className="staff-head">
        <h1 className="cocina-titulo caja-titulo">
          <UtensilsCrossed size={30} strokeWidth={2} aria-hidden="true" />
          Mesas
        </h1>
        <div className="staff-head-actions">
          <button type="button" className="icon-btn" onClick={recargar} aria-label="Actualizar mesas" data-tip="Actualizar">
            <RefreshCw size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mesero-layout">
        <aside className="mesero-aside" aria-label="Mesas activas">
          {/* Pedido abierto (como el panel de edición del estático: cabecera café, franja mesa/llevar, líneas −/+) */}
          {target && pedidoSel && (
            <section className="mes-edit" aria-labelledby="detalle-titulo">
              <header className="mes-edit__head">
                <div>
                  <h2 id="detalle-titulo" className="mes-edit__mesa">
                    {textoMesa(pedidoSel)}
                    {!pedidoSel.es_para_llevar && (
                      <button type="button" className="mes-edit__lapiz" onClick={() => setCambiarMesa(pedidoSel)} aria-label="Cambiar número de mesa">
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                    )}
                  </h2>
                  <p className="mes-edit__cliente"><span aria-hidden="true">👤</span> {nombrePedido(pedidoSel)}</p>
                </div>
                <strong className="mes-edit__total">{dinero(totalDraft)}</strong>
              </header>
              <div className="mes-edit__body">
                {!pedidoSel.es_para_llevar && (
                  <div className="mes-edit__modo" role="group" aria-label="Los platos que agregues van">
                    <span className="mes-edit__modo-lbl">Lo que agregues va:</span>
                    <button type="button" aria-pressed={!llevarProximos} onClick={() => setLlevarProximos(false)}><span aria-hidden="true">🍽️</span> Para la mesa</button>
                    <button type="button" aria-pressed={llevarProximos} onClick={() => setLlevarProximos(true)}><span aria-hidden="true">🥡</span> Para llevar</button>
                  </div>
                )}
                {target.lineas.length === 0 && <p className="muted small">El pedido quedó sin platos. Agrega alguno o cancela.</p>}
                <ul className="mes-edit__lineas">
                  {target.lineas.map((l, idx) => {
                    const plato = porId[l.plat_id];
                    const cambiar = (n) => {
                      if (n > num(l.cantidad) && unidadesEnPedido(l.plat_id) - num(l.cantidad) + n > maxEnPedido(l.plat_id)) { avisoStock(l.plat_id); return; }
                      setLineas((ls) => (n <= 0 ? ls.filter((_, k) => k !== idx) : ls.map((x, k) => (k === idx ? { ...x, cantidad: n } : x))));
                    };
                    // Lo agregado sin guardar (o con más unidades) se resalta, sin etiqueta de texto
                    const orig = l.detped_id ? (target.original ?? []).find((x) => x.detped_id === l.detped_id) : null;
                    const extra = orig ? num(l.cantidad) - num(orig.cantidad) : 0;
                    return (
                      <li key={`${l.detped_id ?? 'n'}-${idx}`} className={`mes-edit__linea${l._nueva || extra > 0 ? ' agregada' : ''}`} title={l._nueva ? 'Agregado: se guarda al pulsar «Guardar»' : extra > 0 ? `+${extra} sin guardar` : undefined}>
                        <span className="mes-edit__qty">{num(l.cantidad)}×</span>
                        <div className="mes-edit__nombre">
                          {l.plat_nombre}
                          <DetalleLinea exclusiones={l.exclusiones} opciones={l.opciones} paraLlevar={l.para_llevar} pedidoParaLlevar={!!pedidoSel.es_para_llevar} categoria={l.cat_nombre} />
                        </div>
                        <span className="mes-edit__precio">{dinero(subtotalLinea(l))}</span>
                        <div className="mes-edit__ctrl" role="group" aria-label={`Cantidad de ${l.plat_nombre}`}>
                          {platoTieneOpciones(plato) && (
                            <button type="button" className="mes-edit__opc" onClick={() => setOpcionesDe({ plato, idx })} aria-label={`Editar opciones de ${l.plat_nombre}`}>
                              <Settings2 size={15} aria-hidden="true" />
                            </button>
                          )}
                          <button type="button" onClick={() => cambiar(num(l.cantidad) - 1)} aria-label={num(l.cantidad) <= 1 ? `Quitar ${l.plat_nombre}` : `Una ${l.plat_nombre} menos`}><Minus size={15} aria-hidden="true" /></button>
                          <button type="button" onClick={() => cambiar(num(l.cantidad) + 1)} disabled={num(l.cantidad) >= 99} aria-label={`Una ${l.plat_nombre} más`}><Plus size={15} aria-hidden="true" /></button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <footer className="mes-edit__foot">
                <span className="mes-edit__ayuda">Toca un plato de la carta para agregarlo</span>
                <div className="mes-edit__acciones">
                  <button type="button" className="mes-edit__cancelar" onClick={cancelar}>{hayCambios ? 'Cancelar' : 'Cerrar'}</button>
                  {hayCambios && (
                    <button type="button" className="mes-edit__guardar" onClick={guardar} disabled={guardando}>
                      {guardando ? <Spinner /> : <Check size={16} aria-hidden="true" />} Guardar
                    </button>
                  )}
                </div>
              </footer>
            </section>
          )}

          {/* Mapa de mesas */}
          <section className="card card-pad" aria-labelledby="mapa-mesas">
            <h2 id="mapa-mesas" className="panel-title">Mapa de mesas</h2>
            <div className="mesa-grid mesa-grid--mapa" role="group" aria-label="Mesas del local">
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
          </section>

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
              <div className="mesero-mesas mes-cards">
                {pedidos.map((p) => {
                  const sel = target?.pedId === p.ped_id;
                  const u = contarUnidades(p);
                  return (
                    <article key={p.ped_id} className={`mes-card${sel ? ' sel' : ''}${p.ped_prioridad ? ' prioridad' : ''}`}>
                      <button type="button" className="mes-card__abrir" aria-pressed={sel} onClick={() => seleccionar(p)} aria-label={`${textoMesa(p)}${cliente(p) ? `, ${cliente(p)}` : ''}, ${u} ${u === 1 ? 'ítem' : 'ítems'}, ${dinero(p.ped_total)}${sel ? ', seleccionada' : ', tocar para editar'}`}>
                        <span className="mes-card__mesa"><span aria-hidden="true">{p.es_para_llevar ? '🥡' : '🍽️'}</span> {textoMesa(p)}</span>
                        {/* A nombre de quién está el pedido (en móvil y en web) */}
                        {cliente(p) && <span className="mes-card__cliente" title={cliente(p)}><UserRound size={13} aria-hidden="true" /> <span>{cliente(p)}</span></span>}
                        <span className="mes-card__items">{u} {u === 1 ? 'item' : 'items'}</span>
                        <span className="mes-card__total">{dinero(p.ped_total)}</span>
                        {sel && <span className="mes-card__sel"><Check size={12} aria-hidden="true" /> Seleccionada</span>}
                      </button>
                      <div className="mes-card__acciones">
                        <button
                          type="button"
                          className={`mes-card__fuego${p.ped_prioridad ? ' on' : ''}`}
                          aria-pressed={!!p.ped_prioridad}
                          aria-label={p.ped_prioridad ? `Quitar prioridad a ${textoMesa(p)}` : `Marcar ${textoMesa(p)} como prioritaria`}
                          onClick={() => flag(p, 'prioridad')}
                          disabled={p.ped_estado !== 'pendiente'}
                        >
                          <Flame size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`mes-card__desp${p.ped_despachado ? ' on' : ''}`}
                          aria-pressed={!!p.ped_despachado}
                          onClick={() => flag(p, 'despachado')}
                        >
                          <Check size={13} aria-hidden="true" className="mes-card__desp-ico" /> Despachado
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
            q.trim()
              ? <EmptyState icon={Search} title="Sin resultados">No hay platos que coincidan con «{buscar}».</EmptyState>
              : <EmptyState icon={Search} title="La carta está vacía">Todavía no hay platos disponibles. Se agregan desde Productos.</EmptyState>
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
                    const ings = (p.ingredientes ?? []).filter((i) => i?.ing_nombre);
                    return (
                      <div key={p.plat_id} className={`mesero-plato-wrap${ings.length ? ' con-info' : ''}${infoDe === p.plat_id ? ' info-abierta' : ''}`}>
                      <button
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
                      {ings.length > 0 && (
                        <>
                          <button
                            type="button"
                            className="mesero-plato__info"
                            onClick={() => setInfoDe((x) => (x === p.plat_id ? null : p.plat_id))}
                            aria-label={`Ingredientes de ${p.plat_nombre}`}
                            aria-expanded={infoDe === p.plat_id}
                            aria-controls={`ing-${p.plat_id}`}
                          >
                            <Info size={16} aria-hidden="true" />
                          </button>
                          {/* Globo como el estático: «INGREDIENTES» y la lista separada por «·» */}
                          {infoDe === p.plat_id && (
                            <div id={`ing-${p.plat_id}`} className="mesero-ing-pop" role="status">
                              <span className="mesero-ing-pop__titulo">Ingredientes</span>
                              <span className="mesero-ing-pop__lista">{ings.map((i) => i.ing_nombre).join(' · ')}</span>
                            </div>
                          )}
                        </>
                      )}
                      </div>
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
          pedidoParaLlevar={!!pedidoSel?.es_para_llevar || (opcionesDe.idx != null && !!target?.lineas[opcionesDe.idx]?.para_llevar)}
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

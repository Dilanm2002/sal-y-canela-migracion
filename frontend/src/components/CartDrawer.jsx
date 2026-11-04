import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, RectangleHorizontal, ShoppingBag, Trash2, Utensils, X } from 'lucide-react';
import { Catalogo, Pedidos, descartarClaveIdem, esIdemConflicto, esIdemEnCurso, newIdempotencyKey, actividad } from '../api/client';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { itemsParaPedido, precioDe, totalDe, useCart, verStock } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { TZ, dinero } from '../utils/format';
import { MESAS_FISICAS } from '../utils/negocio';
import { RECARGO_PARA_LLEVAR, formatoExclusiones, recargoParaLlevar, textoOpciones } from '../utils/reglas-pedido';
import { SCOPES } from '../utils/scopes';
import { LIMITES, esTextoRepetitivo, nombrePersona, soloNombre } from '../utils/validation';
import { CategoryIcon } from '../utils/icons';
import { Alert, Drawer, Field, Qty, Spinner, useConfirm, useFocusTrap } from './ui';
import AvisoCerrado from './publico/AvisoCerrado';
import { mostrarAviso } from './AvisosPersonal';
import { useAbierto } from '../utils/horario';

/** Detalle de una línea: Individual · opciones · sin: … (orden de 05 §2.2). */
export function DetalleLinea({ exclusiones = [], opciones = [], paraLlevar = false, pedidoParaLlevar = false, categoria }) {
  const { individual, resto } = formatoExclusiones(exclusiones);
  const ops = textoOpciones(opciones);
  // Con `categoria` (líneas que se están armando) se avisa del recargo por envase del almuerzo para llevar
  const envase = categoria !== undefined && recargoParaLlevar(categoria, paraLlevar || pedidoParaLlevar) > 0;
  if (!individual && !ops && !resto.length && !(paraLlevar && !pedidoParaLlevar) && !envase) return null;
  return (
    <div className="linea-detalle">
      {paraLlevar && !pedidoParaLlevar && <span className="tag-individual">Para llevar</span>}
      {envase && <span className="tag-individual">Envase +{dinero(RECARGO_PARA_LLEVAR)}</span>}
      {individual && <span className="tag-individual">Individual</span>}
      {ops && <div>{ops}</div>}
      {resto.length > 0 && <div className="sin">sin: {resto.join(', ')}</div>}
    </div>
  );
}

/**
 * Drawer «Mi Orden» (04 §6.2 + 02 §20.12): líneas con cantidad, para llevar por línea y total.
 * - Todos los roles eligen Mesa (1..12) o Para llevar, como abrirModalMesa del estático.
 * - Para pedir hay que tener cuenta. Personal y clientes ven las mesas ocupadas deshabilitadas
 *   (GET /mesas/ocupadas) y el servidor las rechaza igual (para sumar platos a una mesa ocupada
 *   está Mesero → mesa → PUT /pedidos/:id/items).
 * - Personal: el nombre del cliente es obligatorio (caja lo identifica al cobrar).
 * - Cliente con pedido pendiente en una mesa: esa mesa se le autoasigna (no cuenta como ocupada para él).
 * Envía POST /pedidos con Idempotency-Key (una por intento de envío; se conserva ante fallos
 * de red, 5xx y 409 IDEMPOTENCY_IN_PROGRESS para no duplicar el pedido).
 */
export default function CartDrawer() {
  const { items, count, total, actualizado, abierto, cerrar, cambiarCantidad, maxDeLinea, excedidos, eliminar, cambiarParaLlevar, vaciar } = useCart();
  const confirm = useConfirm();
  const [confirmando, setConfirmando] = useState(false); // paso 2: modal «Confirmar Pedido»
  const { user, isAuth, isStaff, hasScope } = useAuth();
  const toast = useToast();
  const esPersonal = isStaff && hasScope(SCOPES.PEDIDOS_CREAR);
  // Fuera del horario de atención el cliente arma su orden pero no la puede enviar (el servidor también lo rechaza)
  const cerrado = !useAbierto() && !isStaff;
  const [modo, setModo] = useState('mesa'); // 'mesa' | 'llevar'
  const [mesa, setMesa] = useState(null);
  const [mesaPropia, setMesaPropia] = useState(null); // mesa del pedido pendiente del cliente
  const [ocupadas, setOcupadas] = useState([]);
  const [nombre, setNombre] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const idem = useRef(null);

  // Mesas ocupadas para todos los que pueden pedir (personal y clientes): se bloquean al elegir.
  // Se vuelven a pedir al abrir «Confirmar Pedido» para tener el estado más reciente.
  useEffect(() => {
    if (!abierto || !isAuth || !hasScope(SCOPES.PEDIDOS_CREAR)) return;
    Catalogo.mesasOcupadas().then((r) => setOcupadas((r ?? []).map(Number))).catch(() => setOcupadas([]));
  }, [abierto, confirmando, isAuth, hasScope]);

  // Cliente con un pedido pendiente en mesa: se le autoasigna esa mesa (estático, abrirModalMesa)
  useEffect(() => {
    if (!abierto || !isAuth || isStaff) { setMesaPropia(null); return undefined; }
    let vivo = true;
    Pedidos.mios()
      .then((r) => {
        const p = (r?.pendientes ?? []).find((x) => !x.es_para_llevar && x.mes_numero);
        if (!vivo) return;
        const n = p ? Number(p.mes_numero) : null;
        setMesaPropia(n);
        if (n) { setModo('mesa'); setMesa(n); }
      })
      .catch(() => { if (vivo) setMesaPropia(null); });
    return () => { vivo = false; };
  }, [abierto, isAuth, isStaff]);

  // Si todos los platos ya están marcados «Para llevar», el pedido es para llevar (sin elegir mesa)
  const todoLlevar = items.length > 0 && items.every((i) => i.paraLlevar);
  const modoEf = todoLlevar ? 'llevar' : modo;
  const llevar = modoEf === 'llevar';

  const enviar = async () => {
    const errs = {};
    if (!isAuth && !nombre.trim()) errs.nombre = 'Escribe tu nombre para continuar.';
    // Nombre válido: solo letras (2+), sin repeticiones sin sentido como «njnknjnkjn»
    if (nombre.trim()) {
      const e = nombrePersona(nombre, { que: 'El nombre' });
      if (e) errs.nombre = e;
      else if (esTextoRepetitivo(nombre.trim().toLowerCase())) errs.nombre = 'Escribe un nombre real (no letras repetidas).';
    }
    if (!llevar && !mesa) errs.mesa = 'Elige una mesa o marca «Para llevar».';
    else if (!llevar && mesa !== mesaPropia && ocupadas.includes(mesa)) errs.mesa = `Mesa ${mesa} ya está ocupada. Elige otra mesa o espera a que se libere.`;
    if (esPersonal && !nombre.trim()) errs.nombre = 'Escribe el nombre del cliente.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setError(null);
    idem.current ??= newIdempotencyKey();
    try {
      const n = nombre.trim() || undefined;
      const creado = await Pedidos.crear({
        items: itemsParaPedido(items),
        paraLlevar: llevar,
        ...(llevar ? {} : { mesa }),
        ...(esPersonal && !llevar ? { clienteNombre: n } : { nombre: n }),
        // Desde la pantalla de Mesero se toma «como mesero» (aunque la persona también sea cajera)
        ...(esPersonal && window.location.pathname.startsWith('/mesero') ? { comoRol: 'mesero' } : {}),
        ...(esPersonal && window.location.pathname.startsWith('/caja') ? { comoRol: 'cajero' } : {}),
      }, idem.current);
      idem.current = null;
      toast(esPersonal ? `Pedido enviado a cocina${!llevar ? ` · Mesa ${mesa}` : ' · Para llevar'}` : '¡Pedido enviado! Te avisaremos cuando esté listo.', 'success');
      await actividad.pausaExito();
      vaciar();
      setNombre('');
      setMesa(null);
      setModo('mesa');
      setConfirmando(false);
      cerrar();
      if (creado?.multa) mostrarAviso(creado.multa);
    } catch (e) {
      if (esIdemEnCurso(e)) {
        // La primera petición sigue en curso: se conserva la clave; reintentar no duplica el pedido
        setError('Tu pedido se está procesando. Espera unos segundos y vuelve a confirmar.');
      } else if (esIdemConflicto(e)) {
        // La clave ya se usó: el envío anterior (que pareció fallar) SÍ llegó a cocina
        setError(esPersonal
          ? 'El envío anterior de este pedido ya se registró. Revisa los pedidos activos antes de volver a enviarlo.'
          : 'El envío anterior de este pedido ya se registró. Revisa «Mi cuenta» antes de volver a enviarlo.');
        if (hasScope(SCOPES.PEDIDOS_CREAR)) {
          Catalogo.mesasOcupadas().then((r) => setOcupadas((r ?? []).map(Number))).catch(() => {});
        }
      } else {
        setError(e.message);
      }
      if (descartarClaveIdem(e)) idem.current = null; // rechazo definitivo: el próximo intento es otro pedido
    } finally {
      setSending(false);
    }
  };

  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // Para pedir hay que tener cuenta: sin sesión se va a iniciar sesión / registrarse y la orden se conserva
  const pedirConfirmacion = () => {
    if (!isAuth) {
      cerrar();
      toast('Inicia sesión o crea tu cuenta para enviar tu pedido. Tu orden se guarda.', 'info');
      navigate('/login', { state: { volver: pathname + search } });
      return;
    }
    setErrors({});
    setError(null);
    setConfirmando(true);
  };
  const vaciarOrden = async () => {
    if (await confirm({ title: 'Vaciar la orden', message: 'Se quitarán todos los platos de tu orden.', confirmText: 'Vaciar', danger: true })) vaciar();
  };
  const actualizadoTxt = actualizado
    ? actualizado.toLocaleString('es-EC', { timeZone: TZ, day: 'numeric', month: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <>
      <Drawer open={abierto && !confirmando} onClose={cerrar} label="Mi Orden" id="mi-orden" className="cart-backdrop" side="right">
        <div className="cart-drawer">
          {/* Cabecera café con contador, como el carrito del sitio estático */}
          <div className="cart-head">
            <h2>Mi Orden <span className="cart-head-count">({count})</span></h2>
            <button type="button" className="cart-head-x" onClick={cerrar} aria-label="Cerrar carrito"><X size={20} aria-hidden="true" /></button>
          </div>
          <div className="cart-body">
            {items.length === 0 ? (
              <div className="cart-vacio">
                <ShoppingBag size={64} strokeWidth={1.5} aria-hidden="true" />
                <p className="cart-vacio-titulo">Tu orden está vacía</p>
                <p>Agrega platillos para comenzar</p>
              </div>
            ) : (
              items.map((i) => (
                // Línea como .cart-item del estático: foto · nombre, precio y «Para la mesa / Para llevar» · cantidad y quitar
                <div key={i.lineId} className="cart-item">
                  <FotoLinea item={i} />
                  <div className="cart-item__info">
                    <div className="cart-item__name">{i.nombre}</div>
                    <div className="cart-item__price">
                      {dinero(precioDe(i) * i.cantidad)}
                      {i.cantidad > 1 && <span className="cart-item__unit"> · {dinero(precioDe(i))} c/u</span>}
                    </div>
                    <DetalleLinea exclusiones={i.exclusiones} opciones={i.opcionesElegidas} categoria={i.categoria} paraLlevar={!!i.paraLlevar} pedidoParaLlevar={!!i.paraLlevar} />
                    <button
                      type="button"
                      className={`cart-item__llevar ${i.paraLlevar ? 'active' : ''}`}
                      aria-pressed={!!i.paraLlevar}
                      aria-label={`${i.nombre}: ${i.paraLlevar ? 'para llevar' : 'para la mesa'}. Cambiar`}
                      onClick={() => cambiarParaLlevar(i.lineId, !i.paraLlevar)}
                    >
                      {i.paraLlevar ? <ShoppingBag size={13} aria-hidden="true" /> : <Utensils size={13} aria-hidden="true" />}
                      {i.paraLlevar ? 'Para llevar' : 'Para la mesa'}
                    </button>
                  </div>
                  <div className="cart-item__controls">
                    <Qty value={i.cantidad} min={1} max={maxDeLinea(i.lineId)} onChange={(n) => cambiarCantidad(i.lineId, n)} label={i.nombre} />
                    <button type="button" className="cart-item__quitar" onClick={() => eliminar(i.lineId)} aria-label={`Quitar ${i.nombre}`}><Trash2 size={15} aria-hidden="true" /></button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="cart-foot">
            <div className="cart-total"><span>Total</span><strong>{dinero(total)}</strong></div>
            {/* No se puede enviar más de lo que hay en stock (se revisa con el stock real al abrir) */}
            {excedidos.length > 0 && (
              <div className="cart-stock" role="alert">
                {excedidos.map((x) => (
                  <p key={x.id}>
                    <strong>{x.nombre}</strong>: {x.stock <= 0 ? 'está agotado. Quítalo de tu orden.' : verStock() ? `solo ${x.stock === 1 ? 'queda 1' : `quedan ${x.stock}`} y tu orden tiene ${x.pedidas}. Ajusta la cantidad.` : 'no hay tantas unidades disponibles. Reduce la cantidad.'}
                  </p>
                ))}
              </div>
            )}
            {items.length > 0 && <AvisoCerrado className="aviso-cerrado--carrito" />}
            <button type="button" className="btn btn-cta btn-lg btn-block" onClick={pedirConfirmacion} disabled={!items.length || excedidos.length > 0 || cerrado}>
              <Utensils size={18} aria-hidden="true" /> Enviar a Caja
            </button>
            {!isAuth && items.length > 0 && <p className="cart-aviso">Para hacer tu pedido debes <strong>iniciar sesión o registrarte</strong>.</p>}
            <button type="button" className="btn btn-block cart-vaciar" onClick={vaciarOrden} disabled={!items.length}>Vaciar orden</button>
            {actualizadoTxt && <p className="cart-actualizado">Actualizado: {actualizadoTxt}</p>}
          </div>
        </div>
      </Drawer>

      {/* Paso 2: «Confirmar Pedido» (mesa o para llevar, nombre y resumen), como abrirModalMesa del estático */}
      {abierto && confirmando && (
        <ConfirmarPedido
          onClose={() => setConfirmando(false)}
          onEnviar={enviar}
          sending={sending}
          error={error}
          errors={errors}
          setErrors={setErrors}
          modo={modoEf}
          setModo={setModo}
          soloLlevar={todoLlevar}
          mesa={mesa}
          setMesa={setMesa}
          mesaPropia={mesaPropia}
          ocupadas={ocupadas.filter((n) => n !== mesaPropia)}
          esPersonal={esPersonal}
          pideNombre={!isAuth || esPersonal || llevar}
          nombreObligatorio={esPersonal || !isAuth}
          nombre={nombre}
          setNombre={setNombre}
          placeholderNombre={isAuth && !esPersonal ? user?.nombre : esPersonal || llevar ? 'Ej: Carlos Pérez' : 'Ej: María López'}
          isAuth={isAuth}
          items={items}
          total={totalDe(items, llevar)}
        />
      )}
    </>
  );
}

/** Foto del plato (o el ícono de su categoría si no tiene, o si la imagen falla). */
function FotoLinea({ item }) {
  const [rota, setRota] = useState(false);
  return item.imagen && !rota ? (
    <img className="cart-item__img" src={item.imagen} alt="" loading="lazy" decoding="async" width="58" height="58" onError={() => setRota(true)} />
  ) : (
    <div className="cart-item__img cart-item__img--ph" aria-hidden="true"><CategoryIcon categoria={item.categoria} size={26} /></div>
  );
}

function ConfirmarPedido({
  onClose, onEnviar, sending, error, errors, setErrors, modo, setModo, soloLlevar = false, mesa, setMesa, mesaPropia, ocupadas, esPersonal,
  pideNombre, nombreObligatorio, nombre, setNombre, placeholderNombre, isAuth, items, total,
}) {
  const ref = useRef(null);
  const uid = useId();
  useFocusTrap(ref, true, onClose);
  const llevar = modo === 'llevar';
  const cambiarModo = (m) => { setModo(m); setErrors({}); };
  const etiquetaNombre = esPersonal || llevar ? 'Nombre del cliente' : 'Tu nombre';
  const esMesero = esPersonal && window.location.pathname.startsWith('/mesero');

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !sending && onClose()}>
      <div ref={ref} className="modal confirmar-pedido" role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`}>
        <div className="confirmar-pedido__head">
          <h2 id={`${uid}-t`}>Confirmar Pedido</h2>
          <button type="button" className="cart-head-x" onClick={onClose} aria-label="Volver a mi orden" disabled={sending}><X size={20} aria-hidden="true" /></button>
        </div>
        <form className="confirmar-pedido__body" onSubmit={(e) => { e.preventDefault(); onEnviar(); }} noValidate>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="confirmar-tipo" role="group" aria-label="Tipo de pedido">
            <button type="button" aria-pressed={!llevar} onClick={() => cambiarModo('mesa')} disabled={soloLlevar} aria-describedby={soloLlevar ? `${uid}-solo-llevar` : undefined}><RectangleHorizontal size={18} aria-hidden="true" /> Mesa</button>
            <button type="button" aria-pressed={llevar} onClick={() => cambiarModo('llevar')}><ShoppingBag size={18} aria-hidden="true" /> Para llevar</button>
          </div>
          {soloLlevar && <span className="hint" id={`${uid}-solo-llevar`}>Todos tus platos están marcados «Para llevar».</span>}

          {pideNombre && (
            <Field
              label={etiquetaNombre}
              required={nombreObligatorio}
              error={errors.nombre}
              hint={esMesero ? `Su nombre real. Con seudónimos («Señora», «Señora lentes») hay una multa de $0.25.` : undefined}
            >
              {(p) => <input {...p} className="input" value={nombre} onChange={(e) => { setNombre(soloNombre(e.target.value)); if (errors.nombre) setErrors((x) => ({ ...x, nombre: null })); }} maxLength={LIMITES.nombrePedido} autoComplete={isAuth ? 'off' : 'given-name'} placeholder={placeholderNombre} />}
            </Field>
          )}

          {!llevar && (
            <div className="field">
              <span className="label" id={`${uid}-mesa`}>Número de mesa<span className="req" aria-hidden="true">*</span></span>
              <div className="mesa-grid confirmar-mesas" role="group" aria-labelledby={`${uid}-mesa`} aria-describedby={errors.mesa ? `${uid}-mesa-err` : undefined}>
                {Array.from({ length: MESAS_FISICAS }, (_, k) => k + 1).map((n) => {
                  const ocupada = ocupadas.includes(n);
                  const bloqueada = ocupada || (!!mesaPropia && n !== mesaPropia);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={mesa === n}
                      className={ocupada ? 'ocupada' : ''}
                      disabled={bloqueada}
                      onClick={() => { setMesa(n); setErrors((x) => ({ ...x, mesa: undefined })); }}
                      aria-label={`Mesa ${n}${ocupada ? ' (ocupada)' : ''}`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              {errors.mesa && <span className="error-text" id={`${uid}-mesa-err`} role="alert">{errors.mesa}</span>}
              {ocupadas.length > 0 && !errors.mesa && <span className="hint">Las mesas en gris están ocupadas.{esPersonal ? ' Para sumar platos a una, usa la vista Mesero.' : ''}</span>}
              {mesaPropia && <span className="hint">Ya tienes un pedido en la mesa {mesaPropia}: este se registra en la misma mesa.</span>}
            </div>
          )}

          <div className="confirmar-resumen">
            <ul aria-label="Resumen del pedido">
              {items.map((i) => (
                <li key={i.lineId}>
                  <span><strong>{i.cantidad}×</strong> {i.nombre}</span>
                  <span>{dinero(precioDe(i, llevar) * i.cantidad)}</span>
                </li>
              ))}
            </ul>
            <div className="confirmar-resumen__total"><span>Total</span><strong>{dinero(total)}</strong></div>
          </div>

          <button type="submit" className="btn btn-cta btn-lg btn-block" disabled={sending}>
            {sending ? <><Spinner /> Enviando…</> : <><Check size={20} aria-hidden="true" /> Enviar a Caja</>}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
}

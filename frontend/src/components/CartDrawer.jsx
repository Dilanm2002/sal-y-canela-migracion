import { useEffect, useRef, useState } from 'react';
import { ShoppingBag, Trash2, X } from 'lucide-react';
import { Catalogo, Pedidos, descartarClaveIdem, esIdemConflicto, esIdemEnCurso, newIdempotencyKey } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { itemsParaPedido, useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { dinero } from '../utils/format';
import { MESAS_FISICAS } from '../utils/negocio';
import { formatoExclusiones, textoOpciones } from '../utils/reglas-pedido';
import { SCOPES } from '../utils/scopes';
import { LIMITES } from '../utils/validation';
import { Alert, Drawer, EmptyState, Field, Qty, Segmented, Spinner, Switch } from './ui';

/** Detalle de una línea: Individual · opciones · sin: … (orden de 05 §2.2). */
export function DetalleLinea({ exclusiones = [], opciones = [], paraLlevar = false, pedidoParaLlevar = false }) {
  const { individual, resto } = formatoExclusiones(exclusiones);
  const ops = textoOpciones(opciones);
  if (!individual && !ops && !resto.length && !(paraLlevar && !pedidoParaLlevar)) return null;
  return (
    <div className="linea-detalle">
      {paraLlevar && !pedidoParaLlevar && <span className="tag-individual">Para llevar</span>}
      {individual && <span className="tag-individual">Individual</span>}
      {ops && <div>{ops}</div>}
      {resto.length > 0 && <div className="sin">sin: {resto.join(', ')}</div>}
    </div>
  );
}

/**
 * Drawer «Mi Orden» (04 §6.2 + 02 §20.12): líneas con cantidad, para llevar por línea y total.
 * - Todos los roles eligen Mesa (1..12) o Para llevar, como abrirModalMesa del estático.
 * - Personal (rol ≠ usuario): las mesas ocupadas salen deshabilitadas y se rechazan al enviar
 *   (para sumar platos a una mesa ocupada está Mesero → mesa → PUT /pedidos/:id/items).
 *   El nombre del cliente es obligatorio (caja lo identifica al cobrar).
 * - Cliente con pedido pendiente en una mesa: esa mesa se le autoasigna.
 * - Invitado: exige un nombre para identificar el pedido. Sin sesión de personal no se pueden
 *   consultar las ocupadas (GET /mesas/ocupadas exige pedidos:leer): valida el servidor.
 * Envía POST /pedidos con Idempotency-Key (una por intento de envío; se conserva ante fallos
 * de red, 5xx y 409 IDEMPOTENCY_IN_PROGRESS para no duplicar el pedido).
 */
export default function CartDrawer() {
  const { items, total, abierto, cerrar, cambiarCantidad, eliminar, cambiarParaLlevar, vaciar } = useCart();
  const { user, isAuth, isStaff, hasScope } = useAuth();
  const toast = useToast();
  const esPersonal = isStaff && hasScope(SCOPES.PEDIDOS_CREAR);
  const [modo, setModo] = useState('mesa'); // 'mesa' | 'llevar'
  const [mesa, setMesa] = useState(null);
  const [mesaPropia, setMesaPropia] = useState(null); // mesa del pedido pendiente del cliente
  const [ocupadas, setOcupadas] = useState([]);
  const [nombre, setNombre] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const idem = useRef(null);

  useEffect(() => {
    if (!abierto || !esPersonal || !hasScope(SCOPES.PEDIDOS_LEER)) return;
    Catalogo.mesasOcupadas().then((r) => setOcupadas((r ?? []).map(Number))).catch(() => setOcupadas([]));
  }, [abierto, esPersonal, hasScope]);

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

  const llevar = modo === 'llevar';

  const enviar = async () => {
    const errs = {};
    if (!isAuth && !nombre.trim()) errs.nombre = 'Escribe tu nombre para continuar.';
    if (!llevar && !mesa) errs.mesa = 'Elige una mesa o marca «Para llevar».';
    else if (esPersonal && !llevar && ocupadas.includes(mesa)) errs.mesa = `Mesa ${mesa} ya está ocupada. Elige otra mesa o espera a que se libere.`;
    if (esPersonal && !nombre.trim()) errs.nombre = 'Escribe el nombre del cliente.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setError(null);
    idem.current ??= newIdempotencyKey();
    try {
      const n = nombre.trim() || undefined;
      await Pedidos.crear({
        items: itemsParaPedido(items),
        paraLlevar: llevar,
        ...(llevar ? {} : { mesa }),
        ...(esPersonal && !llevar ? { clienteNombre: n } : { nombre: n }),
      }, idem.current);
      idem.current = null;
      vaciar();
      setNombre('');
      setMesa(null);
      setModo('mesa');
      cerrar();
      toast(esPersonal ? `Pedido enviado a cocina${!llevar ? ` · Mesa ${mesa}` : ' · Para llevar'}` : '¡Pedido enviado! Te avisaremos cuando esté listo.', 'success');
    } catch (e) {
      if (esIdemEnCurso(e)) {
        // La primera petición sigue en curso: se conserva la clave; reintentar no duplica el pedido
        setError('Tu pedido se está procesando. Espera unos segundos y vuelve a confirmar.');
      } else if (esIdemConflicto(e)) {
        // La clave ya se usó: el envío anterior (que pareció fallar) SÍ llegó a cocina
        setError(esPersonal
          ? 'El envío anterior de este pedido ya se registró. Revisa los pedidos activos antes de volver a enviarlo.'
          : 'El envío anterior de este pedido ya se registró. Revisa «Mi cuenta» antes de volver a enviarlo.');
        if (esPersonal && hasScope(SCOPES.PEDIDOS_LEER)) {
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

  return (
    <Drawer open={abierto} onClose={cerrar} label="Mi Orden" id="mi-orden" className="cart-backdrop" side="right">
      <div className="cart-drawer" style={{ display: 'flex', flexDirection: 'column', height: '100%', margin: -18 }}>
        <div className="cart-head">
          <h2>Mi Orden</h2>
          <button type="button" className="icon-btn" onClick={cerrar} aria-label="Cerrar carrito"><X size={22} aria-hidden="true" /></button>
        </div>
        <div className="cart-body">
          {items.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="Tu orden está vacía">Agrega platos desde la carta con el botón «Ordenar».</EmptyState>
          ) : (
            items.map((i) => (
              <div key={i.lineId} className="cart-line">
                <div>
                  <div className="cart-line-name">{i.nombre}</div>
                  <DetalleLinea exclusiones={i.exclusiones} opciones={i.opcionesElegidas} paraLlevar={i.paraLlevar} pedidoParaLlevar={llevar} />
                </div>
                <div className="cart-line-price">{dinero(i.precio * i.cantidad)}<div className="muted tiny">{dinero(i.precio)} c/u</div></div>
                <div className="cart-line-actions">
                  <Qty value={i.cantidad} min={1} onChange={(n) => cambiarCantidad(i.lineId, n)} label={i.nombre} />
                  {!llevar && <Switch checked={!!i.paraLlevar} onChange={(v) => cambiarParaLlevar(i.lineId, v)} label="Para llevar" ariaLabel={`${i.nombre} para llevar`} />}
                  <button type="button" className="icon-btn sm" onClick={() => eliminar(i.lineId)} aria-label={`Quitar ${i.nombre}`} data-tip="Quitar"><Trash2 size={17} /></button>
                </div>
              </div>
            ))
          )}
        </div>
        {items.length > 0 && (
          <div className="cart-foot">
            {error && <Alert tone="danger">{error}</Alert>}
            <Segmented label="Tipo de pedido" value={modo} onChange={(v) => { setModo(v); setErrors({}); }} options={[{ value: 'mesa', label: 'Mesa' }, { value: 'llevar', label: 'Para llevar' }]} />
            {modo === 'mesa' && (
              <div className="field">
                <span className="label" id="mesa-lbl">Mesa<span className="req" aria-hidden="true">*</span></span>
                <div className="mesa-grid" role="group" aria-labelledby="mesa-lbl" aria-describedby={errors.mesa ? 'mesa-err' : undefined}>
                  {Array.from({ length: MESAS_FISICAS }, (_, k) => k + 1).map((n) => {
                    const ocupada = esPersonal && ocupadas.includes(n);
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
                {errors.mesa && <span className="error-text" id="mesa-err" role="alert">{errors.mesa}</span>}
                {esPersonal && ocupadas.length > 0 && !errors.mesa && (
                  <span className="hint">Las mesas ocupadas no se pueden elegir. Para sumar platos a una, usa la vista Mesero.</span>
                )}
                {mesaPropia && <span className="hint">Ya tienes un pedido en la mesa {mesaPropia}: este se registra en la misma mesa.</span>}
              </div>
            )}
            {(!isAuth || esPersonal || llevar) && (
              <Field
                label={esPersonal ? 'Nombre del cliente' : 'Tu nombre (para identificar el pedido)'}
                required={esPersonal || !isAuth}
                error={errors.nombre}
              >
                {(p) => <input {...p} className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={LIMITES.nombrePedido} autoComplete={isAuth ? 'off' : 'given-name'} placeholder={isAuth && !esPersonal ? user?.nombre : ''} />}
              </Field>
            )}
            <div className="cart-total"><span>Total</span><strong>{dinero(total)}</strong></div>
            <button type="button" className="btn btn-cta btn-lg btn-block" onClick={enviar} disabled={sending}>
              {sending && <Spinner />} {sending ? 'Enviando…' : 'Confirmar pedido'}
            </button>
          </div>
        )}
      </div>
    </Drawer>
  );
}

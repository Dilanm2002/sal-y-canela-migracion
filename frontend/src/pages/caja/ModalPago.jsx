import { useId, useState } from 'react';
import { Banknote, CheckCircle2, Landmark, ShieldCheck, Smartphone, Split } from 'lucide-react';
import { Alert, Field, Modal, Segmented, Spinner, Switch } from '../../components/ui';
import { METODO_ID, dinero, num, round2, textoMesa } from '../../utils/format';
import { CAJA_MAX, correo, mascaraCorreo, mascaraNumero } from '../../utils/validation';

// Ícono por método: billete = efectivo, banco = transferencia (se reconoce sin leer)
const METODOS = [
  { value: 'efectivo', label: <span className="pago-met"><Banknote size={17} aria-hidden="true" /> Efectivo</span> },
  { value: 'transferencia', label: <span className="pago-met"><Landmark size={17} aria-hidden="true" /> Transferencia</span> },
  { value: 'mixto', label: <span className="pago-met"><Split size={17} aria-hidden="true" /> Mixto</span> },
];

/** Texto del método para la nota de venta y el recibo. */
export const textoMetodo = (metodo, { efectivo = 0, transferencia = 0 } = {}) =>
  metodo === 'efectivo' ? 'Efectivo' : metodo === 'transferencia' ? 'Transferencia' : `Mixto (Efectivo ${dinero(efectivo)} + Transferencia ${dinero(transferencia)})`;

/**
 * Modal de cobro (05 §7.2): Efectivo con cambio en vivo, Transferencia o Mixto (un solo input de
 * efectivo; la transferencia se calcula sola). Correo opcional para enviar la Nota de Venta.
 * Se monta solo cuando está abierto. `onCobrar(body, info)` hace la llamada y lanza ApiError si falla.
 */
export default function ModalPago({ pedido, total: totalProp, titulo = 'Cobrar Pedido', descripcion, onClose, onCobrar }) {
  const formId = useId();
  const total = round2(totalProp ?? num(pedido?.ped_total));
  const emailCliente = pedido?.rol === 'usuario' ? (pedido?.email_usuario ?? '') : '';
  const [metodo, setMetodo] = useState('efectivo');
  const [recibido, setRecibido] = useState('');
  const [efectivoMixto, setEfectivoMixto] = useState('');
  // Siempre apagado al abrir: el cajero decide si envía la nota de venta
  const [enviar, setEnviar] = useState(false);
  const [email, setEmail] = useState(emailCliente);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const montoRec = Number(recibido);
  const cambio = recibido !== '' && Number.isFinite(montoRec) ? round2(montoRec - total) : null;
  const ef = Number(efectivoMixto);
  const transferenciaMixto = efectivoMixto !== '' && Number.isFinite(ef) ? Math.max(0, round2(total - ef)) : null;
  const mixtoCubreTodo = efectivoMixto !== '' && ef >= total;
  // Billetes rápidos: $5, $10 y $20 (los que no alcanzan se ven desactivados); si el total pasa de $20,
  // también el siguiente múltiplo de $10
  const billetes = [5, 10, 20, ...(total > 20 && Math.ceil(total / 10) * 10 !== total ? [Math.ceil(total / 10) * 10] : [])];

  const validar = () => {
    const e = {};
    if (metodo === 'efectivo') {
      if (recibido === '' || !Number.isFinite(montoRec)) e.recibido = 'Ingresa el monto recibido.';
      else if (montoRec < total) e.recibido = `El monto recibido no cubre el total (${dinero(total)}).`;
      else if (montoRec > CAJA_MAX) e.recibido = `Ese monto es demasiado grande — máximo ${dinero(CAJA_MAX)}.`;
    }
    if (metodo === 'mixto') {
      if (efectivoMixto === '' || !Number.isFinite(ef) || ef <= 0) e.efectivoMixto = 'Ingresa cuánto paga en efectivo.';
      else if (mixtoCubreTodo) e.efectivoMixto = 'Ya cubre todo — usa el método «Efectivo» en vez de mixto.';
    }
    if (enviar) {
      const m = correo(email);
      if (m) e.email = m;
    }
    return e;
  };

  const confirmar = async (ev) => {
    ev?.preventDefault();
    if (busy) return;
    const e = validar();
    setErrors(e);
    if (Object.keys(e).length) return;
    let body;
    let info;
    if (metodo === 'efectivo') {
      body = { metodoId: METODO_ID.efectivo, monto: round2(montoRec), cambio: round2(montoRec - total) };
      info = { metodoTexto: textoMetodo('efectivo'), recibido: round2(montoRec), cambio: round2(montoRec - total) };
    } else if (metodo === 'transferencia') {
      body = { metodoId: METODO_ID.transferencia, monto: total, cambio: 0 };
      info = { metodoTexto: textoMetodo('transferencia') };
    } else {
      const efe = round2(ef);
      const tra = round2(total - efe);
      body = { pagos: [{ metodo_id: METODO_ID.efectivo, monto: efe, cambio: 0 }, { metodo_id: METODO_ID.transferencia, monto: tra, cambio: 0 }] };
      info = { metodoTexto: textoMetodo('mixto', { efectivo: efe, transferencia: tra }) };
    }
    const mail = enviar ? email.trim() : null;
    if (mail) body.email = mail;
    setBusy(true);
    setError(null);
    try {
      await onCobrar(body, { ...info, email: mail });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title={titulo}
      size="modal-cobro"
      description={descripcion ?? (pedido ? textoMesa(pedido) : undefined)}
      closeOnBackdrop={false}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" form={formId} className="btn btn-primary" disabled={busy || (metodo === 'mixto' && mixtoCubreTodo)}>
            {busy && <Spinner />} {busy ? 'Procesando…' : `Cobrar ${dinero(total)}`}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={confirmar} noValidate className="stack">
        <div className="pago-total"><span>Total a cobrar:</span><strong>{dinero(total)}</strong></div>
        {error && <Alert tone="danger">{error}</Alert>}
        <Segmented label="Método de pago" options={METODOS} value={metodo} onChange={(v) => { setMetodo(v); setErrors({}); }} />

        {metodo === 'efectivo' && (
          <>
            <Field label="Monto recibido" required error={errors.recibido}>
              {(p) => (
                <div className="pago-monto">
                <span className="pago-monto__signo" aria-hidden="true">$</span>
                <input
                  {...p}
                  className="input pago-monto__input"
                  inputMode="decimal"
                  autoComplete="off"
                  data-autofocus
                  placeholder={total.toFixed(2)}
                  value={recibido}
                  onChange={(e) => setRecibido(mascaraNumero(e.target.value, { enteros: 4 }))}
                />
                </div>
              )}
            </Field>
            <div className="pago-billetes" role="group" aria-label="Montos rápidos">
              <button type="button" className={`pago-billete exacto${montoRec === total ? ' on' : ''}`} aria-pressed={montoRec === total} onClick={() => setRecibido(total.toFixed(2))}>
                <CheckCircle2 size={16} aria-hidden="true" /> Exacto
              </button>
              {billetes.map((b) => (
                <button
                  key={b}
                  type="button"
                  className={`pago-billete${montoRec === b ? ' on' : ''}`}
                  aria-pressed={montoRec === b}
                  disabled={b < total}
                  title={b < total ? 'No alcanza para el total' : undefined}
                  onClick={() => setRecibido(b.toFixed(2))}
                >
                  <Banknote size={16} aria-hidden="true" /> {dinero(b)}
                </button>
              ))}
            </div>
            {/* Cambio a entregar: tarjeta grande (verde) o lo que falta (rojo) */}
            <div aria-live="polite" className={`pago-vuelto ${cambio == null ? '' : cambio >= 0 ? 'ok' : 'mal'}`}>
              <span className="pago-vuelto__lbl">{cambio != null && cambio < 0 ? 'Faltan' : 'Cambio a entregar'}</span>
              <strong className="pago-vuelto__val">{cambio == null ? '—' : dinero(Math.abs(cambio))}</strong>
            </div>
          </>
        )}

        {metodo === 'transferencia' && (
          <div className="pago-transf">
            <div className="pago-transf__head">
              <span className="pago-parte__ico" aria-hidden="true"><Landmark size={24} /></span>
              <div>
                <span className="pago-transf__lbl">Transferencia bancaria</span>
                <strong className="pago-transf__monto">{dinero(total)}</strong>
              </div>
            </div>
            <ol className="pago-transf__pasos">
              <li><Smartphone size={16} aria-hidden="true" /> <span>Pide al cliente el comprobante de la transferencia.</span></li>
              <li><ShieldCheck size={16} aria-hidden="true" /> <span>Verifica que llegaron <strong>{dinero(total)}</strong> a la cuenta del negocio antes de cobrar.</span></li>
            </ol>
          </div>
        )}

        {metodo === 'mixto' && (
          <>
            <Field label="Paga en efectivo" required hint="La transferencia se calcula sola." error={errors.efectivoMixto}>
              {(p) => (
                <input
                  {...p}
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  data-autofocus
                  placeholder="0.00"
                  value={efectivoMixto}
                  onChange={(e) => setEfectivoMixto(mascaraNumero(e.target.value, { enteros: 4 }))}
                />
              )}
            </Field>
            {/* Cuánto va por cada medio, en dos tarjetas con su ícono y la proporción del total */}
            {(() => {
              const efV = efectivoMixto === '' ? 0 : Math.max(0, Math.min(ef, total));
              const trV = transferenciaMixto ?? total;
              const pct = total > 0 ? Math.round((efV / total) * 100) : 0;
              return (
                <div className="pago-mixto" aria-live="polite">
                  <dl className="pago-mixto__partes">
                    <div className="pago-parte pago-parte--efectivo">
                      <span className="pago-parte__ico" aria-hidden="true"><Banknote size={22} /></span>
                      <dt>Efectivo</dt>
                      <dd>{dinero(efectivoMixto === '' ? 0 : ef)}</dd>
                    </div>
                    <div className="pago-parte pago-parte--transf">
                      <span className="pago-parte__ico" aria-hidden="true"><Landmark size={22} /></span>
                      <dt>Transferencia</dt>
                      <dd>{dinero(trV)}</dd>
                    </div>
                  </dl>
                  <div className="pago-mixto__barra" aria-hidden="true">
                    <span className="ef" style={{ width: `${pct}%` }} />
                    <span className="tr" style={{ width: `${100 - pct}%` }} />
                  </div>
                </div>
              );
            })()}
            {efectivoMixto !== '' && !mixtoCubreTodo && ef > 0 && (
              <p className="pago-listo"><CheckCircle2 size={18} aria-hidden="true" /> Listo para cobrar</p>
            )}
          </>
        )}

        <Switch
          checked={enviar}
          onChange={setEnviar}
          label={emailCliente ? `Enviar Nota de Venta a ${emailCliente}` : 'Enviar Nota de Venta por correo'}
        />
        {enviar && (
          <Field label="Correo del cliente" required error={errors.email}>
            {(p) => <input {...p} type="email" className="input" autoComplete="off" value={email} onChange={(e) => setEmail(mascaraCorreo(e.target.value))} placeholder="nombre@correo.com" />}
          </Field>
        )}
      </form>
    </Modal>
  );
}

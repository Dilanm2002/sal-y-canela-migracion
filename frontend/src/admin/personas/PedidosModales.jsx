import { useRef, useState } from 'react';
import { Ban, Send } from 'lucide-react';
import { Pedidos, descartarClaveIdem, newIdempotencyKey } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, nombrePedido, textoMesa } from '../../utils/format';
import { LIMITES, correo, mascaraCorreo } from '../../utils/validation';
import { construirNotaVentaHtml } from '../../utils/notaVenta';

/** Anular un pedido activo: motivo opcional, repone stock (Idempotency-Key obligatoria). */
export function ModalAnular({ pedido, onClose, onDone }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const idem = useRef(null);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    idem.current ??= newIdempotencyKey();
    try {
      await Pedidos.anular(pedido.ped_id, motivo.trim() || undefined, idem.current);
      idem.current = null;
      toast('Pedido anulado. El stock se repuso.', 'success');
      onDone();
    } catch (e2) {
      if (descartarClaveIdem(e2)) idem.current = null;
      setError(e2.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Anular pedido"
      description={`Se anulará el pedido de ${textoMesa(pedido)} (${nombrePedido(pedido)}) por ${dinero(pedido.ped_total)} y se repondrá el stock.`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-danger" form="anular-form" disabled={saving}>
            {saving ? <Spinner /> : <Ban size={16} aria-hidden="true" />} Anular pedido
          </button>
        </>
      }
    >
      <form id="anular-form" onSubmit={submit} className="stack" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Motivo de la anulación" hint={`Opcional · hasta ${LIMITES.motivo} caracteres`}>
          {(p) => (
            <textarea {...p} className="textarea" rows={3} maxLength={LIMITES.motivo} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: el cliente se retiró" />
          )}
        </Field>
      </form>
    </Modal>
  );
}

/** Reenviar la Nota de Venta por correo (POST /pedidos/:id/email-receipt). */
export function ModalCorreo({ pedido, onClose }) {
  const toast = useToast();
  const [email, setEmail] = useState(pedido.fact_email || pedido.email_usuario || '');
  const [error, setError] = useState(null);
  const [apiError, setApiError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const err = correo(email);
    setError(err);
    if (err) return;
    setSaving(true);
    setApiError(null);
    try {
      const { html, numNota } = construirNotaVentaHtml(pedido);
      await Pedidos.enviarNota(pedido.ped_id, { email: email.trim(), html, numNota });
      toast(`Nota de venta enviada a ${email.trim()}`, 'success');
      onClose();
    } catch (e2) {
      if (e2.fieldErrors?.email) setError(e2.fieldErrors.email);
      setApiError(e2.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Enviar Nota de Venta"
      description={`${textoMesa(pedido)} · ${nombrePedido(pedido)} · ${dinero(pedido.ped_total)}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="correo-nota-form" disabled={saving}>
            {saving ? <Spinner /> : <Send size={16} aria-hidden="true" />} Enviar
          </button>
        </>
      }
    >
      <form id="correo-nota-form" onSubmit={submit} className="stack" noValidate>
        {apiError && <Alert tone="danger">{apiError}</Alert>}
        <Field label="Correo del cliente" required error={error}>
          {(p) => (
            <input
              {...p}
              type="email"
              className="input"
              inputMode="email"
              autoComplete="email"
              maxLength={LIMITES.correo}
              value={email}
              onChange={(e) => { setEmail(mascaraCorreo(e.target.value)); if (error) setError(null); }}
              placeholder="cliente@gmail.com"
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

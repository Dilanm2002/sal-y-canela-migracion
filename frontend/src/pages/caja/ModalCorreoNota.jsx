import { useState } from 'react';
import { Pedidos } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { textoMetodoPago } from '../../utils/format';
import { correo, mascaraCorreo } from '../../utils/validation';
import { construirNotaVentaHtml } from '../../utils/notaVenta';

/** Envía la Nota de Venta de un pedido cobrado por correo (05 §7.4, POST /pedidos/:id/email-receipt). */
export async function enviarNotaPorCorreo(pedido, factNumero, metodoTexto, fechaCobro, email) {
  const { html, numNota } = construirNotaVentaHtml(pedido, factNumero, metodoTexto, fechaCobro);
  await Pedidos.enviarNota(pedido.ped_id, { email, html, numNota });
  return numNota;
}

/** Modal «Enviar Nota de Venta» precargado con fact_email o el correo de la cuenta del cliente. */
export default function ModalCorreoNota({ pedido, onClose }) {
  const toast = useToast();
  const [email, setEmail] = useState(pedido.fact_email || pedido.email_usuario || '');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const enviar = async (ev) => {
    ev?.preventDefault();
    const m = correo(email);
    if (m) return setErr({ email: m });
    setBusy(true);
    setErr(null);
    try {
      await enviarNotaPorCorreo(pedido, pedido.fact_numero, textoMetodoPago(pedido.pagos), pedido.ped_cobrado_en, email.trim());
      toast(`Nota de venta enviada a ${email.trim()}`, 'success');
      onClose();
    } catch (e) {
      setErr({ ...e.fieldErrors, api: e.message });
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="Enviar Nota de Venta"
      description={pedido.fact_numero ? `Factura ${pedido.fact_numero}` : undefined}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" form="form-correo-nota" className="btn btn-primary" disabled={busy}>
            {busy && <Spinner />} Enviar
          </button>
        </>
      }
    >
      <form id="form-correo-nota" onSubmit={enviar} noValidate className="stack">
        {err?.api && <Alert tone="danger">{err.api}</Alert>}
        <Field label="Correo del cliente" required error={err?.email}>
          {(p) => <input {...p} type="email" className="input" autoComplete="off" value={email} onChange={(e) => setEmail(mascaraCorreo(e.target.value))} placeholder="nombre@correo.com" />}
        </Field>
      </form>
    </Modal>
  );
}

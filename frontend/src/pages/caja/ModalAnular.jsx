import { useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Pedidos, descartarClaveIdem, newIdempotencyKey } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, nombrePedido, textoMesa } from '../../utils/format';
import { LIMITES } from '../../utils/validation';

/** Anular un pedido con motivo opcional (05 §7.1). Repone el stock. Idempotency-Key obligatoria. */
export default function ModalAnular({ pedido, onClose, onDone }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const idem = useRef(null);

  const anular = async () => {
    setBusy(true);
    setError(null);
    idem.current ??= newIdempotencyKey();
    try {
      await Pedidos.anular(pedido.ped_id, motivo.trim() || undefined, idem.current);
      idem.current = null;
      toast(`Pedido de ${textoMesa(pedido)} anulado y stock repuesto`, 'success');
      onDone?.();
    } catch (e) {
      if (descartarClaveIdem(e)) idem.current = null;
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="¿Anular pedido?"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="button" className="btn btn-danger" onClick={anular} disabled={busy}>
            {busy && <Spinner />} Sí, anular
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <AlertTriangle size={24} color="var(--danger)" style={{ flexShrink: 0 }} aria-hidden="true" />
          <p style={{ margin: 0 }}>
            Se anulará el pedido de <strong>{textoMesa(pedido)}</strong> ({nombrePedido(pedido)}) por <strong>{dinero(pedido.ped_total)}</strong> y se repondrá el stock. Esta acción no se puede deshacer.
          </p>
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Motivo (opcional)" hint={`${motivo.length}/${LIMITES.motivo}`}>
          {(p) => <textarea {...p} className="textarea" rows={3} maxLength={LIMITES.motivo} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. el cliente se fue sin consumir" />}
        </Field>
      </div>
    </Modal>
  );
}

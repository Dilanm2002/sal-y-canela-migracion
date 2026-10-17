import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban } from 'lucide-react';
import { Pedidos, descartarClaveIdem, newIdempotencyKey } from '../../api/client';
import { Alert, Spinner, useFocusTrap } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, nombrePedido, textoMesa } from '../../utils/format';
import { LIMITES } from '../../utils/validation';

/**
 * Anular un pedido con motivo opcional (05 §7.1). Repone el stock. Idempotency-Key obligatoria.
 * Ventana centrada como el estático (ícono, pregunta, mesa y monto resaltados, motivo y «Sí, anular»).
 */
export default function ModalAnular({ pedido, onClose, onDone }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const idem = useRef(null);
  const ref = useRef(null);
  const titleId = useId();
  const motivoId = useId();
  const cerrar = () => { if (!busy) onClose(); };
  useFocusTrap(ref, true, cerrar);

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

  return createPortal(
    <div className="modal-backdrop confirm-c-backdrop" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div ref={ref} className="confirm-c confirm-c--anular" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="confirm-c__icono confirm-c__icono--svg" aria-hidden="true"><Ban size={34} strokeWidth={2.2} /></div>
        <h2 id={titleId} className="confirm-c__titulo">¿Anular pedido?</h2>
        <p className="confirm-c__texto">
          Se anulará el pedido de <strong>{textoMesa(pedido)}</strong> ({nombrePedido(pedido)}) por <strong>{dinero(pedido.ped_total)}</strong> y se repondrá el stock. Esta acción no se puede deshacer.
        </p>
        {error && <Alert tone="danger">{error}</Alert>}
        <label htmlFor={motivoId} className="sr-only">Motivo de la anulación (opcional)</label>
        <textarea
          id={motivoId}
          className="textarea confirm-c__motivo"
          rows={3}
          maxLength={LIMITES.motivo}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Motivo (opcional)"
          data-autofocus
        />
        <div className="confirm-c__acciones">
          <button type="button" className="confirm-c__cancelar" onClick={cerrar} disabled={busy}>Cancelar</button>
          <button type="button" className="confirm-c__ok peligro" onClick={anular} disabled={busy}>
            {busy && <Spinner />} Sí, anular
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

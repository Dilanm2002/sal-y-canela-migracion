import { useState } from 'react';
import { Pedidos } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { MESAS_FISICAS } from '../../utils/negocio';
import { Alert, Modal, Spinner } from '../ui';

/**
 * Cambiar el número de mesa de un pedido pendiente (05 §4.3). Las mesas con otro pedido
 * pendiente se muestran ocupadas y no se pueden elegir (la API también lo valida).
 */
export default function ModalCambiarMesa({ pedido, ocupadas = [], onClose, onDone }) {
  const toast = useToast();
  const actual = pedido.mes_numero;
  const [mesa, setMesa] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const guardar = async () => {
    if (!mesa) return setError('Elige la mesa nueva.');
    setBusy(true);
    setError(null);
    try {
      await Pedidos.cambiarMesa(pedido.ped_id, mesa);
      toast(`Pedido movido de la Mesa ${actual} a la Mesa ${mesa}`, 'success');
      onDone?.(mesa);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Cambiar número de mesa"
      description={`Ahora está en la Mesa ${actual}.`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={busy || !mesa}>
            {busy && <Spinner />} {mesa ? `Mover a la Mesa ${mesa}` : 'Mover'}
          </button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <span className="label" id="cambiar-mesa-lbl">Mesa nueva</span>
      <div className="mesa-grid" role="group" aria-labelledby="cambiar-mesa-lbl" style={{ marginTop: 6 }}>
        {Array.from({ length: MESAS_FISICAS }, (_, k) => k + 1).map((n) => {
          const ocupada = n !== actual && ocupadas.includes(n);
          return (
            <button
              key={n}
              type="button"
              aria-pressed={mesa === n}
              className={ocupada || n === actual ? 'ocupada' : ''}
              disabled={ocupada || n === actual}
              onClick={() => setMesa(n)}
              aria-label={`Mesa ${n}${n === actual ? ' (actual)' : ocupada ? ' (ocupada)' : ''}`}
            >
              {n}
            </button>
          );
        })}
      </div>
      <p className="hint" style={{ marginTop: 8 }}>Las mesas resaltadas ya tienen un pedido activo.</p>
    </Modal>
  );
}

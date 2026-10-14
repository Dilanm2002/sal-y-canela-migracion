import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Pedidos } from '../../api/client';
import { DetalleLinea } from '../../components/CartDrawer';
import { Alert, Modal, Qty, Spinner } from '../../components/ui';
import { itemADto, mismasLineas, subtotalLinea, totalLineas } from '../../components/staff/pedidoUtils';
import { useToast } from '../../context/ToastContext';
import { dinero, num, textoMesa } from '../../utils/format';

/**
 * Editar los ítems de un pedido pendiente desde Caja: cantidades y quitar líneas
 * (PUT /pedidos/:id/items con la lista completa, 03 §17.8). Para agregar platos se usa la vista de Mesero.
 */
export default function ModalEditarItems({ pedido, onClose, onDone }) {
  const toast = useToast();
  const original = pedido.items ?? [];
  const [lineas, setLineas] = useState(() => original.map((i) => ({ ...i })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const cambios = !mismasLineas(original, lineas);

  const guardar = async () => {
    if (!lineas.length) {
      setError('Un pedido no puede quedar sin ítems. Si ya no se va a servir, anúlalo.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await Pedidos.editarItems(pedido.ped_id, lineas.map(itemADto));
      toast(`Pedido de ${textoMesa(pedido)} actualizado`, 'success');
      onDone?.();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="Editar pedido"
      description={`${textoMesa(pedido)} · nuevo total ${dinero(totalLineas(lineas))}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={guardar} disabled={busy || !cambios}>
            {busy && <Spinner />} Guardar cambios
          </button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {!lineas.length && <p className="muted">No quedan ítems.</p>}
      {lineas.map((l, idx) => (
        <div key={l.detped_id ?? idx} className="dividir-fila">
          <div>
            <div className="staff-linea-nombre">{l.plat_nombre}</div>
            <div className="muted small">{dinero(l.precio_unit)} c/u · {dinero(subtotalLinea(l))}</div>
            <DetalleLinea exclusiones={l.exclusiones} opciones={l.opciones} paraLlevar={l.para_llevar} pedidoParaLlevar={!!pedido.es_para_llevar} />
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <Qty
              value={num(l.cantidad)}
              min={1}
              max={99}
              label={l.plat_nombre}
              onChange={(n) => setLineas((ls) => ls.map((x, k) => (k === idx ? { ...x, cantidad: n } : x)))}
            />
            <button type="button" className="icon-btn sm" onClick={() => setLineas((ls) => ls.filter((_, k) => k !== idx))} aria-label={`Quitar ${l.plat_nombre}`} data-tip="Quitar">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
      <p className="hint" style={{ marginTop: 10 }}>Al guardar, el pedido vuelve a cocina como no despachado y el stock se ajusta.</p>
    </Modal>
  );
}

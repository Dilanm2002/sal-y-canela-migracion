import { CheckCircle2, FileText, Printer } from 'lucide-react';
import { Modal } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero } from '../../utils/format';
import { construirNotaVentaHtml, construirReciboHtml, imprimirHtml, numeroNota } from '../../utils/notaVenta';

/**
 * Después de cobrar (vista-cajero L1409-1430): cambio a entregar, «Imprimir recibo» y «Nota de Venta».
 * cobro: { pedido, factNumero, cobradoEn, metodoTexto, recibido?, cambio? }
 */
export default function ModalPostCobro({ cobro, onClose }) {
  const toast = useToast();
  const { pedido, factNumero, cobradoEn, metodoTexto, recibido, cambio } = cobro;
  const bloqueada = () => toast('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes.', 'error');

  const recibo = () => {
    if (!imprimirHtml(construirReciboHtml(pedido, factNumero, metodoTexto, { recibido, cambio }, cobradoEn), { width: 380, height: 650 })) bloqueada();
  };
  const nota = () => {
    if (!imprimirHtml(construirNotaVentaHtml(pedido, factNumero, metodoTexto, cobradoEn).html)) bloqueada();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Pedido cobrado"
      description={factNumero ? `${factNumero} · ${numeroNota(factNumero)}` : undefined}
      footer={
        <>
          <button type="button" className="btn" onClick={recibo}><Printer size={16} aria-hidden="true" /> Imprimir recibo</button>
          <button type="button" className="btn" onClick={nota}><FileText size={16} aria-hidden="true" /> Nota de Venta</button>
          <button type="button" className="btn btn-primary" onClick={onClose} data-autofocus>Listo</button>
        </>
      }
    >
      <div className="pago-total">
        <CheckCircle2 size={40} color="var(--success)" aria-hidden="true" />
        <span>Total cobrado</span>
        <strong>{dinero(pedido.ped_total)}</strong>
        <p className="muted small" style={{ margin: '4px 0 0' }}>{metodoTexto}</p>
      </div>
      {cambio != null && recibido != null && (
        <div className="pago-desglose">
          <dt>Recibido</dt><dd>{dinero(recibido)}</dd>
          <dt>Cambio a entregar</dt><dd className="pago-cambio ok">{dinero(cambio)}</dd>
        </div>
      )}
    </Modal>
  );
}

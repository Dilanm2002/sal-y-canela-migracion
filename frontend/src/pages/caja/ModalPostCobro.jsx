import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, Check, FileText, Landmark, Printer, Split, X } from 'lucide-react';
import { useFocusTrap } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, num, textoMesa } from '../../utils/format';
import { construirNotaVentaHtml, construirReciboHtml, imprimirHtml, numeroNota } from '../../utils/notaVenta';

/** Ícono del método cobrado (texto de textoMetodoPago: «Efectivo», «Transferencia», «Mixto (…)»). */
const iconoMetodo = (t = '') => (/^mixto/i.test(t) ? Split : /transfer/i.test(t) ? Landmark : Banknote);

/**
 * Después de cobrar (vista-cajero L1409-1430). Ventana centrada de éxito: lo primero que ve el cajero
 * es si hay cambio que entregar (en grande); luego los documentos (recibo / nota de venta) y «Listo».
 * cobro: { pedido, factNumero, cobradoEn, metodoTexto, recibido?, cambio? }
 */
export default function ModalPostCobro({ cobro, onClose }) {
  const toast = useToast();
  const ref = useRef(null);
  const titleId = useId();
  useFocusTrap(ref, true, onClose);
  const { pedido, factNumero, cobradoEn, metodoTexto, recibido, cambio } = cobro;
  const bloqueada = () => toast('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes.', 'error');

  const recibo = () => {
    if (!imprimirHtml(construirReciboHtml(pedido, factNumero, metodoTexto, { recibido, cambio }, cobradoEn), { width: 380, height: 650 })) bloqueada();
  };
  const nota = () => {
    if (!imprimirHtml(construirNotaVentaHtml(pedido, factNumero, metodoTexto, cobradoEn).html)) bloqueada();
  };

  const MetodoIcono = iconoMetodo(metodoTexto);
  const conEfectivo = cambio != null && recibido != null;
  const hayCambio = conEfectivo && num(cambio) > 0.004;
  const cliente = pedido.cliente_nombre || pedido.nombre_mostrar;

  return createPortal(
    <div className="modal-backdrop confirm-c-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="postcobro" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" className="postcobro__cerrar" onClick={onClose} aria-label="Cerrar"><X size={18} aria-hidden="true" /></button>

        <div className="postcobro__ok" aria-hidden="true"><Check size={34} strokeWidth={3} /></div>
        <h2 id={titleId} className="postcobro__titulo">¡Pedido cobrado!</h2>
        <p className="postcobro__quien">
          {textoMesa(pedido)}{cliente ? ` · ${cliente}` : ''}
        </p>

        <div className="postcobro__total">
          <span>Total cobrado</span>
          <strong>{dinero(pedido.ped_total)}</strong>
          <span className="postcobro__metodo"><MetodoIcono size={15} aria-hidden="true" /> {metodoTexto}</span>
        </div>

        {/* Lo que el cajero tiene que hacer ahora: entregar el cambio */}
        {conEfectivo && (
          <div className={`postcobro__cambio${hayCambio ? ' hay' : ''}`} aria-live="polite">
            <div>
              <span className="postcobro__cambio-lbl">{hayCambio ? 'Entrega de cambio' : 'Pago exacto'}</span>
              <span className="postcobro__cambio-sub">Recibido {dinero(recibido)}</span>
            </div>
            <strong>{hayCambio ? dinero(cambio) : 'Sin cambio'}</strong>
          </div>
        )}

        <div className="postcobro__docs" role="group" aria-label="Documentos del cobro">
          <button type="button" className="postcobro__doc" onClick={recibo}>
            <span className="postcobro__doc-ico" aria-hidden="true"><Printer size={18} /></span>
            <span><strong>Imprimir recibo</strong><span>Ticket para el cliente</span></span>
          </button>
          <button type="button" className="postcobro__doc" onClick={nota}>
            <span className="postcobro__doc-ico" aria-hidden="true"><FileText size={18} /></span>
            <span><strong>Nota de Venta</strong><span>{factNumero ? numeroNota(factNumero) : 'Documento del cobro'}</span></span>
          </button>
        </div>

        <button type="button" className="postcobro__listo" onClick={onClose} data-autofocus>Listo</button>
        {factNumero && <p className="postcobro__fact">{factNumero}</p>}
      </div>
    </div>,
    document.body,
  );
}

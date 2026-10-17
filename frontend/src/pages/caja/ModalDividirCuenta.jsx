import { useState } from 'react';
import { ArrowRight, Check, Scissors } from 'lucide-react';
import { DetalleLinea } from '../../components/CartDrawer';
import { Modal, Qty } from '../../components/ui';
import { dinero, num, round2, textoMesa } from '../../utils/format';

/**
 * Dividir cuenta (05 §7.3): cuántas unidades de cada línea se cobran ahora.
 * Confirmar NO divide todavía: entrega la selección al modal de pago, que divide y cobra
 * solo cuando el cajero pulsa «Cobrar» (cancelar no deja rastro).
 *
 * onContinuar({ seleccion: [{ detpedId, cantidad }], subtotal, items })
 */
export default function ModalDividirCuenta({ pedido, onClose, onContinuar }) {
  const items = pedido.items ?? [];
  const total = num(pedido.ped_total);
  const [cant, setCant] = useState(() => Object.fromEntries(items.map((i) => [i.detped_id, 0])));
  const subtotal = round2(items.reduce((s, i) => s + num(i.precio_unit) * (cant[i.detped_id] ?? 0), 0));
  const resto = round2(total - subtotal);
  const todo = subtotal >= total - 0.001;
  const invalido = subtotal <= 0 || todo;
  const pct = total > 0 ? Math.min(100, Math.round((subtotal / total) * 100)) : 0;
  const elegir = (i, n) => setCant((c) => ({ ...c, [i.detped_id]: Math.max(0, Math.min(num(i.cantidad), n)) }));

  const continuar = () => {
    const sel = items.filter((i) => (cant[i.detped_id] ?? 0) > 0);
    onContinuar({
      seleccion: sel.map((i) => ({ detpedId: i.detped_id, cantidad: cant[i.detped_id] })),
      subtotal,
      items: sel.map((i) => ({ ...i, cantidad: cant[i.detped_id], subtotal: round2(num(i.precio_unit) * cant[i.detped_id]) })),
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Dividir Cuenta"
      description={`${textoMesa(pedido)} · toca lo que paga esta persona`}
      size="modal-lg modal-cobro modal-dividir"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={continuar} disabled={invalido}>
            Cobrar {dinero(subtotal)} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </>
      }
    >
      <ul className="div-lista" aria-label="Platos del pedido">
        {items.map((i) => {
          const n = cant[i.detped_id] ?? 0;
          const max = num(i.cantidad);
          const completo = n > 0 && n >= max;
          return (
            <li key={i.detped_id} className={`div-item${n > 0 ? ' on' : ''}`}>
              <button
                type="button"
                className="div-item__toque"
                onClick={() => elegir(i, completo ? 0 : max)}
                aria-pressed={completo}
                aria-label={`${completo ? 'Quitar' : 'Cobrar todo'}: ${i.plat_nombre}`}
              >
                <span className="div-item__check" aria-hidden="true">{n > 0 && <Check size={14} strokeWidth={3} />}</span>
              </button>
              <div className="div-item__info">
                <strong>{i.plat_nombre}</strong>
                <span>{dinero(i.precio_unit)} c/u · {max} {max === 1 ? 'unidad' : 'unidades'}</span>
                <DetalleLinea exclusiones={i.exclusiones} opciones={i.opciones} paraLlevar={i.para_llevar} pedidoParaLlevar={!!pedido.es_para_llevar} />
              </div>
              <div className="div-item__ctrl">
                <Qty value={n} min={0} max={max} label={i.plat_nombre} onChange={(v) => elegir(i, v)} />
                <span className="div-item__sub">{n > 0 ? dinero(num(i.precio_unit) * n) : '—'}</span>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Cómo queda la cuenta: lo que se cobra ahora y lo que sigue pendiente */}
      <div className="div-resumen" aria-live="polite">
        <div className="div-resumen__fila">
          <div className="div-resumen__parte ahora">
            <span className="div-resumen__ico" aria-hidden="true"><Scissors size={18} /></span>
            <span><span className="div-resumen__lbl">Se cobra ahora</span><strong>{dinero(subtotal)}</strong></span>
          </div>
          <div className="div-resumen__parte queda">
            <span><span className="div-resumen__lbl">Queda en la cuenta</span><strong>{dinero(Math.max(0, resto))}</strong></span>
          </div>
        </div>
        <div className="div-resumen__barra" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      </div>
      {todo && <p className="div-aviso">Seleccionaste todo el pedido: para cobrarlo completo usa «Cobrar» directamente.</p>}
      {subtotal <= 0 && <p className="div-ayuda">Toca un plato para cobrarlo entero, o usa − / + para cobrar solo algunas unidades.</p>}
    </Modal>
  );
}

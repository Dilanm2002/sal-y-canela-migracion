import { useState } from 'react';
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
      title="Dividir cuenta"
      description={`${textoMesa(pedido)} · elige lo que se cobra ahora.`}
      size="modal-lg"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={continuar} disabled={invalido}>
            Cobrar {dinero(subtotal)}
          </button>
        </>
      }
    >
      <div>
        {items.map((i) => (
          <div key={i.detped_id} className="dividir-fila">
            <div>
              <div className="staff-linea-nombre">{i.plat_nombre}</div>
              <div className="muted small">{dinero(i.precio_unit)} c/u · {i.cantidad} en total</div>
              <DetalleLinea exclusiones={i.exclusiones} opciones={i.opciones} paraLlevar={i.para_llevar} pedidoParaLlevar={!!pedido.es_para_llevar} />
            </div>
            <Qty
              value={cant[i.detped_id] ?? 0}
              min={0}
              max={num(i.cantidad)}
              label={i.plat_nombre}
              onChange={(n) => setCant((c) => ({ ...c, [i.detped_id]: Math.max(0, Math.min(num(i.cantidad), n)) }))}
            />
          </div>
        ))}
      </div>
      <div className="dividir-resumen" aria-live="polite">
        <div className="staff-kpi"><span className="staff-kpi-val money">{dinero(subtotal)}</span><span className="staff-kpi-lbl">Se cobra ahora</span></div>
        <div className="staff-kpi"><span className="staff-kpi-val">{dinero(Math.max(0, resto))}</span><span className="staff-kpi-lbl">Queda en la cuenta</span></div>
      </div>
      {todo && <p className="hint" style={{ marginTop: 8 }}>Seleccionaste todo el pedido: para cobrarlo completo usa «Cobrar» directamente.</p>}
    </Modal>
  );
}

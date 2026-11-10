import { useId, useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { dinero, num } from '../../utils/format';
import { CATEGORIA_ALMUERZOS, DESCUENTO_SOPA_ALMUERZO, RECARGO_PARA_LLEVAR, esSopa, precioLinea } from '../../utils/reglas-pedido';
import { Modal } from '../ui';

/**
 * Elegir exclusiones («sin …») y opciones de un plato antes de agregarlo o al editar una línea
 * (popover del mesero, vista-menu L141-183). Precio en vivo con la regla del segundo (05 §2.1).
 * Se monta solo cuando está abierto, así el estado inicial sale de `inicial`.
 *
 * onConfirm({ exclusiones: [{ id, nombre }], opciones: [{ grupo_id, grupo_nombre, opcion_id, opcion_nombre }], paraLlevar })
 */
export default function ModalOpcionesPlato({ plato, inicial, onClose, onConfirm, confirmText = 'Agregar', mostrarParaLlevar = true, pedidoParaLlevar = false }) {
  const uid = useId();
  const ingredientes = plato.plat_permite_excluir ? (plato.ingredientes ?? []) : [];
  const grupos = plato.grupos_opciones ?? [];
  const [excluidos, setExcluidos] = useState(() => new Set((inicial?.exclusiones ?? []).map((e) => e.id)));
  const [elegidas, setElegidas] = useState(() => {
    const previas = Object.fromEntries((inicial?.opciones ?? []).map((o) => [o.grupo_id ?? o.grupo_nombre, o.opcion_id ?? o.opcion_nombre]));
    return Object.fromEntries(grupos.map((g) => [g.grupo_id, previas[g.grupo_id] ?? previas[g.grupo_nombre] ?? g.opciones?.[0]?.opcion_id]));
  });
  const [paraLlevar, setParaLlevar] = useState(!!inicial?.paraLlevar);

  const exclusiones = ingredientes.filter((i) => excluidos.has(i.ing_id)).map((i) => ({ id: i.ing_id, nombre: i.ing_nombre, descuento: num(i.pi_descuento) }));
  const opciones = grupos
    .map((g) => {
      const op = (g.opciones ?? []).find((o) => o.opcion_id === elegidas[g.grupo_id]);
      return op ? { grupo_id: g.grupo_id, grupo_nombre: g.grupo_nombre, opcion_id: op.opcion_id, opcion_nombre: op.opcion_nombre } : null;
    })
    .filter(Boolean);
  // Con el envase si es un almuerzo para llevar (esta línea o todo el pedido)
  const precio = precioLinea({ precio: num(plato.plat_precio), categoria: plato.cat_nombre, ingredientes: plato.ingredientes }, exclusiones, (mostrarParaLlevar && paraLlevar) || pedidoParaLlevar);
  const esAlmuerzo = plato.cat_nombre === CATEGORIA_ALMUERZOS;

  const toggle = (id) =>
    setExcluidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal
      open
      onClose={onClose}
      title={plato.plat_nombre}
      size="modal-opciones"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={() => onConfirm({ exclusiones, opciones, paraLlevar })}>
            {confirmText} · {dinero(precio)}
          </button>
        </>
      }
    >
      <div className="opc">
        {grupos.map((g, gi) => (
          <fieldset key={g.grupo_id} className="opc-sec opc-sec--card">
            <legend className="sr-only">{g.grupo_nombre}</legend>
            <div className="opc-sec__head" aria-hidden="true">
              <span className="opc-sec__num">{gi + 1}</span>
              <span className="opc-sec__nombre">{g.grupo_nombre}</span>
              <span className="opc-sec__regla">Elige 1</span>
            </div>
            {/* Opciones excluyentes como pastillas: se ve de un vistazo cuál está elegida */}
            <div className="opc-pills">
              {(g.opciones ?? []).map((o) => (
                <label key={o.opcion_id} className="opc-pill">
                  <input
                    type="radio"
                    className="sr-only"
                    name={`${uid}-${g.grupo_id}`}
                    checked={elegidas[g.grupo_id] === o.opcion_id}
                    onChange={() => setElegidas((x) => ({ ...x, [g.grupo_id]: o.opcion_id }))}
                  />
                  <span>{o.opcion_nombre}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        {ingredientes.length > 0 && (
          <fieldset className="opc-sec opc-sec--card">
            <legend className="sr-only">Ingredientes</legend>
            <div className="opc-sec__head" aria-hidden="true">
              <span className="opc-sec__num">{grupos.length + 1}</span>
              <span className="opc-sec__nombre">Ingredientes</span>
              {exclusiones.length > 0
                ? <span className="opc-sec__cuenta">{exclusiones.length} sin incluir</span>
                : <span className="opc-sec__regla opc-sec__regla--opc">Opcional</span>}
            </div>
            <p className="opc-sec__ayuda">Toca lo que el cliente <strong>no</strong> quiere.</p>
            <div className="opc-ings">
              {ingredientes.map((i) => {
                const incluido = !excluidos.has(i.ing_id);
                const sopa = esAlmuerzo && esSopa(i.ing_nombre);
                return (
                  <label key={i.ing_id} className={`opc-ing${incluido ? '' : ' fuera'}`}>
                    <input type="checkbox" className="sr-only" checked={incluido} onChange={() => toggle(i.ing_id)} />
                    <span className="opc-ing__check" aria-hidden="true">{incluido && <Check size={14} strokeWidth={3} />}</span>
                    <span className="opc-ing__nombre">{i.ing_nombre}</span>
                    {!incluido && <span className="opc-ing__sin">Sin</span>}
                    {sopa && <span className="opc-ing__nota">Sin sopa −{dinero(DESCUENTO_SOPA_ALMUERZO)} · Individual</span>}
                    {!sopa && num(i.pi_descuento) > 0 && <span className="opc-ing__nota">Sin {i.ing_nombre.toLowerCase()} −{dinero(num(i.pi_descuento))}</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {mostrarParaLlevar && (
          <label className={`opc-llevar${paraLlevar ? ' on' : ''}`}>
            <input type="checkbox" role="switch" className="sr-only" checked={paraLlevar} onChange={(e) => setParaLlevar(e.target.checked)} />
            <span className="opc-llevar__icono" aria-hidden="true"><ShoppingBag size={20} /></span>
            <span className="opc-llevar__txt">
              <strong>Para llevar</strong>
              <span>{paraLlevar ? `Se empaca para llevar${esAlmuerzo ? ` (+${dinero(RECARGO_PARA_LLEVAR)} de envase)` : ''}` : 'Se sirve en la mesa'}</span>
            </span>
            <span className="opc-llevar__switch" aria-hidden="true" />
          </label>
        )}

        {exclusiones.length > 0 && (
          <p className="opc-resumen" aria-live="polite">
            <strong>Sin:</strong> {exclusiones.map((e) => e.nombre).join(', ')}
          </p>
        )}
      </div>
    </Modal>
  );
}

import { useId, useState } from 'react';
import { dinero, num } from '../../utils/format';
import { CATEGORIA_ALMUERZOS, DESCUENTO_SOPA_ALMUERZO, calcularPrecioConExclusiones, esSopa } from '../../utils/reglas-pedido';
import { Modal, Switch } from '../ui';

/**
 * Elegir exclusiones («sin …») y opciones de un plato antes de agregarlo o al editar una línea
 * (popover del mesero, vista-menu L141-183). Precio en vivo con la regla del segundo (05 §2.1).
 * Se monta solo cuando está abierto, así el estado inicial sale de `inicial`.
 *
 * onConfirm({ exclusiones: [{ id, nombre }], opciones: [{ grupo_id, grupo_nombre, opcion_id, opcion_nombre }], paraLlevar })
 */
export default function ModalOpcionesPlato({ plato, inicial, onClose, onConfirm, confirmText = 'Agregar', mostrarParaLlevar = true }) {
  const uid = useId();
  const ingredientes = plato.plat_permite_excluir ? (plato.ingredientes ?? []) : [];
  const grupos = plato.grupos_opciones ?? [];
  const [excluidos, setExcluidos] = useState(() => new Set((inicial?.exclusiones ?? []).map((e) => e.id)));
  const [elegidas, setElegidas] = useState(() => {
    const previas = Object.fromEntries((inicial?.opciones ?? []).map((o) => [o.grupo_id ?? o.grupo_nombre, o.opcion_id ?? o.opcion_nombre]));
    return Object.fromEntries(grupos.map((g) => [g.grupo_id, previas[g.grupo_id] ?? previas[g.grupo_nombre] ?? g.opciones?.[0]?.opcion_id]));
  });
  const [paraLlevar, setParaLlevar] = useState(!!inicial?.paraLlevar);

  const exclusiones = ingredientes.filter((i) => excluidos.has(i.ing_id)).map((i) => ({ id: i.ing_id, nombre: i.ing_nombre }));
  const opciones = grupos
    .map((g) => {
      const op = (g.opciones ?? []).find((o) => o.opcion_id === elegidas[g.grupo_id]);
      return op ? { grupo_id: g.grupo_id, grupo_nombre: g.grupo_nombre, opcion_id: op.opcion_id, opcion_nombre: op.opcion_nombre } : null;
    })
    .filter(Boolean);
  const precio = calcularPrecioConExclusiones({ precio: num(plato.plat_precio), categoria: plato.cat_nombre }, exclusiones);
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
      description={`Precio: ${dinero(precio)}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={() => onConfirm({ exclusiones, opciones, paraLlevar })}>
            {confirmText} · {dinero(precio)}
          </button>
        </>
      }
    >
      {grupos.map((g) => (
        <fieldset key={g.grupo_id} className="opc-grupo">
          <legend>{g.grupo_nombre}</legend>
          {(g.opciones ?? []).map((o) => (
            <label key={o.opcion_id} className="opc-item">
              <input
                type="radio"
                name={`${uid}-${g.grupo_id}`}
                checked={elegidas[g.grupo_id] === o.opcion_id}
                onChange={() => setElegidas((s) => ({ ...s, [g.grupo_id]: o.opcion_id }))}
              />
              <span>{o.opcion_nombre}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {ingredientes.length > 0 && (
        <fieldset className="opc-grupo">
          <legend>Ingredientes</legend>
          <p className="hint" style={{ margin: '0 0 6px' }}>Desmarca lo que el cliente no quiere.</p>
          {ingredientes.map((i) => (
            <label key={i.ing_id} className="opc-item">
              <input type="checkbox" checked={!excluidos.has(i.ing_id)} onChange={() => toggle(i.ing_id)} />
              <span>
                {i.ing_nombre}
                {esAlmuerzo && esSopa(i.ing_nombre) && <span className="muted small"> (sin sopa: −{dinero(DESCUENTO_SOPA_ALMUERZO)}, Individual)</span>}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {mostrarParaLlevar && <Switch checked={paraLlevar} onChange={setParaLlevar} label="Para llevar" />}
    </Modal>
  );
}

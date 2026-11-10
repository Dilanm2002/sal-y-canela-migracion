import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import { CategoryIcon } from '../utils/icons';
import { calcularPrecioConExclusiones, CATEGORIA_ALMUERZOS, DESCUENTO_SOPA_ALMUERZO, esSopa } from '../utils/reglas-pedido';
import { Alert, useFocusTrap } from './ui';
import { precioTxt } from './publico/catalogo';
import { dinero } from '../utils/format';
import EtiquetaPlato from './publico/EtiquetaPlato';
import './publico/publico.css';

/**
 * Detalle del plato (05 §3.3, `abrirModalProducto` del estático):
 * - Ingredientes excluibles como casillas marcadas (desmarcar = excluir) si `permiteExcluir`;
 *   si no, solo se listan.
 * - Un grupo de radios por cada grupo de opciones (el primero viene elegido: selección obligatoria).
 * - Precio en vivo con la regla del segundo: almuerzo sin sopa = $0.50 menos.
 * `onAgregar(plato, exclusiones[{id,nombre}], opcionesElegidas[{grupoId,grupoNombre,opcionId,opcionNombre}])`
 */
export default function ModalPlato({ plato, onClose, onAgregar }) {
  if (!plato) return null;
  return <DetallePlato key={plato.id} p={plato} onClose={onClose} onAgregar={onAgregar} />;
}

function DetallePlato({ p, onClose, onAgregar }) {
  const ref = useRef(null);
  const titleId = useId();
  useFocusTrap(ref, true, onClose);

  const [excluidos, setExcluidos] = useState([]); // ing_id[]
  const [elegidas, setElegidas] = useState(() => Object.fromEntries(p.grupos.map((g) => [g.id, g.opciones[0]?.id]))); // { grupoId: opcionId }
  const [imgError, setImgError] = useState(false);

  const puedeExcluir = p.permiteExcluir && p.ingredientes.length > 0;
  const exclusiones = p.ingredientes.filter((i) => excluidos.includes(i.id));
  const precio = calcularPrecioConExclusiones({ precio: p.precio, categoria: p.categoria, ingredientes: p.ingredientes }, exclusiones);
  // Ahorro por ingredientes quitados con descuento propio (p. ej. sin jugo −$0.50); la sopa tiene su aviso aparte
  const ahorro = exclusiones.filter((e) => !(p.categoria === CATEGORIA_ALMUERZOS && esSopa(e.nombre)) && e.descuento > 0);
  const esSegundo = p.categoria === CATEGORIA_ALMUERZOS && exclusiones.some((e) => esSopa(e.nombre));
  const opcionesElegidas = p.grupos
    .map((g) => {
      const op = g.opciones.find((o) => o.id === elegidas[g.id]);
      return op ? { grupoId: g.id, grupoNombre: g.nombre, opcionId: op.id, opcionNombre: op.nombre } : null;
    })
    .filter(Boolean);
  const faltaOpcion = opcionesElegidas.length < p.grupos.length;

  const alternar = (id) => setExcluidos((x) => (x.includes(id) ? x.filter((v) => v !== id) : [...x, id]));
  const agregar = () => {
    if (p.agotado || faltaOpcion) return;
    onAgregar(p, exclusiones, opcionesElegidas);
    onClose();
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="modal plato-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="plato-modal__img">
          {p.imagen && !imgError ? (
            <>
              {/* Como el estático: la foto entera (sin recortar) sobre la misma foto desenfocada que llena el resto */}
              <div className="plato-modal__img-bg" style={{ backgroundImage: `url("${p.imagen}")` }} aria-hidden="true" />
              <img src={p.imagen} alt={`Foto de ${p.nombre}`} width="600" height="360" decoding="async" onError={() => setImgError(true)} />
            </>
          ) : (
            <div className="a-card-ph"><CategoryIcon categoria={p.categoria} size={56} /></div>
          )}
          <button type="button" className="icon-btn sm plato-modal__x" onClick={onClose} aria-label="Cerrar detalle" data-tip="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">
          <div className="row" style={{ gap: 6 }}>
            <span className="badge badge-cat badge-cat--oscuro" style={p.color ? { '--cat-c': p.color } : undefined}>{p.categoria}</span>
            <EtiquetaPlato tag={p.tag} />
          </div>
          <h2 id={titleId} className="plato-modal__title">{p.nombre}</h2>
          {p.resumen && <p className="plato-modal__desc">{p.resumen}</p>}

          {p.ingredientes.length > 0 && (puedeExcluir ? (
            <fieldset>
              <legend>Ingredientes <small>(desmarca para excluir)</small></legend>
              <div className="ing-chips">
                {p.ingredientes.map((i) => {
                  const fuera = excluidos.includes(i.id);
                  return (
                    <label key={i.id} className={`ing-chip ${fuera ? 'excluido' : ''}`}>
                      <input type="checkbox" checked={!fuera} onChange={() => alternar(i.id)} disabled={p.agotado} />
                      <span>{i.nombre}{i.descuento > 0 && <small className="ing-chip__desc"> −{dinero(i.descuento)}</small>}<span className="sr-only">{fuera ? ' (excluido)' : ''}{i.descuento > 0 ? `, quitarlo baja ${dinero(i.descuento)}` : ''}</span></span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            <div>
              <p className="plato-modal__lbl">Ingredientes</p>
              <p className="plato-modal__ing-texto">{p.ingredientes.map((i) => i.nombre).join(' · ')}</p>
            </div>
          ))}

          {p.grupos.map((g) => (
            <fieldset key={g.id}>
              <legend>{g.nombre} <small>(elige una)</small></legend>
              <div className="ing-chips">
                {g.opciones.map((o) => (
                  <label key={o.id} className="ing-chip">
                    <input
                      type="radio"
                      name={`grupo-${p.id}-${g.id}`}
                      checked={elegidas[g.id] === o.id}
                      onChange={() => setElegidas((x) => ({ ...x, [g.id]: o.id }))}
                      disabled={p.agotado}
                    />
                    <span>{o.nombre}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          {esSegundo && (
            <Alert tone="info" title="Se cobra como Segundo (Individual)">
              Sin la sopa, el almuerzo cuesta ${DESCUENTO_SOPA_ALMUERZO.toFixed(2)} menos.
            </Alert>
          )}
          {ahorro.length > 0 && (
            <Alert tone="info" title={`Pagas ${dinero(ahorro.reduce((t, e) => t + e.descuento, 0))} menos`}>
              Sin {ahorro.map((e) => e.nombre.toLowerCase()).join(' ni ')}, el plato cuesta menos.
            </Alert>
          )}
          {p.agotado && <Alert tone="warning">Este plato está agotado por hoy.</Alert>}
        </div>
        <div className="modal-foot plato-modal__foot">
          <p className="price" aria-live="polite">${precioTxt(precio)} <small>USD</small></p>
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>Cerrar</button>
            <button type="button" className="btn btn-cta" onClick={agregar} disabled={p.agotado || faltaOpcion}>
              {!p.agotado && <Plus size={16} aria-hidden="true" />} {p.agotado ? 'Agotado' : 'Ordenar'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

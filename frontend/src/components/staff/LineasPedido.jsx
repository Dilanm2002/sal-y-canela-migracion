import { dinero } from '../../utils/format';
import { DetalleLinea } from '../CartDrawer';
import { subtotalLinea } from './pedidoUtils';

/** Líneas de un pedido: «N× nombre» + Individual · opciones · sin: … (+ precio opcional). */
export default function LineasPedido({ pedido, items, conPrecio = true }) {
  const lineas = items ?? pedido?.items ?? [];
  if (!lineas.length) return <p className="muted small">Sin ítems.</p>;
  return (
    <ul className="staff-lineas">
      {lineas.map((i, k) => (
        <li key={i.detped_id ?? `${i.plat_id}-${k}`}>
          <span className="staff-qty">{i.cantidad}×</span>
          <div>
            <span className="staff-linea-nombre">{i.plat_nombre}</span>
            <DetalleLinea exclusiones={i.exclusiones} opciones={i.opciones} paraLlevar={i.para_llevar} pedidoParaLlevar={!!pedido?.es_para_llevar} />
          </div>
          {conPrecio ? <span className="staff-linea-precio">{dinero(subtotalLinea(i))}</span> : <span />}
        </li>
      ))}
    </ul>
  );
}

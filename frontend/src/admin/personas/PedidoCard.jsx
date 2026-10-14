import { Ban, Clock, CreditCard, Flame, Mail, Printer, ShoppingBag, Utensils, CheckCircle2 } from 'lucide-react';
import { StatusBadge } from '../../components/ui';
import { DetalleLinea } from '../../components/CartDrawer';
import { ROL_LABEL } from '../../context/AuthContext';
import { dinero, fmtDate, fmtHora, nombrePedido, num, textoMesa, textoMetodoPago } from '../../utils/format';

/**
 * Tarjeta de un pedido (forma 03 §17.7). `modo`:
 *  - 'activo': acciones Cobrar (efectivo) / Anular según permisos.
 *  - 'historial': cobrado → método, Nota de Venta y Enviar por correo; anulado → motivo.
 */
export default function PedidoCard({ p, modo = 'activo', puedeCobrar, puedeAnular, ocupado, onCobrar, onAnular, onNota, onCorreo }) {
  const anulado = p.ped_estado === 'anulado';
  const cobrado = p.ped_estado === 'cobrado';
  const Icono = p.es_para_llevar ? ShoppingBag : Utensils;
  const titulo = textoMesa(p);
  const momento = cobrado ? p.ped_cobrado_en : anulado ? p.ped_anulado_en : null;

  return (
    <article className={`card ped-card${p.ped_prioridad && modo === 'activo' ? ' prioridad' : ''}${anulado ? ' anulado' : ''}`} aria-label={`Pedido ${titulo}, ${nombrePedido(p)}`}>
      <div className="ped-card-head">
        <h3><Icono size={17} aria-hidden="true" /> {titulo}</h3>
        <span className="row" style={{ gap: 6 }}>
          {p.ped_prioridad && modo === 'activo' && (
            <span className="badge badge-danger"><Flame size={13} aria-hidden="true" /> Prioridad</span>
          )}
          <StatusBadge status={p.ped_estado} />
        </span>
      </div>

      <div className="ped-card-meta">
        <span>Pedido de: <strong>{nombrePedido(p)}</strong>{p.rol && p.rol !== 'usuario' && p.rol !== 'invitado' ? ` · tomado por ${ROL_LABEL[p.rol] ?? p.rol}` : ''}</span>
        <span>
          <Clock size={13} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> {fmtDate(p.ped_fecha)} — {fmtHora(p.ped_hora)}
          {momento && <> · {cobrado ? 'cobrado' : 'anulado'} a las {fmtHora(momento)}</>}
        </span>
        {cobrado && p.fact_numero && <span>Factura {p.fact_numero}</span>}
      </div>

      <ul className="ped-items">
        {(p.items ?? []).map((it) => (
          <li key={it.detped_id}>
            <div>
              <span className="ped-qty">{it.cantidad}×</span>
              {it.plat_nombre}
              <DetalleLinea exclusiones={it.exclusiones} opciones={it.opciones} paraLlevar={it.para_llevar} pedidoParaLlevar={p.es_para_llevar} />
            </div>
            <span className="num">{dinero(it.subtotal ?? num(it.precio_unit) * num(it.cantidad))}</span>
          </li>
        ))}
      </ul>

      <div className="ped-total">
        <span>Total</span>
        <span>{dinero(p.ped_total)}</span>
      </div>

      {cobrado && (
        <div className="ped-pago">
          <CreditCard size={15} aria-hidden="true" /> {textoMetodoPago(p.pagos)}
        </div>
      )}
      {anulado && (
        <p className="ped-motivo">
          <strong>Motivo:</strong> {p.ped_motivo_anulacion || 'Sin motivo registrado'}
          {p.anulado_por_nombre && <> · anulado por {p.anulado_por_nombre}</>}
        </p>
      )}

      {modo === 'activo' && (
        <div className="ped-foot">
          {puedeCobrar && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onCobrar(p)} disabled={ocupado}>
              <CheckCircle2 size={16} aria-hidden="true" /> Cobrar en efectivo
            </button>
          )}
          {puedeAnular && (
            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => onAnular(p)} disabled={ocupado}>
              <Ban size={16} aria-hidden="true" /> Anular
            </button>
          )}
          {!puedeCobrar && !puedeAnular && (
            <span className="ped-nota"><Clock size={14} aria-hidden="true" /> Pendiente de cobro</span>
          )}
        </div>
      )}

      {modo === 'historial' && cobrado && (
        <div className="ped-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNota(p)} disabled={!p.fact_numero}>
            <Printer size={16} aria-hidden="true" /> Nota de Venta
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCorreo(p)} disabled={!p.fact_numero}>
            <Mail size={16} aria-hidden="true" /> Enviar por correo
          </button>
        </div>
      )}
    </article>
  );
}

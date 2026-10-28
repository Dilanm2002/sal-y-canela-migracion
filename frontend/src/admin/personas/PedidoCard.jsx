import { Banknote, CheckCircle2, Clock, CreditCard, Landmark, Mail, Printer, ShoppingBag, Shuffle, User, UtensilsCrossed, XCircle } from 'lucide-react';
import { DetalleLinea } from '../../components/CartDrawer';
import { minutosDesde } from '../../components/staff/pedidoUtils';
import { TZ, dinero, fmtHora, num, textoMesa, textoMetodoPago } from '../../utils/format';

/** «15/10 · 03:20 p. m.» */
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-EC', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }).replace(', ', ' · ') : '');

/** Etiqueta de la insignia de rol (como _ROL_LABEL_PED del estático). */
const ROL_PILL = { mesero: 'Mesero', cajero: 'Cajero', administrador: 'Admin', cocinero: 'Cocinero', usuario: 'Cliente', invitado: 'Invitado' };

/** Método de un cobro: 'efectivo' | 'transferencia' | 'tarjeta' | 'mixto' | null. */
export function tipoMetodo(pagos = []) {
  if (!pagos?.length) return null;
  if (pagos.length > 1) return 'mixto';
  const id = pagos[0].metodo_id;
  return id === 'met001' ? 'efectivo' : id === 'met004' ? 'transferencia' : 'tarjeta';
}
const ICONO_METODO = { efectivo: Banknote, transferencia: Landmark, tarjeta: CreditCard, mixto: Shuffle };

/** Espera de un pedido activo: verde, ámbar ≥ 15 min, rojo ≥ 30 min (texto e ícono, no solo color). */
const espera = (min) => (min == null ? 'ok' : min >= 30 ? 'tarde' : min >= 15 ? 'medio' : 'ok');
const textoEspera = (min) => (min == null ? '' : min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);

/**
 * Tarjeta de un pedido del panel (forma 03 §17.7), de consulta: el cobro y la anulación se hacen en Caja.
 * Cabecera con la mesa y el estado (ícono + texto + color), quién lo tomó y para quién; líneas; total;
 * y en el historial, el método de pago y las acciones de la nota de venta.
 */
export default function PedidoCard({ p, modo = 'activo', ahora, onNota, onCorreo }) {
  const anulado = p.ped_estado === 'anulado';
  const cobrado = p.ped_estado === 'cobrado';
  const rol = p.rol || (p.usu_id ? 'usuario' : 'invitado');
  const quien = p.nombre_usuario || ''; // un invitado no tiene usuario: basta la insignia
  const cliente = p.cliente_nombre && p.cliente_nombre !== quien ? p.cliente_nombre : null;
  const min = modo === 'activo' ? minutosDesde(p.ped_created_at, ahora) : null;
  const hora = modo === 'historial'
    ? fechaHora(cobrado ? p.ped_cobrado_en : anulado ? p.ped_anulado_en : null) || fmtHora(p.ped_hora)
    : fmtHora(p.ped_hora ?? p.ped_created_at);
  const metodo = cobrado ? tipoMetodo(p.pagos) : null;
  const IconoMetodo = ICONO_METODO[metodo] ?? CreditCard;
  const unidades = (p.items ?? []).reduce((t, i) => t + num(i.cantidad), 0);
  const estado = modo === 'activo' ? espera(min) : anulado ? 'anulado' : 'cobrado';

  return (
    <article
      className={`ped2 ped2--${estado}${p.ped_prioridad && modo === 'activo' ? ' ped2--prioridad' : ''}`}
      aria-label={`Pedido ${textoMesa(p)}, ${dinero(p.ped_total)}${anulado ? ', anulado' : cobrado ? ', cobrado' : ''}`}
    >
      <header className="ped2__head">
        <div className="ped2__titulo">
          <span className="ped2__icono" aria-hidden="true">{p.es_para_llevar ? <ShoppingBag size={18} /> : <UtensilsCrossed size={18} />}</span>
          <div className="ped2__mesa-wrap">
            <h3 className="ped2__mesa">{textoMesa(p)}</h3>
            <span className="ped2__sub"><Clock size={13} aria-hidden="true" /> {hora} · {unidades} {unidades === 1 ? 'plato' : 'platos'}</span>
          </div>
        </div>
        {modo === 'activo' ? (
          <span className={`ped2__estado ped2__estado--${estado}`}><Clock size={14} aria-hidden="true" /> {textoEspera(min) || 'Por cobrar'}</span>
        ) : anulado ? (
          <span className="ped2__estado ped2__estado--anulado"><XCircle size={14} aria-hidden="true" /> Anulado</span>
        ) : (
          <span className="ped2__estado ped2__estado--cobrado"><CheckCircle2 size={14} aria-hidden="true" /> Cobrado</span>
        )}
      </header>

      <div className="ped2__personas">
        <span className={`rol-pill ${rol}`}>{ROL_PILL[rol] ?? rol}</span>
        {quien && <span className="ped2__quien">{quien}</span>}
        {cliente && <span className="ped2__cliente"><User size={13} aria-hidden="true" /> Para <strong>{cliente}</strong></span>}
        {p.ped_prioridad && modo === 'activo' && <span className="ped2__prioridad">Prioridad</span>}
      </div>

      <ul className="ped2__items">
        {(p.items ?? []).map((it) => (
          <li key={it.detped_id} className="ped2__item">
            <span className="ped2__cant" aria-label={`${it.cantidad} unidades`}>{it.cantidad}×</span>
            <span className="ped2__nombre">
              {it.plat_nombre}
              <DetalleLinea exclusiones={it.exclusiones} opciones={it.opciones} paraLlevar={it.para_llevar} pedidoParaLlevar={p.es_para_llevar} />
            </span>
            <span className="ped2__precio">{dinero(it.subtotal ?? num(it.precio_unit) * num(it.cantidad))}</span>
          </li>
        ))}
      </ul>

      {anulado && (
        <p className="ped2__motivo">
          <strong>Motivo:</strong> {p.ped_motivo_anulacion || 'Sin motivo registrado'}{p.anulado_por_nombre && ` · por ${p.anulado_por_nombre}`}
        </p>
      )}

      <footer className="ped2__foot">
        <div className="ped2__total">
          <span>Total</span>
          <strong>{dinero(p.ped_total)}</strong>
        </div>
        {modo === 'activo' && <p className="ped2__nota-caja">Se cobra desde Caja</p>}
        {modo === 'historial' && cobrado && (
          <div className="ped2__acciones">
            <span className={`ped2__metodo ped2__metodo--${metodo}`} title={textoMetodoPago(p.pagos)}>
              <IconoMetodo size={14} aria-hidden="true" /> {metodo === 'mixto' ? 'Mixto' : textoMetodoPago(p.pagos)}
            </span>
            <div className="ped2__btns">
              <button type="button" className="ped2__btn" onClick={() => onNota(p)} disabled={!p.fact_numero} aria-label={`Imprimir nota de venta de ${textoMesa(p)}`}>
                <Printer size={16} aria-hidden="true" /> Nota
              </button>
              <button type="button" className="ped2__btn" onClick={() => onCorreo(p)} disabled={!p.fact_numero} aria-label={`Enviar por correo la nota de ${textoMesa(p)}`}>
                <Mail size={16} aria-hidden="true" /> Correo
              </button>
            </div>
          </div>
        )}
      </footer>
    </article>
  );
}

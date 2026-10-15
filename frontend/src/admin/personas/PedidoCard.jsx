import { DetalleLinea } from '../../components/CartDrawer';
import { TZ, dinero, fmtHora, num, textoMesa, textoMetodoPago } from '../../utils/format';

/** «15/10, 03:20 p. m.» como el historial del estático. */
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-EC', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true }) : '');

/** Etiqueta de la insignia de rol (como _ROL_LABEL_PED del estático). */
const ROL_PILL = { mesero: 'Mesero', cajero: 'Cajero', administrador: 'Admin', cocinero: 'Cocinero', usuario: 'Cliente', invitado: 'Invitado' };

/**
 * Tarjeta de un pedido como .cajero-order-card del panel admin estático (forma 03 §17.7):
 * 🪑 mesa · insignia del rol + quién lo tomó · «👤 Pedido de:» · hora | productos con cantidad y
 * precio · total | pie con el estado. El panel es de consulta: el cobro y la anulación se hacen en Caja.
 *  - 'activo': «⏳ Pendiente de cobro».
 *  - 'historial': «✓ Cobrado» + método + Nota de Venta / Enviar por correo, o «✕ Anulado» con su motivo.
 */
export default function PedidoCard({ p, modo = 'activo', onNota, onCorreo }) {
  const anulado = p.ped_estado === 'anulado';
  const cobrado = p.ped_estado === 'cobrado';
  const rol = p.rol || (p.usu_id ? 'usuario' : 'invitado');
  const quien = p.nombre_usuario || ''; // un invitado no tiene usuario: basta la insignia
  const cliente = p.cliente_nombre && p.cliente_nombre !== quien ? p.cliente_nombre : null;
  const hora = modo === 'historial'
    ? fechaHora(cobrado ? p.ped_cobrado_en : anulado ? p.ped_anulado_en : null) || fmtHora(p.ped_hora)
    : fmtHora(p.ped_hora);

  return (
    <article className={`ped-sc${anulado ? ' anulado' : ''}${p.ped_prioridad && modo === 'activo' ? ' prioridad' : ''}`} aria-label={`Pedido ${textoMesa(p)}`}>
      <header className="ped-sc__head">
        <div className="ped-sc__meta">
          <h3 className="ped-sc__mesa"><span aria-hidden="true">🪑</span> {textoMesa(p)}</h3>
          <div className="ped-sc__quien">
            <span className={`rol-pill ${rol}`}>{ROL_PILL[rol] ?? rol}</span>
            {quien && <span>{quien}</span>}
          </div>
          {cliente && <div className="ped-sc__cliente"><span aria-hidden="true">👤</span> Pedido de: <strong>{cliente}</strong></div>}
        </div>
        <div className="ped-sc__hora"><span aria-hidden="true">🕐</span> {hora}</div>
      </header>

      <ul className="ped-sc__items">
        {(p.items ?? []).map((it) => (
          <li key={it.detped_id} className="ped-sc__item">
            <span className="ped-sc__nombre">
              {it.plat_nombre}
              <DetalleLinea exclusiones={it.exclusiones} opciones={it.opciones} paraLlevar={it.para_llevar} pedidoParaLlevar={p.es_para_llevar} />
            </span>
            <span className="ped-sc__qty" aria-label={`${it.cantidad} unidades`}>{it.cantidad}</span>
            <span className="ped-sc__precio">{dinero(it.subtotal ?? num(it.precio_unit) * num(it.cantidad))}</span>
          </li>
        ))}
      </ul>

      <div className="ped-sc__total"><span>Total</span><span>{dinero(p.ped_total)}</span></div>
      {anulado && <p className="ped-sc__motivo">Motivo: {p.ped_motivo_anulacion || 'Sin motivo registrado'}{p.anulado_por_nombre && ` · anulado por ${p.anulado_por_nombre}`}</p>}

      <footer className={`ped-sc__foot${modo === 'historial' && cobrado ? ' historial' : ''}`}>
        {modo === 'activo' && <span className="ped-sc__pendiente"><span aria-hidden="true">⏳</span> Pendiente de cobro</span>}
        {modo === 'historial' && anulado && <span className="ped-sc__estado anulado">✕ Anulado</span>}
        {modo === 'historial' && cobrado && (
          <>
            <span className="ped-sc__estado cobrado">✓ Cobrado</span>
            <span className="ped-sc__metodo"><span aria-hidden="true">💳</span> {textoMetodoPago(p.pagos)}</span>
            <button type="button" className="ped-sc__btn" onClick={() => onNota(p)} disabled={!p.fact_numero}><span aria-hidden="true">🖨️</span> Nota de Venta</button>
            <button type="button" className="ped-sc__btn" onClick={() => onCorreo(p)} disabled={!p.fact_numero}><span aria-hidden="true">✉️</span> Enviar por correo</button>
          </>
        )}
      </footer>
    </article>
  );
}

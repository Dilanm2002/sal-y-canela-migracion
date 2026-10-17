import { useState } from 'react';
import { Mail, Printer, Receipt } from 'lucide-react';
import { EmptyState, ErrorState } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, fmtDateLong, fmtHora, nombrePedido, num, round2, textoMesa, textoMetodoPago } from '../../utils/format';
import ModalCorreoNota from './ModalCorreoNota';
import { construirNotaVentaHtml, imprimirHtml, numeroNota } from '../../utils/notaVenta';

/** Etiqueta corta del método («Mixto» con el desglose en el title, 05 §7.5). */
function MetodoPill({ pagos }) {
  const completo = textoMetodoPago(pagos);
  const corto = (pagos?.length ?? 0) > 1 ? 'Mixto' : completo;
  const tono = corto === 'Mixto' ? 'info' : corto === 'Efectivo' ? 'success' : corto === 'Transferencia' ? 'primary' : 'dark';
  return (
    <span className={`badge badge-${tono}`} title={completo}>
      {corto}
      {corto === 'Mixto' && <span className="sr-only">: {completo}</span>}
    </span>
  );
}

/**
 * Cobrados del día (05 §7.5): tabla en escritorio y tarjetas en móvil, con «Imprimir» la Nota de
 * Venta y «Enviar» por correo. Recibe la consulta de GET /pedidos/cobrados?fecha= desde Caja
 * (hoy por defecto; con ‹ › se revisan días anteriores).
 */
export default function CobradosHoy({ query, fecha, esHoy = true, verTotal = false }) {
  const toast = useToast();
  const [correoDe, setCorreoDe] = useState(null);
  const { data, loading, error, reload } = query;
  const lista = [...(data ?? [])].sort((a, b) => new Date(b.ped_cobrado_en ?? 0) - new Date(a.ped_cobrado_en ?? 0));
  const total = round2(lista.reduce((s, p) => s + num(p.ped_total), 0));

  const imprimir = (p) => {
    const { html } = construirNotaVentaHtml(p, p.fact_numero, textoMetodoPago(p.pagos), p.ped_cobrado_en);
    if (!imprimirHtml(html)) toast('El navegador bloqueó la ventana de impresión: permite las ventanas emergentes.', 'error');
  };

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (loading && !data) return <div className="card skeleton" style={{ height: 200 }} aria-busy="true" />;
  if (!lista.length) {
    return esHoy
      ? <EmptyState icon={Receipt} title="Aún no hay cobros hoy">Los pedidos que cobres aparecerán aquí con su nota de venta.</EmptyState>
      : <EmptyState icon={Receipt} title="Sin cobros ese día">No se registraron cobros el {fmtDateLong(fecha).toLowerCase()}.</EmptyState>;
  }

  const acciones = (p) => (
    <div className="actions row" style={{ gap: 6, flexWrap: 'nowrap' }}>
      <button type="button" className="icon-btn sm" onClick={() => imprimir(p)} aria-label={`Imprimir nota de venta de ${textoMesa(p)}`} data-tip="Imprimir nota">
        <Printer size={16} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn sm" onClick={() => setCorreoDe(p)} aria-label={`Enviar nota de venta de ${textoMesa(p)} por correo`} data-tip="Enviar por correo">
        <Mail size={16} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <section aria-labelledby="titulo-cobrados">
      <div className="row-between" style={{ marginBottom: 10 }}>
        <h2 id="titulo-cobrados" className="panel-title" style={{ margin: 0 }}>{esHoy ? 'Cobrados hoy' : `Cobrados · ${fmtDateLong(fecha)}`}</h2>
        {/* La suma del día solo la ve el administrador */}
        <span className="muted small">{lista.length} {lista.length === 1 ? 'cobro' : 'cobros'}{verTotal && <> · <strong>{dinero(total)}</strong></>}</span>
      </div>

      <div className="staff-solo-desktop">
        <div className="table-wrap card" tabIndex={0} role="region" aria-label="Tabla desplazable: pedidos cobrados">
          <table className="table">
            <caption className="sr-only">{esHoy ? 'Pedidos cobrados hoy' : `Pedidos cobrados el ${fmtDateLong(fecha)}`}</caption>
            <thead>
              <tr>
                <th scope="col">Nota</th>
                <th scope="col">Mesa</th>
                <th scope="col">Cliente</th>
                <th scope="col">Hora</th>
                <th scope="col">Método</th>
                <th scope="col" className="num">Total</th>
                <th scope="col"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.ped_id}>
                  <td className="nowrap small">{p.fact_numero ? numeroNota(p.fact_numero) : '—'}</td>
                  <td className="nowrap">{textoMesa(p)}</td>
                  <td>{nombrePedido(p)}</td>
                  <td className="nowrap">{fmtHora(p.ped_cobrado_en)}</td>
                  <td><MetodoPill pagos={p.pagos} /></td>
                  <td className="num"><strong>{dinero(p.ped_total)}</strong></td>
                  <td>{acciones(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className="staff-lista staff-solo-movil" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {lista.map((p) => (
          <li key={p.ped_id} className="card staff-fila">
            <div className="row-between">
              <strong>{textoMesa(p)}</strong>
              <strong className="money" style={{ color: 'var(--primary)' }}>{dinero(p.ped_total)}</strong>
            </div>
            <div className="row-between small">
              <span className="muted">{nombrePedido(p)} · {fmtHora(p.ped_cobrado_en)}</span>
              <MetodoPill pagos={p.pagos} />
            </div>
            <div className="row-between">
              <span className="tiny muted">{p.fact_numero ? numeroNota(p.fact_numero) : ''}</span>
              {acciones(p)}
            </div>
          </li>
        ))}
      </ul>

      {correoDe && <ModalCorreoNota pedido={correoDe} onClose={() => setCorreoDe(null)} />}
    </section>
  );
}

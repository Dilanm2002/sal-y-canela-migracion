import { useState } from 'react';
import { Banknote, ChevronDown, Clock, Landmark, Mail, Printer, Receipt, Scissors, Shuffle, ShoppingBag, UserRound, UtensilsCrossed, Wallet } from 'lucide-react';
import { EmptyState, ErrorState } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, fmtDateLong, fmtHora, nombrePedido, num, round2, textoMesa, textoMetodoPago } from '../../utils/format';
import ModalCorreoNota from './ModalCorreoNota';
import { construirNotaVentaHtml, imprimirHtml } from '../../utils/notaVenta';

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

/** Método de un cobro para el color de su tarjeta: efectivo, transferencia, mixto (varios pagos) u otro. */
function metodoDe(pagos) {
  const completo = textoMetodoPago(pagos);
  if ((pagos?.length ?? 0) > 1) return { key: 'mixto', label: 'Mixto', completo, Icono: Shuffle };
  if (completo === 'Efectivo') return { key: 'efectivo', label: completo, completo, Icono: Banknote };
  if (completo === 'Transferencia') return { key: 'transferencia', label: completo, completo, Icono: Landmark };
  return { key: 'otro', label: completo || 'Otro', completo, Icono: Wallet };
}
const RESUMEN_METODOS = [
  { key: 'efectivo', label: 'Efectivo', Icono: Banknote },
  { key: 'transferencia', label: 'Transfer.', Icono: Landmark },
  { key: 'mixto', label: 'Mixto', Icono: Shuffle },
];

/**
 * Cobrados del día (05 §7.5): tabla en escritorio y tarjetas en móvil, con «Imprimir» la Nota de
 * Venta y «Enviar» por correo. Recibe la consulta de GET /pedidos/cobrados?fecha= desde Caja
 * (hoy por defecto; con ‹ › se revisan días anteriores).
 */
export default function CobradosHoy({ query, fecha, esHoy = true, verTotal = false }) {
  const [abiertos, setAbiertos] = useState({}); // cuentas divididas desplegadas
  const toast = useToast();
  const [correoDe, setCorreoDe] = useState(null);
  const { data, loading, error, reload } = query;
  const lista = [...(data ?? [])].sort((a, b) => new Date(b.ped_cobrado_en ?? 0) - new Date(a.ped_cobrado_en ?? 0));
  const total = round2(lista.reduce((s, p) => s + num(p.ped_total), 0));
  // Cuentas divididas: las partes de un mismo pedido (cuenta_dividida = pedido raíz) van juntas,
  // con un encabezado «Mesa 2 · cuenta dividida en N pagos · total»
  const partes = {};
  for (const p of lista) if (p.cuenta_dividida) (partes[p.cuenta_dividida] ??= []).push(p);
  const filas = [];
  const vistos = new Set();
  for (const p of lista) {
    const g = p.cuenta_dividida && partes[p.cuenta_dividida].length > 1 ? p.cuenta_dividida : null;
    if (!g) { filas.push({ p }); continue; }
    if (vistos.has(g)) continue;
    vistos.add(g);
    const grupo = [...partes[g]].sort((a, b) => new Date(a.ped_cobrado_en ?? 0) - new Date(b.ped_cobrado_en ?? 0));
    filas.push({ grupo, raiz: g, total: round2(grupo.reduce((t, x) => t + num(x.ped_total), 0)) });
    grupo.forEach((x, i) => filas.push({ p: x, parte: i + 1, de: grupo.length, raiz: g }));
  }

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
    <section aria-label={esHoy ? 'Cobrados hoy' : `Cobrados del ${fmtDateLong(fecha)}`}>
      <div className="staff-solo-desktop">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h2 id="titulo-cobrados" className="panel-title" style={{ margin: 0 }}>{esHoy ? 'Cobrados hoy' : `Cobrados · ${fmtDateLong(fecha)}`}</h2>
          {/* La suma del día solo la ve el administrador */}
          <span className="muted small">{lista.length} {lista.length === 1 ? 'cobro' : 'cobros'}{verTotal && <> · <strong>{dinero(total)}</strong></>}</span>
        </div>
      </div>

      <div className="staff-solo-desktop">
        <div className="table-wrap card cobrados-tabla" tabIndex={0} role="region" aria-label="Tabla desplazable: pedidos cobrados">
          <table className="table">
            <caption className="sr-only">{esHoy ? 'Pedidos cobrados hoy' : `Pedidos cobrados el ${fmtDateLong(fecha)}`}</caption>
            <thead>
              <tr>
                <th scope="col">Mesa</th>
                <th scope="col">Cliente</th>
                <th scope="col">Hora</th>
                <th scope="col">Método</th>
                <th scope="col" className="num">Total</th>
                <th scope="col"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.filter((f) => !f.parte || abiertos[f.raiz]).map((f) => (f.grupo ? (
                // Una sola fila por cuenta dividida; las partes se despliegan al tocarla
                <tr key={`g-${f.grupo[0].ped_id}`} className={`cobro-dividido${abiertos[f.raiz] ? ' abierto' : ''}`}>
                  <td className="nowrap">
                    <button type="button" className="cobro-dividido__btn" onClick={() => setAbiertos((a) => ({ ...a, [f.raiz]: !a[f.raiz] }))} aria-expanded={!!abiertos[f.raiz]}>
                      <ChevronDown size={16} className="cobro-dividido__chev" aria-hidden="true" />
                      <strong>{textoMesa(f.grupo[0])}</strong>
                      <span className="cobro-parte__n"><Scissors size={12} aria-hidden="true" /> {f.grupo.length} pagos</span>
                    </button>
                  </td>
                  <td>{nombrePedido(f.grupo[0])}</td>
                  <td className="nowrap">{fmtHora(f.grupo[f.grupo.length - 1].ped_cobrado_en)}</td>
                  <td><span className="cobro-dividido__mets">{f.grupo.map((x) => <MetodoPill key={x.ped_id} pagos={x.pagos} />)}</span></td>
                  <td className="num cobrados-tabla__total">{dinero(f.total)}</td>
                  <td />
                </tr>
              ) : (
                <tr key={f.p.ped_id} className={f.parte ? 'cobro-parte' : undefined}>
                  <td className="nowrap">{f.parte ? <span className="cobro-parte__n">Parte {f.parte} de {f.de}</span> : <strong>{textoMesa(f.p)}</strong>}</td>
                  <td>{nombrePedido(f.p)}</td>
                  <td className="nowrap">{fmtHora(f.p.ped_cobrado_en)}</td>
                  <td><MetodoPill pagos={f.p.pagos} /></td>
                  <td className="num cobrados-tabla__total">{dinero(f.p.ped_total)}</td>
                  <td>{acciones(f.p)}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Celular: encabezado con los cobros por método y cada cobro como tarjeta del color de su método */}
      <div className="cobros-movil staff-solo-movil">
        <header className="cobros-movil__head">
          <div className="cobros-movil__titulo">
            <span className="cobros-movil__ico" aria-hidden="true"><Receipt size={18} /></span>
            <div>
              <h3>{esHoy ? 'Cobrados hoy' : `Cobrados · ${fmtDateLong(fecha)}`}</h3>
              <span>{lista.length} {lista.length === 1 ? 'cobro' : 'cobros'}</span>
            </div>
            {verTotal && <strong className="cobros-movil__total"><span>Total</span>{dinero(total)}</strong>}
          </div>
          <ul className="cobros-movil__resumen" aria-label="Cobros por método de pago">
            {RESUMEN_METODOS.map(({ key, label, Icono }) => {
              const n = lista.filter((p) => metodoDe(p.pagos).key === key).length;
              return (
                <li key={key} className={`cobro-met--${key}${n ? '' : ' cero'}`}>
                  <Icono size={14} aria-hidden="true" /> <span>{label}</span> <strong>{n}</strong>
                </li>
              );
            })}
          </ul>
        </header>
        <ul className="cobros-movil__lista">
          {lista.map((p) => {
            const met = metodoDe(p.pagos);
            const dividida = p.cuenta_dividida && partes[p.cuenta_dividida]?.length > 1;
            const nombre = nombrePedido(p);
            return (
              <li key={p.ped_id} className={`cobro-item cobro-met--${met.key}`}>
                <div className="cobro-item__top">
                  <span className="cobro-item__ico" aria-hidden="true"><met.Icono size={18} /></span>
                  <div className="cobro-item__info">
                    <strong className="cobro-item__mesa">
                      {p.es_para_llevar ? <ShoppingBag size={15} aria-hidden="true" /> : <UtensilsCrossed size={15} aria-hidden="true" />} {textoMesa(p)}
                    </strong>
                    <div className="cobro-item__meta">
                      {nombre && <span className="cobro-item__cliente"><UserRound size={12} aria-hidden="true" /> {nombre}</span>}
                      <span className="cobro-item__hora"><Clock size={12} aria-hidden="true" /> {fmtHora(p.ped_cobrado_en)}</span>
                      {dividida && <span className="cobro-parte__n"><Scissors size={12} aria-hidden="true" /> Cuenta dividida</span>}
                    </div>
                  </div>
                  <strong className="cobro-item__monto">{dinero(p.ped_total)}</strong>
                </div>
                <div className="cobro-item__pie">
                  <span className="cobro-item__met" title={met.completo}>{met.label}</span>
                  <div className="cobro-item__acciones">
                    <button type="button" onClick={() => imprimir(p)} aria-label={`Imprimir nota de venta de ${textoMesa(p)}`}><Printer size={16} aria-hidden="true" /> Imprimir</button>
                    <button type="button" onClick={() => setCorreoDe(p)} aria-label={`Enviar nota de venta de ${textoMesa(p)} por correo`}><Mail size={16} aria-hidden="true" /> Correo</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {correoDe && <ModalCorreoNota pedido={correoDe} onClose={() => setCorreoDe(null)} />}
    </section>
  );
}

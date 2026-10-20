/**
 * Admin › Reportes (05 §8, `renderReportes` del estático).
 * Pestañas Hoy (con navegación de día) / 5 días (semana laboral) / Este mes (con navegación de mes),
 * KPIs, 3 gráficas con detalle de productos, Control de Caja, pedidos cobrados y Excel de 5 hojas.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, DollarSign, Pencil, Receipt, RefreshCw, TrendingDown, TrendingUp, Users, Wallet, BarChart3 } from 'lucide-react';
import { Persona } from '../components/staff/TomadoPor';
import { useColorPersonal } from '../components/staff/coloresPersonal';
import '../components/staff/gastoForm.css';
import { Reportes } from '../api/client';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, Segmented } from '../components/ui';
import { ChartCard } from './charts';
import { Kpi, ResumenModulo } from './kit';
import { addDays, num, parseDate, todayEc } from '../utils/format';
import {
  clienteDe, diasEntre, etiquetaDia, fechaHoraCorta, formatRangoFechas, horaDe, itemsDe, mesaDe,
  rangoMesOffset, rangoSemanaLaboral, soloFecha,
} from './analisis/comun';
import { VentasChart, ProductosChart, CategoriasChart } from './analisis/ReportesCharts';
import CuadreCaja from './analisis/CuadreCaja';
import ReporteEmpleados from './analisis/ReporteEmpleados';
import './analisis/analisis.css';
import { useHoy } from '../utils/useHoy';

const PERIODOS = [
  { value: 'hoy', label: 'Hoy' },
  { value: 'semana', label: '5 días' },
  { value: 'mes', label: 'Este mes' },
];
const d2 = (v) => `$${num(v).toFixed(2)}`;

/** Suma cantidades por nombre y devuelve [{ nombre, cantidad }] ordenado desc. */
const detalleOrdenado = (mapa) =>
  Object.entries(mapa).map(([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));

const MODULOS = [
  { value: 'ventas', label: 'Ventas', icon: BarChart3 },
  { value: 'empleados', label: 'Empleados', icon: Users },
];

/** Reportes: Ventas (el reporte de siempre) o Empleados (días y horas trabajadas). */
export default function ReportesAdmin() {
  const [params, setParams] = useSearchParams();
  const modulo = params.get('modulo') === 'empleados' ? 'empleados' : 'ventas';
  return (
    <>
      <div className="tabs rep-modulos" role="group" aria-label="Módulos de reportes">
        {MODULOS.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" className="tab" aria-pressed={modulo === value} onClick={() => setParams(value === 'ventas' ? {} : { modulo: value }, { replace: true })}>
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {modulo === 'empleados' ? <ReporteEmpleados /> : <ReporteVentas />}
    </>
  );
}

function ReporteVentas() {
  const toast = useToast();
  const [periodo, setPeriodo] = useState('hoy');
  const [diaOffset, setDiaOffset] = useState(0);
  const [mesOffset, setMesOffset] = useState(0);
  // Día nuevo: el reporte vuelve a «Hoy» (y al mes actual)
  const hoyActual = useHoy(() => { setDiaOffset(0); setMesOffset(0); });
  const [data, setData] = useState(null); // null = cargando
  const [error, setError] = useState(null);
  const [exportando, setExportando] = useState(false);
  const [version, setVersion] = useState(0);
  const gen = useRef(0);

  // ── Rango del período (05 §8.1) ──
  const rango = useMemo(() => {
    const hoy = todayEc();
    if (periodo === 'hoy') {
      const fecha = addDays(hoy, diaOffset);
      const label = etiquetaDia(diaOffset, fecha);
      return { desde: fecha, hasta: fecha, label, periodoLabel: label === 'Hoy' ? 'hoy' : label === 'Ayer' ? 'ayer' : label };
    }
    if (periodo === 'semana') {
      const [desde, hasta] = rangoSemanaLaboral(hoy);
      const txt = formatRangoFechas(desde, hasta);
      return { desde, hasta, label: `semana ${txt}`, periodoLabel: `semana ${txt}` };
    }
    const m = rangoMesOffset(mesOffset, hoy);
    return { desde: m.desde, hasta: m.hasta, label: m.label, periodoLabel: m.label, mesLargo: m.mesLargo };
  }, [periodo, diaOffset, mesOffset, hoyActual]); // eslint-disable-line react-hooks/exhaustive-deps

  const cargar = useCallback((silencioso = false) => {
    const mio = ++gen.current; // protección de carrera (_reportesGen)
    setError(null);
    if (!silencioso) setData(null);
    Reportes.periodo(rango.desde, rango.hasta)
      .then((d) => { if (gen.current === mio) setData({ cobrados: d?.cobrados ?? [], anulados: d?.anulados ?? [], gastos: d?.gastos ?? { negocio: 0, externos: 0 }, modificaciones: d?.modificaciones ?? [] }); })
      .catch((e) => { if (gen.current === mio) setError(e); });
  }, [rango.desde, rango.hasta]);

  useEffect(() => { cargar(); }, [cargar]);

  const recargarEnVivo = () => { cargar(true); setVersion((v) => v + 1); };
  useCanal('orders:changed', recargarEnVivo);
  useCanal('expenses:changed', recargarEnVivo);

  const cambiarPeriodo = (p) => {
    setPeriodo(p);
    setDiaOffset(0);
    setMesOffset(0);
  };

  // ── Derivados ──
  const calc = useMemo(() => {
    if (!data) return null;
    const { cobrados, anulados, gastos } = data;
    const ingresos = cobrados.reduce((s, p) => s + num(p.ped_total), 0);
    const gastosNegocio = num(gastos?.negocio);
    const externos = num(gastos?.externos);

    // Gráfica 1: buckets por hora o por día con detalle de productos
    let buckets;
    let keyDe;
    if (periodo === 'hoy') {
      buckets = Array.from({ length: 18 }, (_, i) => ({ key: i, label: `${String(i + 6).padStart(2, '0')}:00` }));
      keyDe = (p) => { const h = horaDe(p.ped_cobrado_en); return h == null ? null : h - 6; };
    } else {
      buckets = diasEntre(rango.desde, rango.hasta).map((f) => ({
        key: f,
        label: periodo === 'semana'
          ? parseDate(f).toLocaleDateString('es-EC', { weekday: 'short', day: '2-digit' }).replace(/\./g, '')
          : `${f.slice(8, 10)}/${f.slice(5, 7)}`,
      }));
      keyDe = (p) => soloFecha(p.ped_fecha);
    }
    const idx = new Map(buckets.map((b, i) => [b.key, i]));
    const acc = buckets.map(() => ({ total: 0, prods: {} }));
    const productos = {};
    const categorias = {};
    for (const p of cobrados) {
      const i = idx.get(keyDe(p));
      if (i !== undefined) acc[i].total += num(p.ped_total);
      for (const it of p.items ?? []) {
        const nombre = it.plat_nombre ?? 'Producto';
        const cant = num(it.cantidad);
        if (i !== undefined) acc[i].prods[nombre] = (acc[i].prods[nombre] ?? 0) + cant;
        const pr = (productos[nombre] ??= { label: nombre, unidades: 0, ingresos: 0 });
        pr.unidades += cant;
        pr.ingresos += num(it.subtotal);
        const cat = it.cat_nombre || 'Sin categoría';
        const c = (categorias[cat] ??= { label: cat, unidades: 0, ingresos: 0, prods: {} });
        c.unidades += cant;
        c.ingresos += num(it.subtotal);
        c.prods[nombre] = (c.prods[nombre] ?? 0) + cant;
      }
    }
    const ventas = buckets.map((b, i) => ({ label: b.label, total: Math.round(acc[i].total * 100) / 100, detalle: detalleOrdenado(acc[i].prods) }));
    const prods = Object.values(productos).sort((a, b) => b.unidades - a.unidades || b.ingresos - a.ingresos);
    const cats = Object.values(categorias)
      .map((c) => ({ label: c.label, unidades: c.unidades, ingresos: c.ingresos, detalle: detalleOrdenado(c.prods) }))
      .sort((a, b) => b.unidades - a.unidades);
    return { cobrados, anulados, ingresos, gastosNegocio, externos, neta: ingresos - gastosNegocio, ventas, prods, cats };
  }, [data, periodo, rango.desde, rango.hasta]);

  const exportar = async () => {
    if (!calc) return;
    setExportando(true);
    try {
      const { exportarReporteExcel } = await import('./analisis/reportesExcel');
      await exportarReporteExcel({
        periodo, periodoLabel: rango.periodoLabel, desde: rango.desde, hasta: rango.hasta,
        cobrados: calc.cobrados, anulados: calc.anulados, productos: calc.prods, categorias: calc.cats,
      });
    } catch {
      toast('No se pudo generar el archivo Excel', 'error');
    } finally {
      setExportando(false);
    }
  };

  // ── Títulos ──
  const tituloVentas = periodo === 'hoy'
    ? (diaOffset === 0 ? 'Ventas por hora (hoy)' : `Ventas por hora (${rango.label})`)
    : periodo === 'semana' ? 'Ventas por día' : `Ventas de ${rango.mesLargo}`;
  const tituloTabla = periodo === 'hoy' && diaOffset === 0 ? 'Pedidos cobrados hoy' : `Pedidos cobrados — ${rango.label}`;
  const resumen = calc ? `${calc.cobrados.length} pedido(s) cobrado(s) · ${d2(calc.ingresos)} · ${rango.periodoLabel}` : 'Cargando…';

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto={resumen} vivo />
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => { cargar(); setVersion((v) => v + 1); }}>
            <RefreshCw size={16} aria-hidden="true" /> Refrescar
          </button>
          <button type="button" className="btn btn-primary" onClick={exportar} disabled={!calc || exportando}>
            <Download size={16} aria-hidden="true" /> {exportando ? 'Generando…' : 'Exportar Excel'}
          </button>
        </div>
      </div>

      <div className="an-periodo">
        <Segmented options={PERIODOS} value={periodo} onChange={cambiarPeriodo} label="Período del reporte" />
        {periodo === 'hoy' && (
          <div className="date-nav" role="group" aria-label="Cambiar de día">
            <button type="button" className="icon-btn sm" onClick={() => setDiaOffset((o) => o - 1)} aria-label="Día anterior" data-tip="Día anterior">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span aria-live="polite">{rango.label}</span>
            <button type="button" className="icon-btn sm" onClick={() => setDiaOffset((o) => Math.min(0, o + 1))} disabled={diaOffset >= 0} aria-label="Día siguiente" data-tip="Día siguiente">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {periodo === 'mes' && (
          <div className="date-nav" role="group" aria-label="Cambiar de mes">
            <button type="button" className="icon-btn sm" onClick={() => setMesOffset((o) => o - 1)} aria-label="Mes anterior" data-tip="Mes anterior">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span aria-live="polite">{rango.label}</span>
            <button type="button" className="icon-btn sm" onClick={() => setMesOffset((o) => Math.min(0, o + 1))} disabled={mesOffset >= 0} aria-label="Mes siguiente" data-tip="Mes siguiente">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {periodo === 'semana' && <span className="muted small">Semana laboral {formatRangoFechas(rango.desde, rango.hasta)}</span>}
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => cargar()} />
      ) : !calc ? (
        <>
          <div className="adm-kpi-grid an-kpi-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 104 }} />)}</div>
          <div className="skeleton" style={{ height: 320, marginBottom: 22 }} />
        </>
      ) : (
        <>
          <div className="adm-kpi-grid an-kpi-grid">
            <Kpi icon={DollarSign} tone="cin" value={d2(calc.ingresos)} label="Ingresos" note={rango.periodoLabel} />
            <Kpi icon={TrendingDown} tone="warn" value={d2(calc.gastosNegocio)} label="Gastos" note="Efectivo y transferencia" />
            <Kpi
              icon={calc.neta >= 0 ? TrendingUp : TrendingDown}
              tone={calc.neta >= 0 ? 'ok' : 'bad'}
              value={d2(calc.neta)}
              valueClass={calc.neta >= 0 ? 'an-ok' : 'an-bad'}
              label="Ganancia neta"
              note={calc.neta >= 0 ? 'Ganancia: ingresos cubren los gastos' : 'Pérdida: los gastos superan los ingresos'}
            />
            {calc.externos > 0 && (
              <Kpi icon={Wallet} tone="info" value={d2(calc.externos)} label="Gastos externos" note="— informativo, no afecta la ganancia" />
            )}
          </div>

          <div className="charts-grid">
            <ChartCard
              className="wide"
              title={tituloVentas}
              subtitle={periodo === 'semana' ? `Semana ${formatRangoFechas(rango.desde, rango.hasta)}` : 'Pasa el cursor (o toca) una barra para ver qué productos se vendieron'}
              table={{
                columns: [
                  { key: 'label', label: periodo === 'hoy' ? 'Hora' : 'Día' },
                  { key: 'total', label: 'Ventas', num: true, fmt: d2 },
                  { key: 'txt', label: 'Productos' },
                ],
                rows: calc.ventas.map((v) => ({ ...v, txt: v.detalle.length ? v.detalle.map((d) => `${d.nombre}: ${d.cantidad}`).join(', ') : 'Sin ventas' })),
              }}
            >
              <VentasChart data={calc.ventas} />
            </ChartCard>

            <ChartCard
              title="Productos vendidos"
              subtitle="Todos los productos del período, por unidades"
              table={{ columns: [{ key: 'label', label: 'Producto' }, { key: 'unidades', label: 'Unidades', num: true }, { key: 'ingresos', label: 'Total vendido', num: true, fmt: d2 }], rows: calc.prods }}
            >
              {calc.prods.length ? <ProductosChart data={calc.prods} /> : <EmptyState icon={BarChart3} title="Sin ventas en este período" />}
            </ChartCard>

            <ChartCard
              title="Platos por categoría"
              subtitle="Unidades vendidas; el detalle por plato aparece al pasar el cursor"
              table={{ columns: [{ key: 'label', label: 'Categoría' }, { key: 'unidades', label: 'Unidades', num: true }, { key: 'ingresos', label: 'Ingresos', num: true, fmt: d2 }], rows: calc.cats }}
            >
              {calc.cats.length ? <CategoriasChart data={calc.cats} /> : <EmptyState icon={BarChart3} title="Sin ventas en este período" />}
            </ChartCard>
          </div>

          {periodo === 'hoy' && (
            <CuadreCaja fecha={rango.desde} labelDia={rango.label} cobrados={calc.cobrados} version={version} />
          )}

          <section className="an-section" aria-labelledby="rep-cobrados">
            <div className="an-section-head">
              <h3 id="rep-cobrados"><Receipt size={18} aria-hidden="true" /> {tituloTabla}</h3>
              <div className="an-chips">
                <span className="an-chip">Pedidos cobrados <strong>{calc.cobrados.length}</strong></span>
                <span className="an-chip cin">Total vendido <strong>{d2(calc.ingresos)}</strong></span>
              </div>
            </div>
            <div className="table-wrap table-wrap-alta" tabIndex={0} role="region" aria-label="Tabla desplazable: pedidos del reporte">
              <table className="table">
                <caption className="sr-only">{tituloTabla}</caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha / Hora</th>
                    <th scope="col">Mesa</th>
                    <th scope="col">Cliente</th>
                    <th scope="col">Cobrado por</th>
                    <th scope="col" className="num">Ítems</th>
                    <th scope="col" className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {calc.cobrados.length === 0 ? (
                    <tr><td colSpan={6} className="an-empty-row">No hay pedidos cobrados en este período.</td></tr>
                  ) : calc.cobrados.map((p) => (
                    <tr key={p.ped_id}>
                      <td className="nowrap">{fechaHoraCorta(p.ped_cobrado_en)}</td>
                      <td className="nowrap">{mesaDe(p)}</td>
                      <td>{clienteDe(p)}</td>
                      <td className="nowrap">
                        {p.cobrado_por_nombre ? (
                          <span className="cobro-por">
                            <span className={`rol-pill rol-${p.cobrado_por_rol ?? 'cajero'}`}>{p.cobrado_por_rol === 'administrador' ? 'Admin' : 'Cajero'}</span>
                            {p.cobrado_por_nombre.split(' ')[0]}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="num">{itemsDe(p)}</td>
                      <td className="num an-total">{d2(p.ped_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <PedidosModificados filas={data?.modificaciones ?? []} label={rango.label} hoy={periodo === 'hoy' && diaOffset === 0} />
        </>
      )}
    </>
  );
}

const ESTADO_PED = { pendiente: 'En curso', cobrado: 'Cobrado', anulado: 'Anulado' };

/** Ediciones de pedidos del período: quién lo tomó, quién lo cambió, cuándo y qué cambió. */
function PedidosModificados({ filas, label, hoy }) {
  const colorDe = useColorPersonal();
  const titulo = hoy ? 'Pedidos modificados hoy' : `Pedidos modificados — ${label}`;
  const pedidos = new Set(filas.map((f) => f.ped_id)).size;
  return (
    <section className="an-section" aria-labelledby="rep-modificados">
      <div className="an-section-head">
        <h3 id="rep-modificados"><Pencil size={18} aria-hidden="true" /> {titulo}</h3>
        <div className="an-chips">
          <span className="an-chip">Pedidos editados <strong>{pedidos}</strong></span>
          <span className="an-chip">Cambios <strong>{filas.length}</strong></span>
        </div>
      </div>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabla desplazable: pedidos modificados">
        <table className="table tabla-tarjetas">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Fecha / Hora</th>
              <th scope="col">Mesa</th>
              <th scope="col">Tomado por</th>
              <th scope="col">Modificado por</th>
              <th scope="col">Qué cambió</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.length === 0 ? (
              <tr><td colSpan={6} className="an-empty-row">Nadie modificó pedidos en este período.</td></tr>
            ) : filas.map((f, i) => (
              <tr key={`${f.ped_id}-${i}`}>
                <td className="nowrap" data-label="Fecha / Hora">{fechaHoraCorta(f.fecha)}</td>
                <td className="nowrap tt-titulo" data-label="Mesa">{mesaDe(f)}</td>
                <td className="nowrap" data-label="Tomado por">
                  {f.tomado_por_nombre ? <Persona usuId={f.tomado_por_id} nombre={f.tomado_por_nombre.split(' ')[0]} colorDe={colorDe} /> : (f.ped_nombre_invitado || 'Invitado')}
                </td>
                <td className="nowrap" data-label="Modificado por">
                  <Persona usuId={f.usu_id} nombre={(f.modificado_por_nombre || 'Alguien').split(' ')[0]} colorDe={colorDe} />
                </td>
                <td data-label="Qué cambió">{(f.detalle ?? '').replace(/^Editó:\s*/, '') || '—'}</td>
                <td className="nowrap" data-label="Estado">{ESTADO_PED[f.ped_estado] ?? f.ped_estado}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

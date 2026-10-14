/**
 * Gráficas de Reportes (05 §8.4–§8.6) con recharts y los colores literales del estático.
 * Se envuelven en ChartCard (alternativa en tabla accesible).
 */
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BARRA, INK } from '../charts';
import { useAngosto } from './comun';

const CURSOR = { fill: 'rgba(200,86,26,0.08)' };
const BARRA_VACIA = 'rgba(200,86,26,.2)';
const CAFE_BARRA = 'rgba(59,26,8,.75)';
const d2 = (v) => `$${Number(v || 0).toFixed(2)}`;

/** Lista "Nombre: N" del detalle de un bucket o «Sin ventas». */
function Detalle({ detalle }) {
  if (!detalle?.length) return <div className="an-tt-vacio">Sin ventas</div>;
  return (
    <div className="an-tt-det">
      {detalle.map((d) => <span key={d.nombre}>{d.nombre}: {d.cantidad}</span>)}
    </div>
  );
}

function TooltipVentas({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="an-tooltip">
      <div><b>{r.label}</b> · Ventas: <b>{d2(r.total)}</b></div>
      <Detalle detalle={r.detalle} />
    </div>
  );
}

/** Gráfica 1: ventas por hora (hoy) o por día (5 días / mes), con productos del bucket en el tooltip. */
export function VentasChart({ data }) {
  const n = data.length;
  const muchas = n > 10;
  const salto = muchas ? Math.ceil(n / 8) : 1;
  return (
    <ResponsiveContainer width="100%" height={muchas ? 300 : 280}>
      <BarChart data={data} margin={{ top: 12, right: 8, left: 4, bottom: muchas ? 12 : 0 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke={INK.grid} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={{ stroke: INK.grid }}
          tick={{ fill: INK.secondary, fontSize: 12 }}
          interval={salto - 1}
          angle={muchas ? -40 : 0}
          textAnchor={muchas ? 'end' : 'middle'}
          height={muchas ? 54 : 30}
        />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: INK.secondary, fontSize: 12 }} tickFormatter={d2} width={64} />
        <Tooltip cursor={CURSOR} content={<TooltipVentas />} />
        <Bar dataKey="total" name="Ventas" radius={[6, 6, 0, 0]} stroke={BARRA.canelaBorde} strokeWidth={1} maxBarSize={48}>
          {data.map((d) => <Cell key={d.label} fill={d.total > 0 ? BARRA.canela : BARRA_VACIA} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Tick del eje Y que parte el nombre en varias líneas (nombres completos, 05 §8.5). */
function TickNombre({ x, y, payload, ancho }) {
  const maxCh = Math.max(8, Math.floor(ancho / 6.6));
  const palabras = String(payload.value ?? '').split(/\s+/);
  const lineas = [];
  let act = '';
  for (const p of palabras) {
    if (!act) act = p;
    else if ((act + ' ' + p).length <= maxCh) act += ' ' + p;
    else { lineas.push(act); act = p; }
  }
  if (act) lineas.push(act);
  const vis = lineas.slice(0, 3);
  const y0 = y - ((vis.length - 1) * 12) / 2;
  return (
    <text x={x} y={y0} textAnchor="end" fill={INK.primary} fontSize={11.5}>
      {vis.map((l, i) => <tspan key={i} x={x} dy={i === 0 ? 4 : 12}>{l}</tspan>)}
    </text>
  );
}

const ticksEnteros = (max) => {
  const paso = Math.max(1, Math.ceil(max / 6));
  const out = [];
  for (let v = 0; v <= max + paso - 1; v += paso) out.push(v);
  return out;
};

function TooltipProducto({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="an-tooltip">
      <b>{r.label}</b>
      <div>Unidades: <b>{r.unidades}</b> · Total vendido: <b>{d2(r.ingresos)}</b></div>
    </div>
  );
}

/** Gráfica 2: TODOS los productos vendidos, barras horizontales café. */
export function ProductosChart({ data }) {
  const angosto = useAngosto(640);
  const ancho = angosto ? 90 : 130;
  const max = Math.max(1, ...data.map((d) => d.unidades));
  const ticks = ticksEnteros(max);
  return (
    <ResponsiveContainer width="100%" height={Math.max(260, data.length * 34 + 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 4 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={INK.grid} />
        <XAxis type="number" ticks={ticks} domain={[0, ticks[ticks.length - 1]]} allowDecimals={false} tickLine={false} axisLine={{ stroke: INK.grid }} tick={{ fill: INK.secondary, fontSize: 12 }} />
        <YAxis type="category" dataKey="label" width={ancho} tickLine={false} axisLine={false} interval={0} tick={<TickNombre ancho={ancho} />} />
        <Tooltip cursor={CURSOR} content={<TooltipProducto />} />
        <Bar dataKey="unidades" name="Unidades" fill={CAFE_BARRA} stroke={BARRA.cafe} strokeWidth={1} radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="unidades" position="right" style={{ fill: INK.primary, fontSize: 12, fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function TooltipCategoria({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="an-tooltip">
      <b>{r.label}</b>
      <div>Unidades: <b>{r.unidades}</b> · Ingresos: <b>{d2(r.ingresos)}</b></div>
      <Detalle detalle={r.detalle} />
    </div>
  );
}

/** Gráfica 3: platos por categoría con desglose en el tooltip. Barras canela con etiqueta de valor. */
export function CategoriasChart({ data }) {
  const angosto = useAngosto(640);
  const ancho = angosto ? 90 : 130;
  const max = Math.max(1, ...data.map((d) => d.unidades));
  const ticks = ticksEnteros(max);
  return (
    <ResponsiveContainer width="100%" height={Math.max(220, data.length * 40 + 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 44, left: 4, bottom: 4 }} barCategoryGap="24%">
        <CartesianGrid horizontal={false} stroke={INK.grid} />
        <XAxis type="number" ticks={ticks} domain={[0, ticks[ticks.length - 1]]} allowDecimals={false} tickLine={false} axisLine={{ stroke: INK.grid }} tick={{ fill: INK.secondary, fontSize: 12 }} />
        <YAxis type="category" dataKey="label" width={ancho} tickLine={false} axisLine={false} interval={0} tick={<TickNombre ancho={ancho} />} />
        <Tooltip cursor={CURSOR} content={<TooltipCategoria />} />
        <Bar dataKey="unidades" name="Unidades" fill={BARRA.canela} stroke={BARRA.canelaBorde} strokeWidth={1} radius={[0, 6, 6, 0]} maxBarSize={26}>
          <LabelList dataKey="unidades" position="right" style={{ fill: BARRA.cafe, fontSize: 12, fontWeight: 700 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

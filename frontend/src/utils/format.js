/**
 * Formatos de la interfaz: dinero en USD (es-EC) y fechas en hora de Ecuador (America/Guayaquil).
 * Los montos de la API llegan como string (numeric de Postgres): todas las funciones aceptan string o número.
 */
export const TZ = 'America/Guayaquil';

// Punto decimal y coma de miles ($1,234.50), igual que el sitio estático y que dinero(): con es-EC salía
// "$5,00" en el panel y "$5.00" en la carta y la caja
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
const money0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** Número seguro a partir de string/number/null (NaN → 0). */
export const num = (n) => {
  const v = Number(n ?? 0);
  return Number.isFinite(v) ? v : 0;
};

/** Redondeo monetario a 2 decimales. */
export const round2 = (n) => Math.round(num(n) * 100) / 100;

/** "$1,234.50". `compact` sin decimales si el valor es entero. */
export const fmtMoney = (n, { compact = false } = {}) =>
  compact && Number.isInteger(num(n)) ? money0.format(num(n)) : money.format(num(n));

/** "$12.50" — formato literal del estático para recibos, notas de venta y Excel (05 §0). */
export const dinero = (n) => `$${num(n).toFixed(2)}`;

export const fmtNumber = (n) => new Intl.NumberFormat('es-EC').format(num(n));

/** "2026-10-10" → Date a mediodía local (evita saltos de día por zona horaria). */
export const parseDate = (s) => new Date(`${String(s).slice(0, 10)}T12:00:00`);

export const fmtDate = (s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  s ? parseDate(s).toLocaleDateString('es-EC', opts) : '';

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Lunes, 13 de octubre de 2026" */
export const fmtDateLong = (s) =>
  s ? cap(parseDate(s).toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : '';

/** Fecha y hora de un timestamp ISO, mostrada en hora de Ecuador. */
export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('es-EC', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

/** "14:05" de un timestamp ISO (hora de Ecuador) o de un time "14:05:33". */
export const fmtHora = (v) => {
  if (!v) return '';
  if (/^\d{2}:\d{2}/.test(v)) return v.slice(0, 5);
  return new Date(v).toLocaleTimeString('es-EC', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
};

/** "dd/mm/yyyy HH:MM" (Excel y notas). */
export const fmtFechaHoraCorta = (iso) => {
  if (!iso) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
};

/** "hace 5 minutos", "dentro de 3 días", "ahora"; a más de 30 días, el mes y el año. */
export const fmtRelative = (iso) => {
  const seg = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(seg);
  const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seg / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seg / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(seg / 86400), 'day');
  return new Date(iso).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' });
};

/** Fecha de hoy en Ecuador (AAAA-MM-DD). Nunca usar toISOString().slice(0,10): de noche da mañana. */
export const todayEc = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
/** Alias con el nombre del estático (05 §0): fecha local AAAA-MM-DD de un Date. */
export const fechaLocalISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Hora actual de Ecuador "HH:MM". */
export const horaEc = () => new Date().toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

export const addDays = (s, n) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return fechaLocalISO(d);
};

/** Primer y último día del mes de una fecha AAAA-MM-DD. */
export const rangoMes = (s = todayEc()) => {
  const d = parseDate(s);
  const ini = new Date(d.getFullYear(), d.getMonth(), 1);
  const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return [fechaLocalISO(ini), fechaLocalISO(fin)];
};

export const initials = (name = '') =>
  String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/** Colores de avatar (todos con contraste AA sobre texto blanco). */
export const COLORES_AVATAR = ['#A9481A', '#1D5F8A', '#1E7A4C', '#7B3FA0', '#B42318', '#8A5F06', '#0F6E6E', '#A0306A', '#4B5BA8', '#6B4E16', '#2E6B2E', '#8C3B5E'];
/**
 * Un color distinto por persona: se reparten en orden de id (siempre el mismo orden), así no se
 * repiten mientras haya menos personas que colores. Devuelve (id) => color.
 */
export const coloresPorPersona = (ids = []) => {
  const orden = [...new Set(ids)].sort();
  const mapa = new Map(orden.map((id, i) => [id, COLORES_AVATAR[i % COLORES_AVATAR.length]]));
  return (id) => mapa.get(id) ?? COLORES_AVATAR[0];
};

export const pluralize = (n, one, many) => `${fmtNumber(n)} ${n === 1 ? one : many}`;

/** "septiembre de 2026" → "Septiembre de 2026" */
export const fmtMonth = (y, m) => {
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ── Mapas de dominio (02 §20.10) ─────────────────────────────────────────
/** Estados de `pedidos.ped_estado` → etiqueta y tono de StatusBadge. */
export const STATUS = {
  pendiente: { label: 'Pendiente', tone: 'warning' },
  en_proceso: { label: 'En cocina', tone: 'info' },
  cobrado: { label: 'Cobrado', tone: 'success' },
  anulado: { label: 'Anulado', tone: 'danger' },
};

/** metodos_pago.metodo_id → nombre */
export const METODO_PAGO = { met001: 'Efectivo', met002: 'Tarjeta de crédito', met003: 'Tarjeta de débito', met004: 'Transferencia' };
export const METODO_ID = { efectivo: 'met001', credito: 'met002', debito: 'met003', transferencia: 'met004' };
// Colores de texto con contraste ≥ 4.5:1 sobre blanco (MASTER.md): --success y un azul oscurecido
// Colores en tokens CSS (base.css → --metodo-*): un solo lugar y contraste AA verificado
export const METODO_COLOR = { Efectivo: 'var(--metodo-efectivo)', Transferencia: 'var(--metodo-transferencia)', 'Tarjeta de crédito': 'var(--brown-dark)', 'Tarjeta de débito': 'var(--brown-dark)', Mixto: 'var(--metodo-mixto)' };
/** gastos.gast_metodo_pago → etiqueta y color */
export const GASTO_METODO = {
  efectivo: { label: 'Efectivo', color: 'var(--metodo-efectivo)' },
  transferencia: { label: 'Transferencia', color: 'var(--metodo-transferencia)' },
  externo: { label: 'Externo', color: 'var(--metodo-externo)' },
};

/** Texto del método de un pedido cobrado a partir de pagos[] (pago mixto: neto = monto − cambio). */
export const textoMetodoPago = (pagos = []) => {
  if (!pagos?.length) return '—';
  if (pagos.length === 1) return pagos[0].metodo_nombre ?? METODO_PAGO[pagos[0].metodo_id] ?? '—';
  const partes = pagos.map((p) => `${p.metodo_nombre ?? METODO_PAGO[p.metodo_id]} ${dinero(num(p.pago_monto) - num(p.pago_cambio))}`);
  return `Mixto (${partes.join(' + ')})`;
};

/** Quita el prefijo 'PL:' de los pedidos para llevar (05 §0). */
export const sinPL = (s) => (s ?? '').replace(/^PL:/, '');
/** Etiqueta de mesa de un pedido (forma 03 §17.7). */
export const textoMesa = (p) => (p?.es_para_llevar ? 'Para llevar' : `Mesa ${p?.mes_numero ?? '—'}`);
/** Nombre a mostrar de un pedido: cliente_nombre || nombre_usuario || 'Invitado'. */
export const nombrePedido = (p) => p?.nombre_mostrar ?? (sinPL(p?.cliente_nombre ?? p?.ped_nombre_invitado) || p?.nombre_usuario || 'Invitado');

/** Texto sin tildes, en minúsculas y sin espacios en los extremos: búsquedas como el estático (la BD no tiene `unaccent`). */
export const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

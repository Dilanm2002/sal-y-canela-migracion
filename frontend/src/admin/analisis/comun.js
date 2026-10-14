/**
 * Utilidades compartidas por Reportes, Consultas y Gastos (grupo «admin-analisis»).
 * Reglas de 05 §0, §8 y §9: fechas locales de Ecuador, cliente/mesa de un pedido y desglose por método.
 */
import { TZ, addDays, fechaLocalISO, num, parseDate, sinPL, todayEc, METODO_PAGO } from '../../utils/format';
import { RUC_NEGOCIO, REGIMEN_NEGOCIO, DIRECCION_NEGOCIO, TELEFONO_NEGOCIO } from '../../utils/negocio';
import { useEffect, useState } from 'react';

export const LINEA_RUC = `RUC ${RUC_NEGOCIO} · ${REGIMEN_NEGOCIO}`;
export const LINEA_DIRECCION = `${DIRECCION_NEGOCIO} · ${TELEFONO_NEGOCIO}`;

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** AAAA-MM-DD de un valor de fecha de la API (date o timestamp). */
export const soloFecha = (v) => (v ? String(v).slice(0, 10) : '');

/** Hora (0-23) en Ecuador de un timestamp ISO. */
export const horaDe = (iso) => {
  if (!iso) return null;
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(new Date(iso)));
  return Number.isFinite(h) ? h % 24 : null;
};

/** "dd/mm HH:MM" en hora de Ecuador. */
export const fechaHoraCorta = (iso) => {
  if (!iso) return '—';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
};

// ── Períodos de Reportes (05 §8.1) ───────────────────────────────────────

/** Etiqueta del día seleccionado: Hoy / Ayer / "lun 06 oct". */
export const etiquetaDia = (offset, fecha) => {
  if (offset === 0) return 'Hoy';
  if (offset === -1) return 'Ayer';
  return parseDate(fecha).toLocaleDateString('es-EC', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, '');
};

/** Semana laboral lun–vie que contiene hoy: del lunes a hoy, o al viernes si hoy es sábado/domingo. */
export const rangoSemanaLaboral = (hoy = todayEc()) => {
  const dow = parseDate(hoy).getDay(); // 0 = domingo
  const lunes = addDays(hoy, -((dow + 6) % 7));
  const viernes = addDays(lunes, 4);
  return [lunes, dow >= 1 && dow <= 5 ? hoy : viernes];
};

/** "semana del 6 al 10 de octubre" / "del 29 de septiembre al 3 de octubre". */
export const formatRangoFechas = (desde, hasta) => {
  const a = parseDate(desde);
  const b = parseDate(hasta);
  const mes = (d) => d.toLocaleDateString('es-EC', { month: 'long' });
  if (a.getMonth() === b.getMonth()) return `del ${a.getDate()} al ${b.getDate()} de ${mes(b)}`;
  return `del ${a.getDate()} de ${mes(a)} al ${b.getDate()} de ${mes(b)}`;
};

/** Rango del mes desplazado `offset` meses desde hoy: del 1 a hoy (mes actual) o al último día. */
export const rangoMesOffset = (offset, hoy = todayEc()) => {
  const h = parseDate(hoy);
  const ini = new Date(h.getFullYear(), h.getMonth() + offset, 1);
  const fin = offset === 0 ? h : new Date(ini.getFullYear(), ini.getMonth() + 1, 0);
  const mesLargo = ini.toLocaleDateString('es-EC', { month: 'long', year: 'numeric' });
  return {
    desde: fechaLocalISO(ini),
    hasta: offset === 0 ? hoy : fechaLocalISO(fin),
    label: cap(ini.toLocaleDateString('es-EC', { month: 'long' })) + ' ' + ini.getFullYear(),
    mesLargo,
  };
};

/** Lista de fechas AAAA-MM-DD entre desde y hasta (incluidas). */
export const diasEntre = (desde, hasta) => {
  const out = [];
  for (let d = desde; d <= hasta && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
};

// ── Pedidos (05 §0) ──────────────────────────────────────────────────────

export const esParaLlevar = (p) =>
  Boolean(p?.es_para_llevar || p?.ped_para_llevar || p?.ped_nombre_invitado === 'Para llevar' || String(p?.ped_nombre_invitado ?? '').startsWith('PL:'));

/** "Mesa N" o "Para llevar". */
export const mesaDe = (p) => (p?.mes_numero != null ? `Mesa ${p.mes_numero}` : 'Para llevar');

/** Cliente de un pedido cobrado (05 §8.7). */
export const clienteDe = (p) => {
  const inv = p?.ped_nombre_invitado;
  if (esParaLlevar(p)) {
    const n = sinPL(inv);
    return n && n !== 'Para llevar' ? n : p?.cliente_nombre || p?.nombre_usuario || 'Para llevar';
  }
  if (!p?.usu_id) return inv || p?.cliente_nombre || 'Invitado';
  return inv || p?.cliente_nombre || p?.nombre_usuario || p?.usu_nombre || 'Cliente';
};

export const pagosDe = (p) => (Array.isArray(p?.pagos) ? p.pagos : []);
export const metodoNombre = (pg) => pg?.metodo_nombre ?? METODO_PAGO[pg?.metodo_id] ?? 'Sin registrar';

/** Texto del método de pago de un pedido cobrado: "Efectivo" o "Mixto (Efectivo $X + Transferencia $Y)". */
export const metodoDePedido = (p) => {
  const pagos = pagosDe(p);
  if (!pagos.length) return 'Sin registrar';
  if (pagos.length === 1) return metodoNombre(pagos[0]);
  return `Mixto (${pagos.map((pg) => `${metodoNombre(pg)} $${(num(pg.pago_monto) - num(pg.pago_cambio)).toFixed(2)}`).join(' + ')})`;
};

/** Desglose por método (05 §8.8, literal): los mixtos reparten el dinero real y se informan aparte. */
export function desglosePorMetodo(cobrados = []) {
  const porMetodo = {};
  let totalMixtos = 0;
  let cantidadMixtos = 0;
  for (const p of cobrados) {
    const pagos = pagosDe(p);
    if (pagos.length > 1) {
      cantidadMixtos++;
      totalMixtos += num(p.ped_total);
      for (const pg of pagos) {
        const m = metodoNombre(pg);
        (porMetodo[m] ??= { total: 0, cantidad: 0 }).total += num(pg.pago_monto) - num(pg.pago_cambio);
      }
    } else {
      const m = pagos[0] ? metodoNombre(pagos[0]) : 'Sin registrar';
      const b = (porMetodo[m] ??= { total: 0, cantidad: 0 });
      b.total += num(p.ped_total);
      b.cantidad += 1;
    }
  }
  if (cantidadMixtos) porMetodo.Mixto = { total: totalMixtos, cantidad: cantidadMixtos };
  return porMetodo;
}

/** Σ cantidad de las líneas de un pedido. */
export const itemsDe = (p) => (Array.isArray(p?.items) ? p.items.reduce((s, i) => s + num(i.cantidad), 0) : num(p?.num_items));

/** true cuando el viewport es angosto (≤ px). */
export function useAngosto(px = 640) {
  const q = `(max-width: ${px}px)`;
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return undefined;
    const fn = () => setM(mq.matches);
    fn();
    mq.addEventListener?.('change', fn);
    return () => mq.removeEventListener?.('change', fn);
  }, [q]);
  return Boolean(m);
}

/** "$12.50" o "−$12.50". */
export const dineroSigno = (n) => (num(n) < 0 ? `−$${Math.abs(num(n)).toFixed(2)}` : `$${num(n).toFixed(2)}`);

/**
 * Construye una hoja de xlsx-js-style a partir de filas de celdas (objetos de `cell()` o null).
 * Rellena `t` donde falte (texto) y calcula el rango.
 */
export function hojaDesdeFilas(XLSX, filas, { cols, alturas } = {}) {
  const ws = {};
  let maxC = 0;
  filas.forEach((fila, r) => {
    (fila ?? []).forEach((c, ci) => {
      if (!c) return;
      const celda = { ...c };
      if (celda.t == null) {
        celda.t = typeof celda.v === 'number' ? 'n' : 's';
        if (celda.v == null) celda.v = '';
      }
      ws[XLSX.utils.encode_cell({ r, c: ci })] = celda;
      if (ci > maxC) maxC = ci;
    });
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, filas.length - 1), c: maxC } });
  if (cols) ws['!cols'] = cols.map((wch) => ({ wch }));
  if (alturas) ws['!rows'] = alturas.map((hpt) => (hpt ? { hpt } : {}));
  return ws;
}

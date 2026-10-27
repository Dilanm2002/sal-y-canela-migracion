import { BadRequestException } from '@nestjs/common';
import { hoyEc, inicioMes, sumarDias, ZONA_EC } from '../../common/utils/fechas';

/**
 * Lógica pura de Reportes (sin base): rangos por defecto, desglose por método de pago (05 §8.8),
 * textos de cliente/mesa/método (05 §0) y agregados para el Excel y el Control de Caja.
 * Todo lo de aquí tiene pruebas en reportes.calculos.spec.ts.
 */

// ─── Tipos de las filas que devuelve ReportesService ──────────────────────────────────────────

export interface PagoFila {
  metodo_id: string;
  metodo_nombre: string | null;
  pago_monto: string | number;
  pago_cambio: string | number;
}

export interface ItemCobrado {
  cantidad: number;
  subtotal: string | number;
  plat_nombre: string | null;
  cat_nombre: string | null;
}

export interface PedidoCobrado {
  ped_id: string;
  ped_total: string | number;
  ped_fecha: string;
  ped_cobrado_en: Date | string | null;
  ped_nombre_invitado: string | null;
  usu_id: string | null;
  nombre_usuario?: string | null;
  ped_creado_rol: string | null;
  ped_para_llevar?: boolean | null;
  mes_numero: number | null;
  items: ItemCobrado[];
  fact_numero: string | null;
  pagos: PagoFila[];
}

export interface PedidoAnulado {
  ped_id: string;
  ped_total: string | number;
  ped_fecha: string;
  ped_anulado_en: Date | string | null;
  ped_motivo_anulacion: string | null;
  ped_nombre_invitado: string | null;
  usu_id: string | null;
  nombre_usuario?: string | null;
  ped_para_llevar?: boolean | null;
  ped_anulado_por: string | null;
  anulado_por_nombre: string | null;
  mes_numero: number | null;
}

export interface DatosPeriodo {
  desde: string;
  hasta: string;
  cobrados: PedidoCobrado[];
  anulados: PedidoAnulado[];
  gastos: { negocio: number; externos: number };
  /** Ediciones de pedidos (quién cambió qué y cuándo); el Excel no las usa. */
  modificaciones?: ModificacionPedido[];
}

export interface ModificacionPedido {
  ped_id: string;
  fecha: string;
  detalle: string | null;
  usu_id: string;
  modificado_por_nombre: string | null;
  tomado_por_id: string | null;
  tomado_por_nombre: string | null;
  ped_estado: string;
  ped_para_llevar: boolean;
  ped_nombre_invitado: string | null;
  mes_numero: number | null;
}

export interface PedidoCuadre {
  ped_id: string;
  ped_estado: string;
  ped_total: string | number;
  pagos: PagoFila[];
}

// ─── Utilidades numéricas y de fecha ──────────────────────────────────────────────────────────

/** Redondeo a centavos (acepta numeric como string). */
export const r2 = (v: unknown): number => Math.round((Number(v ?? 0) || 0) * 100) / 100;

/**
 * Rango validado: completa lo que falte con los valores por defecto y exige `desde <= hasta`
 * (comparación de texto válida para AAAA-MM-DD).
 */
export const MAX_DIAS_RANGO = 731;

export function resolverRango(q: { desde?: string; hasta?: string }, porDefecto: { desde: string; hasta: string }) {
  const desde = q.desde ?? porDefecto.desde;
  const hasta = q.hasta ?? porDefecto.hasta;
  if (desde > hasta) throw new BadRequestException('"Desde" no puede ser posterior a "Hasta".');
  // Tope de 2 años: un rango sin límite carga todas las ventas y bloquea la API mientras arma el Excel
  if (sumarDias(desde, MAX_DIAS_RANGO) < hasta) throw new BadRequestException(`El rango no puede superar ${MAX_DIAS_RANGO} días (2 años). Divide la consulta en partes.`);
  return { desde, hasta };
}

/** Rango por defecto de los 8 reportes heredados (03 §10): últimos 30 días hasta hoy en Ecuador. */
export const rangoUltimos30 = (hoy: string = hoyEc()) => ({ desde: sumarDias(hoy, -30), hasta: hoy });

/** Rango por defecto de Consultas (05 §9.1): del 1 del mes actual a hoy. */
export const rangoMesActual = (hoy: string = hoyEc()) => ({ desde: inicioMes(hoy), hasta: hoy });

/** Rango por defecto de /reports/periodo (pestaña "hoy"): solo hoy. */
export const rangoHoy = (hoy: string = hoyEc()) => ({ desde: hoy, hasta: hoy });

const FMT_FECHA_HORA = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA_EC,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** 'dd/mm/yyyy HH:MM' en hora de Ecuador ('' si no hay fecha). */
export function fechaHoraEc(v: Date | string | null | undefined): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return FMT_FECHA_HORA.format(d).replace(',', '').replace(/ 24:/, ' 00:');
}

// ─── Reglas de presentación del sitio estático (05 §0) ────────────────────────────────────────

/** Para llevar: bandera nueva o la convención de producción en `ped_nombre_invitado`. */
export const esParaLlevar = (p: { ped_para_llevar?: boolean | null; ped_nombre_invitado: string | null }): boolean =>
  !!p.ped_para_llevar || p.ped_nombre_invitado === 'Para llevar' || (p.ped_nombre_invitado ?? '').startsWith('PL:');

/** Nombre a mostrar sin el prefijo `PL:`. */
export const sinPrefijoPl = (n: string | null | undefined): string => (n ?? '').replace(/^PL:\s*/, '').trim();

/** `Mesa N` o `Para llevar` (si es para llevar o no tiene mesa). */
export const mesaTexto = (p: { mes_numero: number | null; ped_para_llevar?: boolean | null; ped_nombre_invitado: string | null }): string =>
  p.mes_numero != null && !esParaLlevar(p) ? `Mesa ${p.mes_numero}` : 'Para llevar';

/**
 * Cliente (05 §8.7): para llevar → nombre sin `PL:`; sin cuenta → nombre del invitado;
 * con cuenta → `ped_nombre_invitado` o el nombre de la cuenta.
 */
export function clienteTexto(p: {
  ped_nombre_invitado: string | null;
  usu_id: string | null;
  nombre_usuario?: string | null;
  ped_para_llevar?: boolean | null;
}): string {
  if (esParaLlevar(p)) {
    const n = sinPrefijoPl(p.ped_nombre_invitado);
    return n && n !== 'Para llevar' ? n : (p.usu_id && p.nombre_usuario) || 'Para llevar';
  }
  if (!p.usu_id) return (p.ped_nombre_invitado ?? '').trim() || 'Invitado';
  return (p.ped_nombre_invitado ?? '').trim() || (p.nombre_usuario ?? '').trim() || '—';
}

const neto = (pg: PagoFila) => r2(Number(pg.pago_monto) - Number(pg.pago_cambio));

/** `Efectivo`, `Mixto (Efectivo $X.XX + Transferencia $Y.YY)` o `Sin registrar`. */
export function metodoPagoTexto(pagos: PagoFila[] = []): string {
  if (pagos.length === 0) return 'Sin registrar';
  if (pagos.length === 1) return pagos[0].metodo_nombre ?? 'Sin registrar';
  return `Mixto (${pagos.map((pg) => `${pg.metodo_nombre ?? 'Sin registrar'} $${neto(pg).toFixed(2)}`).join(' + ')})`;
}

// ─── Agregados ────────────────────────────────────────────────────────────────────────────────

export type DesgloseMetodo = Record<string, { total: number; cantidad: number }>;

/**
 * Desglose por método de pago (05 §8.8, literal): un pago mixto reparte el dinero real (neto =
 * monto − cambio) entre sus métodos SIN sumar cantidad; además se informa la fila `Mixto`.
 */
export function desglosePorMetodo(cobrados: { ped_total: string | number; pagos: PagoFila[] }[]): DesgloseMetodo {
  const porMetodo: DesgloseMetodo = {};
  let totalMixtos = 0;
  let cantidadMixtos = 0;
  for (const p of cobrados) {
    const pagos = p.pagos ?? [];
    if (pagos.length > 1) {
      cantidadMixtos++;
      totalMixtos += Number(p.ped_total);
      for (const pg of pagos) {
        const m = pg.metodo_nombre ?? 'Sin registrar';
        (porMetodo[m] ??= { total: 0, cantidad: 0 }).total += Number(pg.pago_monto) - Number(pg.pago_cambio);
      }
    } else {
      const m = pagos[0]?.metodo_nombre ?? 'Sin registrar';
      const b = (porMetodo[m] ??= { total: 0, cantidad: 0 });
      b.total += Number(p.ped_total);
      b.cantidad += 1;
    }
  }
  if (cantidadMixtos) porMetodo['Mixto'] = { total: totalMixtos, cantidad: cantidadMixtos };
  for (const k of Object.keys(porMetodo)) porMetodo[k].total = r2(porMetodo[k].total);
  return porMetodo;
}

/** Desglose como lista ordenada por total desc (Excel y respuestas). */
export const desgloseOrdenado = (d: DesgloseMetodo) =>
  Object.entries(d)
    .map(([metodo, v]) => ({ metodo, cantidad: v.cantidad, total: v.total }))
    .sort((a, b) => b.total - a.total);

/** KPIs de la pestaña Reportes (05 §8.3). */
export function kpisPeriodo(d: Pick<DatosPeriodo, 'cobrados' | 'anulados' | 'gastos'>) {
  const ingresos = r2(d.cobrados.reduce((s, p) => s + Number(p.ped_total), 0));
  const pedidos = d.cobrados.length;
  const gastos = r2(d.gastos.negocio);
  return {
    ingresos,
    pedidos_cobrados: pedidos,
    promedio_por_pedido: pedidos ? r2(ingresos / pedidos) : 0,
    gastos,
    gastos_externos: r2(d.gastos.externos),
    ganancia_neta: r2(ingresos - gastos),
    pedidos_anulados: d.anulados.length,
    valor_anulado: r2(d.anulados.reduce((s, p) => s + Number(p.ped_total), 0)),
  };
}

/** Todos los productos vendidos: unidades e ingresos, ordenados por ingresos desc (05 §8.10 hoja 4). */
export function productosVendidos(cobrados: PedidoCobrado[]) {
  const mapa = new Map<string, { producto: string; unidades: number; ingresos: number }>();
  for (const p of cobrados) {
    for (const it of p.items ?? []) {
      const nombre = it.plat_nombre ?? 'Sin nombre';
      const f = mapa.get(nombre) ?? { producto: nombre, unidades: 0, ingresos: 0 };
      f.unidades += Number(it.cantidad) || 0;
      f.ingresos += Number(it.subtotal) || 0;
      mapa.set(nombre, f);
    }
  }
  return [...mapa.values()].map((f) => ({ ...f, ingresos: r2(f.ingresos) })).sort((a, b) => b.ingresos - a.ingresos || b.unidades - a.unidades);
}

/** Ventas por categoría (`Sin categoría` si falta), ordenadas por ingresos desc (05 §8.6 / hoja 5). */
export function ventasPorCategoria(cobrados: PedidoCobrado[]) {
  const mapa = new Map<string, { categoria: string; unidades: number; ingresos: number }>();
  for (const p of cobrados) {
    for (const it of p.items ?? []) {
      const cat = it.cat_nombre || 'Sin categoría';
      const f = mapa.get(cat) ?? { categoria: cat, unidades: 0, ingresos: 0 };
      f.unidades += Number(it.cantidad) || 0;
      f.ingresos += Number(it.subtotal) || 0;
      mapa.set(cat, f);
    }
  }
  return [...mapa.values()].map((f) => ({ ...f, ingresos: r2(f.ingresos) })).sort((a, b) => b.ingresos - a.ingresos || b.unidades - a.unidades);
}

/** Unidades de un pedido (Σ cantidad de sus líneas). */
export const unidadesPedido = (p: { items?: ItemCobrado[] }) => (p.items ?? []).reduce((s, it) => s + (Number(it.cantidad) || 0), 0);

/**
 * Resumen del Control de Caja (05 §8.9): creados, cobrados, pendientes (pendiente + en_proceso),
 * anulados y Diferencia = creados − cobrados − anulados (✓ 0 cuando todo se cobró o anuló).
 * `recibidoEfectivo` = Σ `pago_monto` de las filas Efectivo (lo que entregó el cliente, sin restar cambio).
 */
export function resumenCuadre(pedidos: PedidoCuadre[], gastos: { gast_monto: string | number; gast_metodo_pago: string }[]) {
  const creados = pedidos.length;
  const cobrados = pedidos.filter((p) => p.ped_estado === 'cobrado');
  const anulados = pedidos.filter((p) => p.ped_estado === 'anulado').length;
  const pendientes = pedidos.filter((p) => p.ped_estado === 'pendiente' || p.ped_estado === 'en_proceso').length;
  const gastosPorMetodo = { efectivo: 0, transferencia: 0, externo: 0 } as Record<string, number>;
  for (const g of gastos) gastosPorMetodo[g.gast_metodo_pago] = r2((gastosPorMetodo[g.gast_metodo_pago] ?? 0) + Number(g.gast_monto));
  const recibidoEfectivo = r2(
    cobrados.reduce((s, p) => s + (p.pagos ?? []).filter((pg) => pg.metodo_nombre === 'Efectivo').reduce((a, pg) => a + Number(pg.pago_monto), 0), 0),
  );
  return {
    creados,
    cobrados: cobrados.length,
    pendientes,
    anulados,
    diferencia: creados - cobrados.length - anulados,
    total_cobrado: r2(cobrados.reduce((s, p) => s + Number(p.ped_total), 0)),
    recibido_efectivo: recibidoEfectivo,
    gastos: gastosPorMetodo,
    por_metodo: desgloseOrdenado(desglosePorMetodo(cobrados)),
  };
}

/** Nombre del archivo del Excel de Reportes (05 §8.10). */
export function nombreArchivoReporte(periodo: string | undefined, desde: string, hasta: string): string {
  if (!periodo) return `reporte_${desde}_${hasta}.xlsx`;
  return `sal-y-canela-reporte-${periodo}-${desde}${periodo !== 'hoy' ? `_a_${hasta}` : ''}.xlsx`;
}

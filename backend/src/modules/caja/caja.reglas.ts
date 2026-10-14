import { BadRequestException } from '@nestjs/common';
import { num } from '../../common/db/db.service';
import { esFechaValida } from '../../common/utils/validators';
import { sumarDias } from '../../common/utils/fechas';

/**
 * Reglas puras de caja (sin base de datos), probadas en caja.reglas.spec.ts.
 * Topes del sitio estático: gasto 0.01..999.99, cierre 0..5000 (`_CC_MAX`), notas ≤ 200.
 */
export const METODOS_GASTO = ['efectivo', 'transferencia', 'externo'] as const;
export type MetodoGasto = (typeof METODOS_GASTO)[number];

export const GASTO_MIN = 0.01;
export const GASTO_MAX = 999.99;
export const CIERRE_MAX = 5000;
export const NOTAS_MAX = 200;
/** Días hacia atrás que lista GET /gastos cuando no llega `desde`. */
export const DIAS_GASTOS_POR_DEFECTO = 30;

/** Método de pago `efectivo` en `metodos_pago` (03 §6: cierre y resumen). */
export const MET_EFECTIVO = 'met001';
export const MET_TRANSFERENCIA = 'met004';

/**
 * Cierre de caja (03 §6, 05 §7.5): esperado = fondo inicial + efectivo neto de ventas − gastos
 * pagados en efectivo; diferencia = contado − esperado. Todo redondeado a 2 decimales.
 */
export function calcularCierre(e: { fondoInicial: number; efectivoVentas: unknown; gastosCaja: unknown; efectivoContado: number }) {
  const efectivoVentas = num(e.efectivoVentas);
  const gastosCaja = num(e.gastosCaja);
  const esperado = num(num(e.fondoInicial) + efectivoVentas - gastosCaja);
  const diferencia = num(num(e.efectivoContado) - esperado);
  return { efectivoVentas, gastosCaja, esperado, diferencia };
}

/**
 * Rango de GET /gastos: por defecto los últimos 30 días hasta hoy (Ecuador).
 * Lanza 400 si alguna fecha no es válida o si `desde` > `hasta`.
 */
export function rangoGastos(hoy: string, desde?: string, hasta?: string): { desde: string; hasta: string } {
  if (desde !== undefined && !esFechaValida(desde)) throw new BadRequestException('desde debe ser una fecha con formato AAAA-MM-DD');
  if (hasta !== undefined && !esFechaValida(hasta)) throw new BadRequestException('hasta debe ser una fecha con formato AAAA-MM-DD');
  const h = hasta ?? (desde && desde > hoy ? desde : hoy);
  const d = desde ?? sumarDias(h, -DIAS_GASTOS_POR_DEFECTO);
  if (d > h) throw new BadRequestException('desde no puede ser posterior a hasta');
  return { desde: d, hasta: h };
}

/** Fecha y hora con que se registra un gasto: lo que llegó o "ahora" en Ecuador (D10). */
export function fechaHoraGasto(hoy: string, ahora: string, fecha?: string, hora?: string): { fecha: string; hora: string } {
  const f = fecha ?? hoy;
  if (f > hoy) throw new BadRequestException('fecha no puede ser posterior a hoy');
  return { fecha: f, hora: normalizarHora(hora) ?? ahora };
}

/** 'HH:MM' → 'HH:MM:00'; 'HH:MM:SS' tal cual; undefined si no llegó. */
export function normalizarHora(hora?: string): string | undefined {
  if (hora === undefined) return undefined;
  return /^\d{2}:\d{2}$/.test(hora) ? `${hora}:00` : hora;
}

/** Solo se pueden borrar los gastos del día de hoy (17.2). */
export const esGastoDeHoy = (gastFecha: string, hoy: string): boolean => gastFecha === hoy;

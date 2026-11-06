import { sumarDias } from '../../common/utils/fechas';

/**
 * Multa por no registrar el menú del día: $0.50 a cada empleado que trabajó (marcó entrada) un día
 * hábil sin menú registrado. Hay gracia hasta el siguiente día hábil: el menú del lunes se puede
 * registrar hasta el martes y el del viernes hasta el lunes (sábado y domingo no cuentan).
 */
export const MULTA_MENU_DIA = 0.5;
/** Se multa desde esta semana (decisión del 06/11/2026): lunes 2 de noviembre de 2026. */
export const MULTAS_MENU_DESDE = '2026-11-02';

/** 0 = domingo … 6 = sábado, de una fecha 'YYYY-MM-DD'. */
const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
export const esHabil = (fecha: string) => diaSemana(fecha) >= 1 && diaSemana(fecha) <= 5;

export function siguienteHabil(fecha: string): string {
  let f = sumarDias(fecha, 1);
  while (!esHabil(f)) f = sumarDias(f, 1);
  return f;
}

export function anteriorHabil(fecha: string): string {
  let f = sumarDias(fecha, -1);
  while (!esHabil(f)) f = sumarDias(f, -1);
  return f;
}

/** ¿Todavía se puede registrar (o corregir) el menú de `fecha`? Hoy, el futuro, o el día hábil anterior. */
export const menuEditable = (fecha: string, hoy: string) => fecha >= hoy || fecha === anteriorHabil(hoy);

/** Días hábiles desde MULTAS_MENU_DESDE cuyo plazo (el siguiente día hábil) ya terminó antes de `hoy`. */
export function diasVencidos(hoy: string, desde = MULTAS_MENU_DESDE): string[] {
  const dias: string[] = [];
  for (let f = desde; siguienteHabil(f) < hoy; f = sumarDias(f, 1)) if (esHabil(f)) dias.push(f);
  return dias;
}

/** «lunes 02/11/2026» */
export function textoDia(fecha: string): string {
  const nombres = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const [a, m, d] = fecha.split('-');
  return `${nombres[diaSemana(fecha)]} ${d}/${m}/${a}`;
}

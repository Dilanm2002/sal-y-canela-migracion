import { sumarDias } from '../../common/utils/fechas';

/**
 * Multa por no registrar el menú del día: $0.50 a cada empleado que trabajó (marcó entrada) un día
 * hábil sin menú registrado. Hay gracia hasta el siguiente día hábil: el menú del lunes se puede
 * registrar hasta el martes y el del viernes hasta el lunes (sábado y domingo no cuentan).
 */
export const MULTA_MENU_DIA = 0.5;
/** Se multa desde esta semana (decisión del 06/11/2026): lunes 2 de noviembre de 2026. */
export const MULTAS_MENU_DESDE = '2026-11-02';
/**
 * La gracia del día siguiente rige desde el viernes 6/11/2026, cuando se creó la regla. Los días de
 * esta semana anteriores (lunes a jueves) se multan sin gracia: así lo pidió el administrador.
 */
export const GRACIA_DESDE = '2026-11-06';

/**
 * Feriados (no se trabajó): no hay multa por menú ese día y no cuentan como día hábil para el plazo.
 * Agregar aquí cada feriado que caiga entre lunes y viernes (copia igual en frontend/src/utils/multasMenu.js).
 */
export const FERIADOS: readonly string[] = ['2026-11-20'];

/** 0 = domingo … 6 = sábado, de una fecha 'YYYY-MM-DD'. */
const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
/** Lunes a viernes que no sea feriado. */
export const esHabil = (fecha: string) => diaSemana(fecha) >= 1 && diaSemana(fecha) <= 5 && !FERIADOS.includes(fecha);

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

/**
 * Días hábiles desde `desde` cuyo plazo ya terminó antes de `hoy`: el siguiente día hábil o, si son
 * anteriores a `graciaDesde`, el mismo día (sin gracia).
 */
export function diasVencidos(hoy: string, desde = MULTAS_MENU_DESDE, graciaDesde = GRACIA_DESDE): string[] {
  const dias: string[] = [];
  for (let f = desde; f < hoy; f = sumarDias(f, 1)) {
    if (esHabil(f) && (f < graciaDesde || siguienteHabil(f) < hoy)) dias.push(f);
  }
  return dias;
}

/** «lunes 02/11/2026» */
export function textoDia(fecha: string): string {
  const nombres = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const [a, m, d] = fecha.split('-');
  return `${nombres[diaSemana(fecha)]} ${d}/${m}/${a}`;
}

import { addDays, parseDate } from './format.js';

/**
 * Multa por menú del día sin registrar (igual que backend/src/modules/catalogo/multas-menu.reglas.ts):
 * $0.50 a cada empleado que trabajó ese día; hay gracia hasta el siguiente día hábil (lunes a viernes).
 */
export const MULTA_MENU_DIA = 0.5;

const esHabil = (fecha) => { const d = parseDate(fecha).getDay(); return d >= 1 && d <= 5; };

export function anteriorHabil(fecha) {
  let f = addDays(fecha, -1);
  while (!esHabil(f)) f = addDays(f, -1);
  return f;
}

/** ¿Todavía se puede registrar o corregir el menú de `fecha`? Hoy, el futuro o el día hábil anterior. */
export const menuEditable = (fecha, hoy) => fecha >= hoy || fecha === anteriorHabil(hoy);

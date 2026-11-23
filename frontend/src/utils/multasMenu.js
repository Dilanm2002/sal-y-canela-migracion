import { addDays, parseDate } from './format.js';

/**
 * Multa por menú del día sin registrar (igual que backend/src/modules/catalogo/multas-menu.reglas.ts):
 * $0.50 a cada empleado que trabajó ese día; hay gracia hasta el siguiente día hábil (lunes a viernes).
 */
export const MULTA_MENU_DIA = 0.5;
/** Desde este día hay gracia; los anteriores (lunes a jueves de la primera semana) ya se multaron. */
export const GRACIA_DESDE = '2026-11-06';

/** Feriados (no se trabajó): sin multa ni aviso de menú faltante. Igual que el backend (FERIADOS). */
export const FERIADOS = ['2026-11-20'];

const esHabil = (fecha) => { const d = parseDate(fecha).getDay(); return d >= 1 && d <= 5 && !FERIADOS.includes(fecha); };

export function anteriorHabil(fecha) {
  let f = addDays(fecha, -1);
  while (!esHabil(f)) f = addDays(f, -1);
  return f;
}

/** ¿Todavía se puede registrar o corregir el menú de `fecha`? Hoy, el futuro o el día hábil anterior. */
/** ¿Registrar hoy el menú de `fecha` todavía evita la multa? Solo con gracia y dentro del plazo. */
export const evitaMulta = (fecha, hoy) => fecha >= GRACIA_DESDE && menuEditable(fecha, hoy);

export const menuEditable = (fecha, hoy) => fecha >= hoy || fecha === anteriorHabil(hoy);

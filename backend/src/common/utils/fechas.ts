/**
 * Fechas de negocio en hora de Ecuador (D10). NUNCA uses `new Date().toISOString().slice(0,10)`
 * (después de las 19:00 ya es "mañana" en UTC) ni CURRENT_DATE/LOCALTIME en SQL (Neon corre en
 * UTC y su pooler no conserva SET TIME ZONE). Dentro del SQL usa `HOY_EC` de db.service.ts.
 */
export const ZONA_EC = 'America/Guayaquil';

const FMT_FECHA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_EC });
const FMT_HORA = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA_EC, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** 'YYYY-MM-DD' de hoy (o de `d`) en Ecuador. */
export const hoyEc = (d: Date = new Date()): string => FMT_FECHA.format(d);

/** 'HH:MM:SS' de ahora (o de `d`) en Ecuador. */
export const horaEc = (d: Date = new Date()): string => FMT_HORA.format(d).replace(/^24:/, '00:');

/** Suma días a una fecha 'YYYY-MM-DD' (sin problemas de horario: opera al mediodía UTC). */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana de `fecha` ('YYYY-MM-DD'). */
export function inicioSemana(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // lunes = 0
  return sumarDias(fecha, -dow);
}

/** Primer día del mes de `fecha`. */
export const inicioMes = (fecha: string): string => `${fecha.slice(0, 7)}-01`;

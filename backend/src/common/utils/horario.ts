import { ZONA_EC, horaEc } from './fechas';

/**
 * Horario de atención (el mismo de la landing y del pie de página: Lun – Vie · 7 am – 6 pm, hora de
 * Ecuador). Fuera de él los clientes no pueden enviar pedidos; el personal sí (puede atender un
 * poco antes o después del horario publicado).
 */
export const HORARIO_ATENCION = { dias: [1, 2, 3, 4, 5], abre: '07:00', cierra: '18:00' } as const;
export const TEXTO_HORARIO = 'de lunes a viernes, de 7:00 a 18:00';

const FMT_DIA = new Intl.DateTimeFormat('en-US', { timeZone: ZONA_EC, weekday: 'short' });
const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** ¿El local está abierto en `d` (por defecto, ahora) en hora de Ecuador? */
export function estaAbierto(d: Date = new Date()): boolean {
  const dia = DIAS.indexOf(FMT_DIA.format(d));
  const hhmm = horaEc(d).slice(0, 5);
  return (HORARIO_ATENCION.dias as readonly number[]).includes(dia) && hhmm >= HORARIO_ATENCION.abre && hhmm < HORARIO_ATENCION.cierra;
}

/**
 * PEDIDOS_SIN_HORARIO=true desactiva la regla (pruebas automáticas y desarrollo local, o una
 * apertura especial sin cambiar el código).
 */
export const pedidosSinHorario = (): boolean => process.env.PEDIDOS_SIN_HORARIO === 'true';

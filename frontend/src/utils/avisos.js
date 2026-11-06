/** Llegó un aviso nuevo (p. ej. la multa con el pedido recién creado): la campanita se actualiza. */
export const EVENTO_AVISO = 'sc:aviso-personal';
/** Cambió el estado leído/no leído. */
export const EVENTO_AVISOS_CAMBIO = 'sc:avisos-cambio';
/** Marcó entrada o salida en este dispositivo: «Mi trabajo» se recarga. */
export const EVENTO_ASISTENCIA = 'sc:asistencia-marcada';
export const avisarNuevo = () => window.dispatchEvent(new Event(EVENTO_AVISO));

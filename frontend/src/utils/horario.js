import { useEffect, useState } from 'react';
import { TZ } from './format.js';

/**
 * Horario de atención (igual que el backend, common/utils/horario.ts, y que HORARIO_NEGOCIO):
 * lunes a viernes de 7:00 a 18:00, hora de Ecuador. Fuera de él los clientes no pueden enviar
 * pedidos (el servidor también los rechaza); el personal sí.
 */
export const HORARIO_ATENCION = { dias: [1, 2, 3, 4, 5], abre: '07:00', cierra: '18:00' };
export const TEXTO_HORARIO = 'de lunes a viernes, de 7:00 a 18:00';

const FMT = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DIAS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** ¿El local está abierto en `d` (por defecto, ahora) en hora de Ecuador? */
export function estaAbierto(d = new Date()) {
  const p = Object.fromEntries(FMT.formatToParts(d).map((x) => [x.type, x.value]));
  const hhmm = `${p.hour}:${p.minute}`;
  return HORARIO_ATENCION.dias.includes(DIAS.indexOf(p.weekday)) && hhmm >= HORARIO_ATENCION.abre && hhmm < HORARIO_ATENCION.cierra;
}

// Solo la compilación de las pruebas en el navegador (e2e) lo activa: corren a cualquier hora
const SIN_HORARIO = import.meta.env?.VITE_PEDIDOS_SIN_HORARIO === 'true';

/** Abierto o cerrado, revisado cada 30 s (el aviso aparece y desaparece solo al llegar la hora). */
export function useAbierto() {
  const [abierto, setAbierto] = useState(() => SIN_HORARIO || estaAbierto());
  useEffect(() => {
    if (SIN_HORARIO) return undefined;
    const id = setInterval(() => setAbierto(estaAbierto()), 30_000);
    return () => clearInterval(id);
  }, []);
  return abierto;
}

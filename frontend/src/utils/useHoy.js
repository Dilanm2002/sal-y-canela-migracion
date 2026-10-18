import { useEffect, useRef, useState } from 'react';
import { todayEc } from './format';

/**
 * Fecha de hoy (Ecuador) que se actualiza sola al pasar la medianoche (revisa cada minuto y al volver
 * a la pestaña). `alCambiar(nuevoHoy, hoyAnterior)` se llama una vez cuando empieza el día nuevo:
 * las pantallas lo usan para volver a «Hoy» y no seguir mostrando los datos de ayer.
 */
export function useHoy(alCambiar) {
  const [hoy, setHoy] = useState(todayEc);
  const cb = useRef(alCambiar);
  cb.current = alCambiar;
  useEffect(() => {
    const revisar = () => {
      const h = todayEc();
      setHoy((prev) => {
        if (prev !== h) cb.current?.(h, prev);
        return h;
      });
    };
    const t = setInterval(revisar, 60_000);
    const vis = () => { if (document.visibilityState === 'visible') revisar(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  return hoy;
}

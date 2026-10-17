import { useEffect, useState } from 'react';
import { Empleados } from '../../api/client';
import { coloresPorPersona } from '../../utils/format';

/** Lista compartida (una petición por sesión de página): ids del personal → color, igual que en Empleados. */
let cache = null;
let enCurso = null;
const subs = new Set();

/** (usuId) => color de esa persona; mismo reparto que la tabla de Empleados y Nómina. */
export function useColorPersonal() {
  const [, forzar] = useState(0);
  useEffect(() => {
    const f = () => forzar((n) => n + 1);
    subs.add(f);
    if (!cache && !enCurso) {
      enCurso = Empleados.personal()
        .then((r) => { cache = coloresPorPersona((r ?? []).map((x) => x.usu_id)); })
        .catch(() => { cache = coloresPorPersona([]); })
        .finally(() => { enCurso = null; subs.forEach((g) => g()); });
    }
    return () => subs.delete(f);
  }, []);
  return (usuId) => (cache && usuId ? cache(usuId) : null);
}

import { useEffect, useState } from 'react';

/**
 * Pantalla de carga única (verificar sesión, abrir una sección): tarjeta centrada con el logo y un
 * anillo. Si tarda, explica que el servidor gratuito se está despertando y cuánto puede tardar.
 * Mientras se ve, la ventana de actividad no aparece (`data-pantalla-carga`): un solo aviso.
 */
export default function PantallaCarga({ titulo = 'Conectando con el servidor' }) {
  const [fase, setFase] = useState(0); // 0: normal · 1: tarda · 2: tarda mucho
  useEffect(() => {
    const t1 = setTimeout(() => setFase(1), 3000);
    const t2 = setTimeout(() => setFase(2), 12000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);
  return (
    <div className="pcarga" data-pantalla-carga role="status" aria-live="polite">
      <div className="pcarga__card">
        <div className="pcarga__logo" aria-hidden="true">Sal <span>y</span> Canela</div>
        <span className="pcarga__anillo" aria-hidden="true" />
        <strong className="pcarga__titulo">{titulo}…</strong>
        <span className="pcarga__sub">
          {fase === 0 && 'Preparando tu pantalla.'}
          {fase === 1 && 'El servidor se está despertando. Puede tardar unos segundos.'}
          {fase === 2 && 'Casi listo: la primera conexión del día puede tardar hasta un minuto.'}
        </span>
        <span className="pcarga__barra" aria-hidden="true"><span /></span>
      </div>
    </div>
  );
}

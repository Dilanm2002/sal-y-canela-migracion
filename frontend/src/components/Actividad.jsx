import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, CloudOff, WifiOff } from 'lucide-react';
import { actividad } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

/**
 * Cuándo aparece la ventana con el círculo: al guardar (POST/PUT/…) casi enseguida; al solo cargar
 * datos, únicamente si tarda (las recargas de fondo de cada 30 s no la muestran).
 */
const GUARDAR_MS = 150;
const CARGAR_MS = 1200;
const LENTO_MS = 4000;
const CORTE_MS = 8000;
const EXITO_MS = 1800;

/** ¿Está el navegador con internet? (online/offline del sistema) */
function useEnLinea() {
  const [enLinea, setEnLinea] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setEnLinea(true);
    const off = () => setEnLinea(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return enLinea;
}

/**
 * Lo que está pasando, siempre a la vista:
 * - Ventana flotante con un círculo girando mientras se guarda (o se carga algo que tarda).
 * - Si tarda, explica que el servidor gratuito se «duerme» y la primera petición puede demorar.
 * - Aviso sin internet y, para el personal, si la conexión en vivo lleva cortada más de unos segundos.
 */
export default function Actividad() {
  const { enCurso, escrituras, desde, exito } = useSyncExternalStore(actividad.subscribe, actividad.get);
  const [verExito, setVerExito] = useState(null);
  const enLinea = useEnLinea();
  const { isStaff } = useAuth();
  const { estado } = useRealtime();
  const [visible, setVisible] = useState(false);
  const [lento, setLento] = useState(false);
  const [corteLargo, setCorteLargo] = useState(false);

  useEffect(() => {
    if (!enCurso) { setVisible(false); setLento(false); return undefined; }
    const transcurrido = Date.now() - desde;
    const t1 = setTimeout(() => setVisible(true), Math.max(0, (escrituras ? GUARDAR_MS : CARGAR_MS) - transcurrido));
    const t2 = setTimeout(() => setLento(true), Math.max(0, LENTO_MS - transcurrido));
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [enCurso, escrituras, desde]);

  // Al terminar bien una escritura: círculo verde con ✓ y el mensaje (o «Guardado»), un momento
  useEffect(() => {
    if (!exito) return undefined;
    // El éxito solo se omite si enseguida se abre una ventana de resultado propia (p. ej. «Pedido cobrado»)
    setVerExito({ ...exito, conModal: !!document.querySelector('.postcobro') });
    const t0 = setTimeout(() => setVerExito((v) => (v?.id === exito.id && document.querySelector('.postcobro') ? { ...v, conModal: true } : v)), 60);
    const t = setTimeout(() => setVerExito((v) => (v?.id === exito.id ? null : v)), EXITO_MS);
    return () => { clearTimeout(t); clearTimeout(t0); };
  }, [exito]);
  // «Guardando…» siempre en el mismo lugar, haya o no una ventana abierta (un solo indicador en todo el sistema)
  const trabajando = visible && enCurso > 0;
  const enExito = !trabajando && !escrituras && verExito && !verExito.conModal;
  // Mientras se ve la ventana, los botones no muestran su propio spinner (un solo indicador)
  useEffect(() => {
    document.documentElement.classList.toggle('actividad-on', !!(trabajando || enExito));
  }, [trabajando, enExito]);

  // Conexión en vivo del personal: solo se avisa si el corte dura (los de segundos se recuperan solos)
  const cortado = isStaff && enLinea && estado === 'desconectado';
  useEffect(() => {
    if (!cortado) { setCorteLargo(false); return undefined; }
    const t = setTimeout(() => setCorteLargo(true), CORTE_MS);
    return () => clearTimeout(t);
  }, [cortado]);

  const aviso = !enLinea
    ? { tono: 'mal', Icono: WifiOff, texto: 'Sin internet. Revisa tu conexión: lo que hagas se enviará cuando vuelva.' }
    : corteLargo
      ? { tono: 'warn', Icono: CloudOff, texto: 'Se cortó la conexión en vivo. Reconectando… mientras tanto la pantalla se actualiza sola.' }
      : null;

  return (
    <>
      {/* Ventana con el círculo girando: qué se está haciendo y, si tarda, por qué */}
      <div className="actividad-pop-wrap" aria-live="polite">
        {(trabajando || enExito) && (
          <div className={`actividad-pop${enExito ? ' ok' : ''}`} role="status" key={enExito ? `ok-${verExito.id}` : 'trabajando'}>
            <span className="actividad-pop__anillo" aria-hidden="true">{enExito && <Check size={16} strokeWidth={3.5} />}</span>
            <span className="actividad-pop__txt">
              <strong>{enExito ? (verExito.msg || 'Guardado con éxito') : escrituras ? 'Guardando…' : 'Cargando…'}</strong>
              {!enExito && lento && <span>El servidor está despertando, puede tardar unos segundos.</span>}
            </span>
          </div>
        )}
      </div>
      <div className="actividad-aviso-wrap" aria-live="polite">
        {aviso && (
          <div className={`actividad-aviso ${aviso.tono}`} role="status">
            <aviso.Icono size={16} aria-hidden="true" />
            <span>{aviso.texto}</span>
          </div>
        )}
      </div>
    </>
  );
}

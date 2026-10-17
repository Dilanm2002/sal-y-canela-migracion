import { useEffect, useState, useSyncExternalStore } from 'react';
import { CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { actividad } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

/** Tiempo antes de mostrar la barra (las peticiones rápidas no parpadean) y antes del aviso de servidor lento. */
const MOSTRAR_MS = 400;
const LENTO_MS = 4000;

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
 * - Barra fina arriba mientras hay peticiones en curso (cualquier pantalla).
 * - Aviso si una petición tarda: el servidor gratuito se «duerme» y la primera tarda hasta un minuto.
 * - Aviso sin internet, y para el personal, si se cortó la conexión en vivo (y cuando vuelve).
 */
export default function Actividad() {
  const { enCurso, desde } = useSyncExternalStore(actividad.subscribe, actividad.get);
  const enLinea = useEnLinea();
  const { isStaff } = useAuth();
  const { estado } = useRealtime();
  const [visible, setVisible] = useState(false);
  const [lento, setLento] = useState(false);
  const [volvio, setVolvio] = useState(false);
  const [huboCorte, setHuboCorte] = useState(false);

  useEffect(() => {
    if (!enCurso) { setVisible(false); setLento(false); return undefined; }
    const espera = Math.max(0, MOSTRAR_MS - (Date.now() - desde));
    const t1 = setTimeout(() => setVisible(true), espera);
    const t2 = setTimeout(() => setLento(true), Math.max(0, LENTO_MS - (Date.now() - desde)));
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [enCurso, desde]);

  // Conexión en vivo del personal: avisar del corte y, al volver, confirmarlo un momento
  const cortado = isStaff && enLinea && estado === 'desconectado';
  useEffect(() => {
    if (cortado) { setHuboCorte(true); return undefined; }
    if (huboCorte && estado === 'conectado') {
      setHuboCorte(false);
      setVolvio(true);
      const t = setTimeout(() => setVolvio(false), 3000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [cortado, estado, huboCorte]);

  const aviso = !enLinea
    ? { tono: 'mal', Icono: WifiOff, texto: 'Sin internet. Revisa tu conexión: lo que hagas se enviará cuando vuelva.' }
    : cortado
      ? { tono: 'warn', Icono: CloudOff, texto: 'Se cortó la conexión en vivo. Reconectando… mientras tanto la pantalla se actualiza sola.' }
      : volvio
        ? { tono: 'ok', Icono: Wifi, texto: 'Conexión en vivo restablecida.' }
        : lento
          ? { tono: 'info', Icono: RefreshCw, texto: 'El servidor está respondiendo lento (puede estar despertando). Un momento…', gira: true }
          : null;

  return (
    <>
      <div className={`actividad-barra${visible ? ' on' : ''}`} role="progressbar" aria-hidden={!visible} aria-label="Cargando" aria-busy={visible}>
        <span />
      </div>
      <div className="actividad-aviso-wrap" aria-live="polite">
        {aviso && (
          <div className={`actividad-aviso ${aviso.tono}`} role="status">
            <aviso.Icono size={16} aria-hidden="true" className={aviso.gira ? 'gira' : undefined} />
            <span>{aviso.texto}</span>
          </div>
        )}
      </div>
    </>
  );
}

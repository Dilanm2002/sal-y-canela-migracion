import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, CheckCheck, ChevronRight, Info } from 'lucide-react';
import { Avisos } from '../../api/client';
import { useCanal, usePollingRespaldo } from '../../context/RealtimeContext';
import { EVENTO_AVISO, EVENTO_AVISOS_CAMBIO } from '../../utils/avisos';
import { TZ } from '../../utils/format';
import './campana.css';

/** «hace 5 min», «hace 3 h» o «4 nov, 10:20». */
function cuando(iso) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleString('es-EC', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * Campanita del encabezado (personal): multas y mensajes. Las multas no interrumpen con un pop-up: llegan
 * aquí como notificación nueva y llevan a «Mi trabajo», donde está el detalle. El número muestra los sin
 * leer (late una vez cuando llega uno); al abrirla se marcan como leídos. Llega al instante (WebSocket).
 */
export default function CampanaAvisos() {
  const [lista, setLista] = useState([]);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const btnRef = useRef(null);
  const panelId = useId();

  const cargar = useCallback(() => {
    Avisos.recientes().then((r) => setLista(r ?? [])).catch(() => {});
  }, []);
  useEffect(() => {
    cargar();
    const otra = () => cargar();
    window.addEventListener(EVENTO_AVISO, otra);
    window.addEventListener(EVENTO_AVISOS_CAMBIO, otra);
    return () => {
      window.removeEventListener(EVENTO_AVISO, otra);
      window.removeEventListener(EVENTO_AVISOS_CAMBIO, otra);
    };
  }, [cargar]);
  useCanal('notifications:new', cargar);
  usePollingRespaldo(cargar, 60_000);

  // Cerrar al tocar fuera o con Esc (mismo patrón que el menú de la cuenta)
  useEffect(() => {
    if (!open) return undefined;
    const fuera = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const sinLeer = lista.filter((a) => !a.notif_leida).length;
  // El número late una vez cuando llega una notificación nueva
  const [late, setLate] = useState(false);
  const antes = useRef(sinLeer);
  useEffect(() => {
    if (sinLeer > antes.current) setLate(true);
    antes.current = sinLeer;
  }, [sinLeer]);
  const abrir = () => {
    const abre = !open;
    setOpen(abre);
    if (abre && sinLeer) {
      // Se ven ya resaltados; quedan leídos para la próxima vez
      Avisos.leerTodos().then(() => window.dispatchEvent(new Event(EVENTO_AVISOS_CAMBIO))).catch(() => {});
    }
    if (!abre) setLista((l) => l.map((a) => ({ ...a, notif_leida: true })));
  };

  return (
    <div className="campana" ref={ref}>
      <button
        ref={btnRef}
        type="button"
        className="campana__btn"
        onClick={abrir}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={sinLeer ? `Notificaciones, ${sinLeer} sin leer` : 'Notificaciones'}
      >
        <Bell size={20} aria-hidden="true" />
        {sinLeer > 0 && <span className={`campana__n${late ? ' late' : ''}`} onAnimationEnd={() => setLate(false)} aria-hidden="true">{sinLeer > 9 ? '9+' : sinLeer}</span>}
      </button>
      {open && (
        <div className="campana__panel" id={panelId} role="region" aria-label="Tus notificaciones">
          <div className="campana__head">
            <strong>Notificaciones</strong>
            {sinLeer > 0 && <span className="campana__leidas"><CheckCheck size={15} aria-hidden="true" /> Marcadas como leídas</span>}
          </div>
          {lista.length ? (
            <ul className="campana__lista">
              {lista.map((a) => {
                const Icono = a.notif_tipo === 'alerta' ? AlertTriangle : Info;
                return (
                  <li key={a.notif_id} className={`campana__item${a.notif_leida ? '' : ' nueva'}${a.notif_tipo === 'alerta' ? ' alerta' : ''}`}>
                    <span className="campana__ico" aria-hidden="true"><Icono size={18} /></span>
                    <div>
                      <p className="campana__titulo">{a.notif_titulo}{!a.notif_leida && <span className="sr-only"> (nueva)</span>}</p>
                      {a.notif_mensaje && <p className="campana__msg">{a.notif_mensaje}</p>}
                      <time className="campana__cuando" dateTime={a.created_at}>{cuando(a.created_at)}</time>
                      {a.notif_tipo === 'alerta' && (
                        <Link to="/mi-cuenta" className="campana__ir" onClick={() => setOpen(false)}>
                          Ver el detalle en Mi trabajo <ChevronRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="campana__vacio"><Bell size={22} aria-hidden="true" /> No tienes notificaciones.</p>
          )}
        </div>
      )}
    </div>
  );
}

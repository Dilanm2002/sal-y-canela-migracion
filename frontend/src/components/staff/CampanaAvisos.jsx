import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, ChevronRight, CircleAlert, Info, WalletCards } from 'lucide-react';
import { Avisos } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useCanal, usePollingRespaldo } from '../../context/RealtimeContext';
import { EVENTO_AVISO, EVENTO_AVISOS_CAMBIO } from '../../utils/avisos';
import { TZ } from '../../utils/format';
import { SCOPES } from '../../utils/scopes';
import './campana.css';

/** «ahora», «hace 5 min», «hace 3 h» o «4 nov, 10:20». */
function cuando(iso) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  return new Date(iso).toLocaleString('es-EC', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Tipo visual de cada notificación: multa (rojo, con su monto), pago (verde) o mensaje. */
function tipoDe(a) {
  const titulo = a.notif_titulo ?? '';
  if (/semana pagada/i.test(titulo)) return { clase: 'pago', Icono: WalletCards, etiqueta: 'Pago' };
  if (a.notif_tipo === 'alerta' || /multa/i.test(titulo)) {
    const monto = titulo.match(/\$\d+(?:\.\d{1,2})?/)?.[0];
    return { clase: 'multa', Icono: CircleAlert, etiqueta: 'Multa', monto };
  }
  return { clase: 'info', Icono: Info, etiqueta: 'Mensaje' };
}

function Item({ a, conDetalle, cerrar }) {
  const { clase, Icono, etiqueta, monto } = tipoDe(a);
  return (
    <li className={`campana__item ${clase}${a.notif_leida ? '' : ' nueva'}`}>
      <span className="campana__ico" aria-hidden="true"><Icono size={18} strokeWidth={2.2} /></span>
      <div className="campana__cuerpo">
        <div className="campana__linea">
          <p className="campana__titulo">
            <span className="sr-only">{etiqueta}{a.notif_leida ? '' : ', nueva'}: </span>
            {a.notif_titulo}
          </p>
          {monto && <span className="campana__monto" aria-hidden="true">−{monto}</span>}
        </div>
        {a.notif_mensaje && <p className="campana__msg">{a.notif_mensaje}</p>}
        <div className="campana__pie">
          <time dateTime={a.created_at}>{cuando(a.created_at)}</time>
          {conDetalle && clase !== 'info' && (
            <Link to="/mi-cuenta" className="campana__ir" onClick={cerrar}>
              Ver detalle <ChevronRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Campanita del encabezado (personal): multas, pagos y mensajes. No interrumpen con un pop-up: llegan
 * aquí como notificación nueva y llevan a «Mi trabajo», donde está el detalle. El número muestra los
 * sin leer (late una vez cuando llega uno); al abrirla se marcan como leídos. Llega al instante (WebSocket).
 */
export default function CampanaAvisos() {
  const { hasScope } = useAuth();
  const conDetalle = hasScope(SCOPES.ASISTENCIA_PROPIA); // «Mi trabajo» es solo de quien marca asistencia
  const [lista, setLista] = useState([]);
  const [open, setOpen] = useState(false);
  // Las que estaban sin leer al abrir siguen en «Nuevas» mientras el panel está abierto
  const [nuevasAlAbrir, setNuevasAlAbrir] = useState(() => new Set());
  const ref = useRef(null);
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();
  // Pico que une el panel con la campanita (como el menú de la cuenta). Se mide porque en el celular el
  // panel va a lo ancho de la pantalla y la campanita no está en su borde.
  const [pico, setPico] = useState(null);
  const medirPico = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    const p = panelRef.current?.getBoundingClientRect();
    if (b && p) setPico({ left: b.left + b.width / 2 - 7, top: p.top - 6 });
  }, []);
  useLayoutEffect(() => {
    if (!open) { setPico(null); return undefined; }
    medirPico();
    window.addEventListener('resize', medirPico);
    window.addEventListener('scroll', medirPico, true);
    return () => {
      window.removeEventListener('resize', medirPico);
      window.removeEventListener('scroll', medirPico, true);
    };
  }, [open, medirPico]);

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
    if (abre) {
      setNuevasAlAbrir(new Set(lista.filter((a) => !a.notif_leida).map((a) => a.notif_id)));
      // Se ven ya resaltadas; quedan leídas para la próxima vez
      if (sinLeer) Avisos.leerTodos().then(() => window.dispatchEvent(new Event(EVENTO_AVISOS_CAMBIO))).catch(() => {});
    } else {
      setLista((l) => l.map((a) => ({ ...a, notif_leida: true })));
    }
  };
  const cerrar = () => setOpen(false);

  const esNueva = (a) => !a.notif_leida || nuevasAlAbrir.has(a.notif_id);
  const nuevas = lista.filter(esNueva).map((a) => ({ ...a, notif_leida: false }));
  const anteriores = lista.filter((a) => !esNueva(a));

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
      {open && pico && <span className="campana__pico" style={{ left: pico.left, top: pico.top }} aria-hidden="true" />}
      {open && (
        <div className="campana__panel" id={panelId} ref={panelRef} onAnimationEnd={medirPico} role="region" aria-label="Tus notificaciones">
          <div className="campana__head">
            <strong>Notificaciones</strong>
            {nuevas.length > 0 && <span className="campana__cuenta">{nuevas.length} {nuevas.length === 1 ? 'nueva' : 'nuevas'}</span>}
          </div>
          {lista.length ? (
            <div className="campana__scroll">
              {nuevas.length > 0 && (
                <section aria-label="Nuevas">
                  <h3 className="campana__grupo">Nuevas</h3>
                  <ul className="campana__lista">{nuevas.map((a) => <Item key={a.notif_id} a={a} conDetalle={conDetalle} cerrar={cerrar} />)}</ul>
                </section>
              )}
              {anteriores.length > 0 && (
                <section aria-label="Anteriores">
                  <h3 className="campana__grupo">Anteriores</h3>
                  <ul className="campana__lista">{anteriores.map((a) => <Item key={a.notif_id} a={a} conDetalle={conDetalle} cerrar={cerrar} />)}</ul>
                </section>
              )}
            </div>
          ) : (
            <div className="campana__vacio">
              <span aria-hidden="true"><BellOff size={22} /></span>
              <p><strong>Todo al día</strong>Aquí te llegan tus multas, pagos y mensajes del restaurante.</p>
            </div>
          )}
          {conDetalle && lista.length > 0 && (
            <Link to="/mi-cuenta" className="campana__todo" onClick={cerrar}>Ver todo en Mi trabajo <ChevronRight size={16} aria-hidden="true" /></Link>
          )}
        </div>
      )}
    </div>
  );
}

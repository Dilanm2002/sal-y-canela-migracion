import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { Check, CloudOff, WifiOff } from 'lucide-react';
import { actividad } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

/**
 * Cuándo aparece la ventana con el círculo: al guardar (POST/PUT/…) casi enseguida; al solo cargar
 * datos, únicamente si tarda (las recargas de fondo de cada 30 s no la muestran).
 */
const GUARDAR_MS = 150;
// Las cargas normales ya tienen sus recuadros grises: la ventana solo sale si el servidor tarda
const CARGAR_MS = 4000;
const LENTO_MS = 4000;
const CORTE_MS = 8000;
const EXITO_MS = 1100;
const DESHACER_MS = 3000; // con «Deshacer»: máximo 3 s
// Tiempo mínimo que se ve el ✓ dentro de su ventana antes de irse con ella (si se cierra antes, pasa al centro)
const VISTO_MS = 600;
/** Confirmación por defecto según lo que se hizo (si la pantalla no da un mensaje propio). */
/** Operaciones que terminan cambiando de pantalla: su ✓ aparece en la pantalla nueva. */
const ENTRADA = new Set(['Iniciando sesión…', 'Creando tu cuenta…']);
const EXITO_DE = {
  'Enviando pedido…': 'Pedido enviado',
  'Cobrando…': 'Cobrado con éxito',
  'Anulando…': 'Pedido anulado',
  'Creando tu cuenta…': 'Cuenta creada',
  'Iniciando sesión…': 'Sesión iniciada',
};

/**
 * Último ✓ que ya se mostró. Es del módulo (no del componente): <Actividad /> está en el panel y en el
 * sitio público, y al cambiar de uno a otro (p. ej. al cerrar sesión) el nuevo se monta con el último
 * `exito` guardado; sin esto lo volvía a mostrar como si fuera nuevo.
 */
let ultimoExitoMostrado = 0;

/** Ventana (diálogo) abierta más arriba, o null. Se sigue con un observador del <body>. */
function useModalAbierto() {
  const buscar = () => {
    const ds = document.querySelectorAll('[aria-modal="true"]');
    return ds.length ? ds[ds.length - 1] : null;
  };
  const [modal, setModal] = useState(() => (typeof document === 'undefined' ? null : buscar()));
  const [, setCarga] = useState(false);
  useEffect(() => {
    const obs = new MutationObserver(() => { setModal(buscar()); setCarga(!!document.querySelector('[data-pantalla-carga]')); });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);
  return modal;
}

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
  const { enCurso, escrituras, desde, exito, etiqueta } = useSyncExternalStore(actividad.subscribe, actividad.get);
  const [verExito, setVerExito] = useState(null);
  const mostradoAqui = useRef(0); // id del último ✓ que mostró ESTE <Actividad />
  const enLinea = useEnLinea();
  const { isStaff } = useAuth();
  const { estado } = useRealtime();
  const [visible, setVisible] = useState(false);
  const [lento, setLento] = useState(false);
  const [corteLargo, setCorteLargo] = useState(false);
  const modal = useModalAbierto();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!enCurso) { setVisible(false); setLento(false); return undefined; }
    const transcurrido = Date.now() - desde;
    const t1 = setTimeout(() => setVisible(true), Math.max(0, (escrituras ? GUARDAR_MS : CARGAR_MS) - transcurrido));
    const t2 = setTimeout(() => setLento(true), Math.max(0, LENTO_MS - transcurrido));
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [enCurso, escrituras, desde]);

  // Al terminar bien una escritura: círculo verde con ✓ y el mensaje (o «Guardado»), un momento
  useEffect(() => {
    // Ya se mostró en OTRA pantalla (p. ej. al cerrar sesión cambia el layout): no repetirlo. Si es esta
    // misma, sí: la pantalla le pone su texto (reclamarExito) y llega como el mismo id con otro mensaje
    if (!exito || exito.id < ultimoExitoMostrado || (exito.id === ultimoExitoMostrado && mostradoAqui.current !== exito.id)) return undefined;
    // Al entrar (login/registro): el ✓ se muestra ya en la pantalla de destino, cuando terminó de cargar
    if (ENTRADA.has(exito.etiqueta)) {
      let t;
      // «Lista» = ya en su pantalla, sin pantalla de carga, sin peticiones en curso y sin recuadros grises
      // (Caja, Mesero, Cocina y el panel cargan sus datos después de aparecer)
      const listo = () => !document.querySelector('[data-pantalla-carga]')
        && !/^\/(login|registro)/.test(window.location.pathname)
        && actividad.get().enCurso === 0
        && !document.querySelector('main .skeleton, main [aria-busy="true"], .adm-content .skeleton');
      let seguidos = 0;
      const iv = setInterval(() => {
        seguidos = listo() ? seguidos + 1 : 0;
        if (seguidos < 3 && Date.now() - exito.t < 20000) return; // estable ~¼ s, para no adelantarse
        clearInterval(iv);
        if (!listo()) return;
        // Se marca recién al mostrarse: la pantalla de destino (otro layout) es la que lo enseña
        if (exito.id < ultimoExitoMostrado || (exito.id === ultimoExitoMostrado && mostradoAqui.current !== exito.id)) return;
        ultimoExitoMostrado = exito.id;
        mostradoAqui.current = exito.id;
        setVerExito({ ...exito, t: Date.now(), ruta: window.location.pathname, en: null });
        t = setTimeout(() => setVerExito((v) => (v?.id === exito.id ? null : v)), EXITO_MS);
      }, 80);
      return () => { clearInterval(iv); clearTimeout(t); };
    }
    ultimoExitoMostrado = exito.id;
    mostradoAqui.current = exito.id;
    // El éxito solo se omite si enseguida se abre una ventana de resultado propia (p. ej. «Pedido cobrado»)
    setVerExito({ ...exito, conModal: !!document.querySelector('.postcobro'), en: modal, ruta: pathname });
    const t0 = setTimeout(() => setVerExito((v) => (v?.id === exito.id && document.querySelector('.postcobro') ? { ...v, conModal: true } : v)), 60);
    // Con «Deshacer» queda unos segundos más para alcanzar a tocarlo
    const t = setTimeout(() => setVerExito((v) => (v?.id === exito.id ? null : v)), exito.action ? DESHACER_MS : EXITO_MS);
    return () => { clearTimeout(t); clearTimeout(t0); };
  }, [exito]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sincronizado: si se cierra la ventana del ✓ (o se cambia de pantalla) cuando ya se vio, se va con ella;
  // si se cierra al instante de guardar, el ✓ sigue en el centro: SIEMPRE hay confirmación
  useEffect(() => {
    setVerExito((v) => (v && ((v.en && v.en !== modal) || v.ruta !== pathname) && Date.now() - v.t >= VISTO_MS ? null : v));
  }, [modal, pathname]);
  // «Guardando…» siempre en el mismo lugar, haya o no una ventana abierta (un solo indicador en todo el sistema)
  const enCarga = !!document.querySelector('[data-pantalla-carga]');
  const trabajando = visible && enCurso > 0 && !enCarga;
  // Todo guardado termina con su ✓ (el mensaje de la pantalla o uno por defecto); cerrar sesión es silencioso
  const enExito = !trabajando && !escrituras && !!verExito && !verExito.conModal;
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
      {/* Con una ventana abierta, el aviso va DENTRO de ella (cubre su contenido); si no, arriba al centro */}
      {modal && (trabajando || enExito) && createPortal(
        <div className={`actividad-capa${enExito ? ' ok' : ''}`} role="status" aria-live="polite">
          <div className={`actividad-pop${enExito ? ' ok' : ''}`} key={enExito ? `ok-${verExito.id}` : 'trabajando'}>
            <span className="actividad-pop__anillo" aria-hidden="true">{enExito && <Check size={16} strokeWidth={3.5} />}</span>
            <span className="actividad-pop__txt">
              <strong>{enExito ? (verExito.msg || EXITO_DE[verExito.etiqueta] || 'Guardado con éxito') : escrituras ? (etiqueta || 'Guardando…') : 'Conectando con el servidor…'}</strong>
              {!enExito && lento && <span>El servidor está despertando, puede tardar unos segundos.</span>}
            </span>
            {enExito && verExito.action && (
              <button type="button" className="actividad-pop__accion" onClick={() => { verExito.action.onClick(); setVerExito(null); }}>
                {verExito.action.label}
              </button>
            )}
          </div>
        </div>,
        modal,
      )}
      <div className="actividad-pop-wrap" aria-live="polite">
        {!modal && (trabajando || enExito) && (
          <div className={`actividad-pop${enExito ? ' ok' : ''}`} role="status" key={enExito ? `ok-${verExito.id}` : 'trabajando'}>
            <span className="actividad-pop__anillo" aria-hidden="true">{enExito && <Check size={16} strokeWidth={3.5} />}</span>
            <span className="actividad-pop__txt">
              <strong>{enExito ? (verExito.msg || EXITO_DE[verExito.etiqueta] || 'Guardado con éxito') : escrituras ? (etiqueta || 'Guardando…') : 'Conectando con el servidor…'}</strong>
              {!enExito && lento && <span>El servidor está despertando, puede tardar unos segundos.</span>}
            </span>
            {enExito && verExito.action && (
              <button type="button" className="actividad-pop__accion" onClick={() => { verExito.action.onClick(); setVerExito(null); }}>
                {verExito.action.label}
              </button>
            )}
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

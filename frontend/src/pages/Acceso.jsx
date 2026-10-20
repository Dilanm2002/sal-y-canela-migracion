import { useEffect, useRef, useState } from 'react';
import { useSinBandasNegras } from '../utils/useSinBandasNegras';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoginForm, RegisterForm } from '../components/AuthForms';
import { redirectFor } from '../components/Guards';
import { Spinner, usePageTitle, Alert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ArrowRight, Clock, History, MapPin, Radio, UtensilsCrossed } from 'lucide-react';
import { ACCESO_POSTER, ACCESO_VIDEO, DIRECCION_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO } from '../utils/negocio';
import { leerVueltaGoogle, volverTrasGoogle } from '../utils/google';
import { actividad } from '../api/client';
import '../styles/acceso-deco.css';

/**
 * Ingreso y registro en una página aparte, con la estructura de DescubreEC (AuthLayout): a la izquierda
 * un panel visual de marca y a la derecha el formulario. En celular solo queda el formulario.
 * El panel visual muestra un video de fondo si `ACCESO_VIDEO` tiene una URL (utils/negocio.js);
 * mientras tanto, la foto de portada. El video se reproduce sin sonido, en bucle, y no se descarga
 * en celular ni si la persona pidió reducir el movimiento.
 */
function FondoVisual() {
  const [conVideo] = useState(() => {
    if (!ACCESO_VIDEO || typeof window === 'undefined') return false;
    const escritorio = window.matchMedia('(min-width: 901px)').matches;
    const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Con «ahorro de datos» activado tampoco se descarga (3 MB)
    const ahorro = !!navigator.connection?.saveData;
    return escritorio && !sinMovimiento && !ahorro;
  });
  const videoRef = useRef(null);
  // Oculto (fondo café de la marca) hasta tener el primer cuadro ya ajustado: sin imagen de espera que
  // luego cambie ni toma sin ajustar; aparece de una vez
  const listo = useSinBandasNegras(videoRef, conVideo);
  return conVideo ? (
    <video ref={videoRef} className={`acceso-visual__media acceso-visual__media--video${listo ? ' listo' : ''}`} src={ACCESO_VIDEO} autoPlay muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback aria-hidden="true" />
  ) : (
    <img className="acceso-visual__media" src={ACCESO_POSTER} alt="" loading="lazy" decoding="async" />
  );
}

const BENEFICIOS = [
  { icono: UtensilsCrossed, titulo: 'Pide a tu manera', texto: 'Para la mesa o para llevar, desde tu celular.' },
  { icono: Radio, titulo: 'Sigue tu pedido en vivo', texto: 'Mira cuándo está listo, sin preguntar.' },
  { icono: History, titulo: 'Tu historial a mano', texto: 'Repite lo que más te gusta en un toque.' },
];

/** Ilustraciones suaves (SVG) y el nombre como marca de agua: llenan el fondo sin competir con la tarjeta. */
function DecoracionAcceso() {
  return (
    <div className="acceso-deco" aria-hidden="true">
      <span className="acceso-deco__marca">Sal y Canela</span>
      {/* Canela en rama */}
      <svg className="acceso-deco__canela" viewBox="0 0 120 120">
        <g transform="rotate(-28 60 60)">
          <rect x="14" y="44" width="92" height="14" rx="7" fill="#B8692F" />
          <rect x="14" y="44" width="92" height="14" rx="7" fill="none" stroke="#8A4A1E" strokeWidth="2" />
          <path d="M20 51 H100" stroke="#E2A066" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          <rect x="20" y="64" width="86" height="13" rx="6.5" fill="#A85C27" />
          <path d="M26 70 H100" stroke="#D89257" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          <ellipse cx="106" cy="51" rx="4" ry="7" fill="#7A3E18" />
          <ellipse cx="106" cy="70.5" rx="3.6" ry="6.5" fill="#6E3615" />
        </g>
      </svg>
      {/* Anís estrellado */}
      <svg className="acceso-deco__anis" viewBox="0 0 100 100">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <g key={a} transform={`rotate(${a} 50 50)`}>
            <path d="M50 50 C44 38 45 22 50 12 C55 22 56 38 50 50 Z" fill="#8A4A1E" />
            <ellipse cx="50" cy="30" rx="2.6" ry="4" fill="#E2A066" />
          </g>
        ))}
        <circle cx="50" cy="50" r="5" fill="#6E3615" />
      </svg>
      {/* Granos de café */}
      {[0, 1, 2, 3].map((i) => (
        <svg key={i} className={`acceso-deco__grano g${i}`} viewBox="0 0 40 52">
          <ellipse cx="20" cy="26" rx="16" ry="22" fill="#5A2E14" />
          <path d="M20 6 C12 18 28 34 20 46" fill="none" stroke="#2E1609" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}

export default function Acceso({ tab }) {
  const esLogin = tab === 'login';
  usePageTitle(esLogin ? 'Iniciar sesión' : 'Crear cuenta');
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, loading, loginGoogle } = useAuth();
  // Con Google siempre se entra al inicio (cliente: la página principal; personal: su pantalla),
  // no a la página donde estaba antes de salir a Google
  useState(() => volverTrasGoogle()); // limpia lo que guardó iniciarConGoogle
  const [errorGoogle, setErrorGoogle] = useState(null);
  const from = state?.from;
  const volver = state?.volver;

  // Vuelta de Google (#access_token=…): la API lo valida y abre la sesión
  useEffect(() => {
    const v = leerVueltaGoogle();
    if (!v) return;
    if (v.error) { setErrorGoogle(v.error); return; }
    loginGoogle(v.token)
      .then((u) => actividad.bienvenida(`¡Hola, ${(u.nombre || u.usuario || '').split(' ')[0]}!`))
      .catch((e) => setErrorGoogle(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Al entrar (o si ya había sesión): página protegida que pidió el login → ahí;
  // personal → su pantalla de trabajo; cliente → la página donde estaba
  useEffect(() => {
    if (loading || !user) return undefined;
    // Entra enseguida: el ✓ «¡Hola…!» se muestra ya en la pantalla de destino (components/Actividad.jsx)
    navigate(from || user.rolActivo !== 'usuario' ? redirectFor(user, from) : volver || '/', { replace: true });
    return undefined;
  }, [loading, user, from, volver, navigate]);

  return (
    <div className="acceso-page">
      <aside className="acceso-visual" aria-hidden="true">
        <FondoVisual />
        <span className="acceso-visual__chip">Restaurante artesanal · Quito</span>
        <div className="acceso-visual__texto">
          <p className="acceso-visual__titulo">Sabor que <span>enamora el alma</span></p>
          <p>{LEMA_NEGOCIO}</p>
        </div>
      </aside>

      <div className="acceso-form-wrap">
        {/* Decoración de fondo: el nombre como marca de agua e ilustraciones suaves de canela, anís y café */}
        <DecoracionAcceso />
        <div className="acceso-centro">
        <div className={`acceso-form ${esLogin ? '' : 'acceso-form--registro'}`}>
          <p className="acceso-marca">Sal <span>y</span> Canela</p>
          <p className="acceso-marca-sub">Restaurante Artesanal</p>
          <h1>{esLogin ? 'Bienvenido de nuevo' : 'Crea tu cuenta'}</h1>
          <p className="muted">{esLogin ? 'Ingresa para hacer tus pedidos y seguirlos en tiempo real.' : 'Tarda menos de un minuto y podrás ver tus pedidos.'}</p>

          <nav className="auth-tabs acceso-tabs" aria-label="Acceso">
            <Link to="/login" state={state} replace className={`auth-tab ${esLogin ? 'active' : ''}`} aria-current={esLogin ? 'page' : undefined}>Iniciar Sesión</Link>
            <Link to="/registro" state={state} replace className={`auth-tab ${!esLogin ? 'active' : ''}`} aria-current={!esLogin ? 'page' : undefined}>Registrarse</Link>
          </nav>

          {errorGoogle && <Alert tone="danger">{errorGoogle}</Alert>}
          {loading ? (
            <div className="center" role="status" style={{ padding: 24 }}><Spinner /> Cargando…</div>
          ) : esLogin ? (
            <LoginForm key="login" />
          ) : (
            <RegisterForm key="registro" />
          )}

          <p className="center small acceso-pie">
            {esLogin
              ? <>¿No tienes cuenta? <Link to="/registro" state={state} replace>Regístrate gratis</Link></>
              : <>¿Ya tienes cuenta? <Link to="/login" state={state} replace>Inicia sesión</Link></>}
          </p>
        </div>
        {/* Al lado de la tarjeta: qué ganas con tu cuenta y lo nuevo de la casa */}
        <aside className="acceso-lado" aria-label="Con tu cuenta">
          <p className="acceso-lado__titulo">Con tu cuenta</p>
          <ul className="acceso-lado__lista">
            {BENEFICIOS.map(({ icono: Icono, titulo, texto }) => (
              <li key={titulo}>
                <span className="acceso-lado__ico" aria-hidden="true"><Icono size={18} /></span>
                <span><strong>{titulo}</strong>{texto}</span>
              </li>
            ))}
          </ul>
          <Link to="/ponche-suizo" className="acceso-promo">
            <img src="/media/ponche/ponche-suizo.webp" alt="" width="64" height="64" loading="lazy" decoding="async" />
            <span><small>Nuevo en la casa</small><strong>Ponche Suizo</strong><em>Conócelo <ArrowRight size={14} aria-hidden="true" /></em></span>
          </Link>
        </aside>
        </div>
        {/* Dónde y cuándo: le da contexto a la tarjeta (antes flotaba sola sobre un crema plano) */}
        <p className="acceso-info">
          <span><MapPin size={14} aria-hidden="true" /> Mercado Iñaquito · {DIRECCION_NEGOCIO}</span>
          <span><Clock size={14} aria-hidden="true" /> {HORARIO_NEGOCIO}</span>
        </p>
      </div>
    </div>
  );
}

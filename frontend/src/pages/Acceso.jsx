import { useEffect, useRef, useState } from 'react';
import { useSinBandasNegras } from '../utils/useSinBandasNegras';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoginForm, RegisterForm } from '../components/AuthForms';
import { redirectFor } from '../components/Guards';
import { Spinner, usePageTitle, Alert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { Clock, MapPin } from 'lucide-react';
import { ACCESO_POSTER, ACCESO_VIDEO, DIRECCION_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO } from '../utils/negocio';
import { leerVueltaGoogle, volverTrasGoogle } from '../utils/google';
import { actividad } from '../api/client';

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
        {/* Dónde y cuándo: le da contexto a la tarjeta (antes flotaba sola sobre un crema plano) */}
        <p className="acceso-info">
          <span><MapPin size={14} aria-hidden="true" /> Mercado Iñaquito · {DIRECCION_NEGOCIO}</span>
          <span><Clock size={14} aria-hidden="true" /> {HORARIO_NEGOCIO}</span>
        </p>
      </div>
    </div>
  );
}

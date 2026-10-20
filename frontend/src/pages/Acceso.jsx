import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoginForm, RegisterForm } from '../components/AuthForms';
import { redirectFor } from '../components/Guards';
import { Spinner, usePageTitle, Alert } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ACCESO_POSTER, ACCESO_VIDEO, LEMA_NEGOCIO } from '../utils/negocio';
import { leerVueltaGoogle, volverTrasGoogle } from '../utils/google';
import { actividad } from '../api/client';

/**
 * Ingreso y registro en una página aparte, con la estructura de DescubreEC (AuthLayout): a la izquierda
 * un panel visual de marca y a la derecha el formulario. En celular solo queda el formulario.
 * El panel visual muestra un video de fondo si `ACCESO_VIDEO` tiene una URL (utils/negocio.js);
 * mientras tanto, la foto de portada. El video se reproduce sin sonido, en bucle, y no se descarga
 * en celular ni si la persona pidió reducir el movimiento.
 */
/**
 * Algunas tomas del video traen bandas negras a los lados (fotos verticales en un cuadro ancho).
 * Cada ¼ s se mira el cuadro actual en pequeño, se mide dónde empieza la imagen de verdad y se acerca
 * el video lo justo para que esa imagen llene el panel (las tomas sin bandas quedan igual).
 */
function useSinBandasNegras(ref, activo) {
  useEffect(() => {
    const v = ref.current;
    if (!activo || !v) return undefined;
    const W = 96, H = 54;
    const lienzo = document.createElement('canvas');
    lienzo.width = W; lienzo.height = H;
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    const OSCURO = 14; // luminancia media (0-255) por debajo: banda negra (bajo, para no confundir fotos oscuras)
    const medir = () => {
      if (!ctx || v.readyState < 2 || !v.videoWidth) return;
      try { ctx.drawImage(v, 0, 0, W, H); } catch { return; }
      let px;
      try { px = ctx.getImageData(0, 0, W, H).data; } catch { return; }
      const lum = (x, y) => { const i = (y * W + x) * 4; return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; };
      const col = (x) => { let t = 0; for (let y = 0; y < H; y++) t += lum(x, y); return t / H; };
      const fila = (y) => { let t = 0; for (let x = 0; x < W; x++) t += lum(x, y); return t / W; };
      let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
      while (x0 < x1 && col(x0) < OSCURO) x0++;
      while (x1 > x0 && col(x1) < OSCURO) x1--;
      while (y0 < y1 && fila(y0) < OSCURO) y0++;
      while (y1 > y0 && fila(y1) < OSCURO) y1--;
      // Cuadro casi todo oscuro (fundido entre tomas): no se toca
      if (x1 - x0 < W * 0.2 || y1 - y0 < H * 0.2) return;
      // Qué parte del video se ve en el panel con object-fit: cover (en fracción del cuadro)
      const panel = v.getBoundingClientRect();
      const s0 = Math.max(panel.width / v.videoWidth, panel.height / v.videoHeight);
      const visW = Math.min(1, panel.width / s0 / v.videoWidth);
      const visH = Math.min(1, panel.height / s0 / v.videoHeight);
      const contW = (x1 - x0 + 1) / W, contH = (y1 - y0 + 1) / H;
      const k = Math.min(3, Math.max(1, visW / contW, visH / contH));
      // Centrar la imagen real (si las bandas no son iguales a cada lado)
      const cx = ((x0 + x1 + 1) / 2 / W - 0.5) * v.videoWidth * s0 * k;
      const cy = ((y0 + y1 + 1) / 2 / H - 0.5) * v.videoHeight * s0 * k;
      v.style.transform = k > 1.01 ? `translate(${-cx}px, ${-cy}px) scale(${k.toFixed(3)})` : '';
    };
    const iv = setInterval(medir, 250);
    v.addEventListener('loadeddata', medir);
    return () => { clearInterval(iv); v.removeEventListener('loadeddata', medir); };
  }, [ref, activo]);
}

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
  useSinBandasNegras(videoRef, conVideo);
  return conVideo ? (
    <video ref={videoRef} className="acceso-visual__media acceso-visual__media--video" src={ACCESO_VIDEO} poster={ACCESO_POSTER} autoPlay muted loop playsInline aria-hidden="true" />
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
      </div>
    </div>
  );
}

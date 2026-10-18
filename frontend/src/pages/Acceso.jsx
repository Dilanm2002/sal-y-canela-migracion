import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoginForm, RegisterForm } from '../components/AuthForms';
import { redirectFor } from '../components/Guards';
import { Spinner, usePageTitle } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ACCESO_POSTER, ACCESO_VIDEO, LEMA_NEGOCIO } from '../utils/negocio';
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
    return escritorio && !sinMovimiento;
  });
  return conVideo ? (
    <video className="acceso-visual__media" src={ACCESO_VIDEO} poster={ACCESO_POSTER} autoPlay muted loop playsInline aria-hidden="true" />
  ) : (
    <img className="acceso-visual__media" src={ACCESO_POSTER} alt="" loading="lazy" decoding="async" />
  );
}

export default function Acceso({ tab }) {
  const esLogin = tab === 'login';
  usePageTitle(esLogin ? 'Iniciar sesión' : 'Crear cuenta');
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const from = state?.from;
  const volver = state?.volver;

  // Al entrar (o si ya había sesión): página protegida que pidió el login → ahí;
  // personal → su pantalla de trabajo; cliente → la página donde estaba
  useEffect(() => {
    if (loading || !user) return undefined;
    const ir = () => navigate(from || user.rolActivo !== 'usuario' ? redirectFor(user, from) : volver || '/', { replace: true });
    // Recién entró: se ve el ✓ un instante y la pantalla cambia (el aviso se va con ella, no queda encima)
    const { exito } = actividad.get();
    if (!exito || Date.now() - exito.t > 1500) { ir(); return undefined; }
    const t = setTimeout(ir, 750);
    return () => clearTimeout(t);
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
          <p className="muted">{esLogin ? 'Ingresa para seguir tus pedidos o entrar a tu pantalla de trabajo.' : 'Tarda menos de un minuto y podrás ver tus pedidos.'}</p>

          <nav className="auth-tabs acceso-tabs" aria-label="Acceso">
            <Link to="/login" state={state} replace className={`auth-tab ${esLogin ? 'active' : ''}`} aria-current={esLogin ? 'page' : undefined}>Iniciar Sesión</Link>
            <Link to="/registro" state={state} replace className={`auth-tab ${!esLogin ? 'active' : ''}`} aria-current={!esLogin ? 'page' : undefined}>Registrarse</Link>
          </nav>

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

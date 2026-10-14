import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LoginForm, RegisterForm } from './AuthForms';
import { redirectFor } from './Guards';
import { useFocusTrap } from './ui';

/**
 * Ingreso / registro en MODAL, como el sitio en producción (MASTER.md · referencias/login-modal-*.png):
 * cabecera café con «Sal y Canela» en Dancing Script + «RESTAURANTE ARTESANAL», pestañas
 * «Iniciar Sesión» / «Registrarse» con subrayado canela, campos con fondo crema y botón canela.
 *
 * Se abre desde cualquier página pública con `?acceso=login` o `?acceso=registro` (lo usan el header,
 * el menú móvil y las rutas /login y /registro), así la página de fondo no se pierde al cerrar.
 * `location.state.from` (lo pone RequireAuth) es adónde volver después de iniciar sesión.
 */
export const PARAM_ACCESO = 'acceso';

/** `to` de un <Link> que abre el modal sobre la página actual, conservando su búsqueda (?q=, ?categoria=). */
export function useAccesoTo(tab = 'login') {
  const { pathname, search } = useLocation();
  const p = new URLSearchParams(search);
  p.set(PARAM_ACCESO, tab);
  return { pathname, search: `?${p}` };
}

const TABS = [
  { id: 'login', label: 'Iniciar Sesión' },
  { id: 'registro', label: 'Registrarse' },
];

export default function AuthModal() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const ref = useRef(null);
  const tabsRef = useRef([]);
  const uid = useId();
  const tab = params.get(PARAM_ACCESO);
  const open = (tab === 'login' || tab === 'registro') && !loading && !user;

  const cerrar = () => {
    const next = new URLSearchParams(params);
    next.delete(PARAM_ACCESO);
    setParams(next, { replace: true, state: null });
  };
  useFocusTrap(ref, open, cerrar);

  // Con sesión ya iniciada (p. ej. abrió /login estando dentro), el parámetro sobra
  useEffect(() => {
    if (tab && user) {
      const next = new URLSearchParams(params);
      next.delete(PARAM_ACCESO);
      setParams(next, { replace: true });
    }
  }, [tab, user, params, setParams]);

  if (!open) return null;

  const cambiarTab = (id) => {
    const next = new URLSearchParams(params);
    next.set(PARAM_ACCESO, id);
    setParams(next, { replace: true, state: location.state });
  };
  const onKeyTabs = (e, i) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    cambiarTab(TABS[j].id);
    tabsRef.current[j]?.focus();
  };

  /** Después de entrar: a la página que pidió el login; el personal a su pantalla; el cliente se queda donde estaba. */
  const alEntrar = (u) => {
    const from = location.state?.from;
    if (from || u?.rolActivo !== 'usuario') {
      navigate(redirectFor(u, from), { replace: true });
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(PARAM_ACCESO);
    setParams(next, { replace: true, state: null });
  };

  const titleId = `${uid}-t`;
  return createPortal(
    <div className="modal-backdrop auth-backdrop" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div ref={ref} className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="auth-modal-head">
          <h2 id={titleId} className="auth-modal-brand">
            Sal <span>y</span> Canela
            <span className="sr-only"> — {tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</span>
          </h2>
          <p className="auth-modal-sub">Restaurante Artesanal</p>
          <button type="button" className="auth-modal-close" onClick={cerrar} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="auth-tabs" role="tablist" aria-label="Acceso">
          {TABS.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => { tabsRef.current[i] = el; }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${uid}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              className={`auth-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => cambiarTab(t.id)}
              onKeyDown={(e) => onKeyTabs(e, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="modal-body auth-modal-body" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
          {tab === 'login'
            ? <LoginForm key="login" onSuccess={alEntrar} />
            : <RegisterForm key="registro" onSuccess={alEntrar} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Rutas /login y /registro: abren el modal sobre el inicio (conservan state.from del guard). */
export function AccesoRuta({ tab }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  useEffect(() => {
    if (loading) return;
    // Con sesión ya iniciada, /login lleva a la pantalla de inicio del rol (o a state.from)
    if (user) navigate(redirectFor(user, state?.from), { replace: true });
    else navigate({ pathname: '/', search: `?${PARAM_ACCESO}=${tab}` }, { replace: true, state });
  }, [navigate, state, tab, user, loading]);
  return null;
}

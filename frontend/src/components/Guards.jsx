import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { INICIO_POR_ROL } from '../utils/scopes';
import { Alert, Spinner } from './ui';

/**
 * Adónde ir después de iniciar sesión: la página que pidió el login (state.from) o la pantalla
 * de inicio de su rol (administrador → /admin, cajero → /caja, mesero → /mesero, cocinero → /cocina).
 */
export function redirectFor(user, from) {
  if (from && !/^\/(login|registro|ingresar)/.test(from)) return from;
  return INICIO_POR_ROL[user?.rolActivo] ?? '/';
}

/** Exige sesión; `staff` además exige un rol del personal. Sin sesión → /login (vuelve aquí después). */
export function RequireAuth({ children, staff = false }) {
  const { isAuth, isStaff, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!loading && !isAuth) navigate('/login', { replace: true, state: { from: location.pathname + location.search } });
  }, [loading, isAuth, navigate, location]);
  if (loading || !isAuth) return <div className="container" style={{ padding: 60 }}><Spinner label="Verificando tu sesión…" /></div>;
  if (staff && !isStaff) return <AccesoRestringido texto="Esta sección es solo para el personal de Sal y Canela." />;
  return children;
}

/**
 * Guard fino por permiso (02 §20.2). Pasa si:
 *  - `scope` está en la sesión, o alguno de `anyOf`, o
 *  - `puede(auth)` devuelve true (reglas compuestas, p. ej. STAFF_PANTALLAS.mesero.puede).
 * Si no, muestra «Acceso restringido» (la API respondería 403 igual).
 */
export function RequireScope({ scope, anyOf, puede, children }) {
  const auth = useAuth();
  const ok = (scope && auth.hasScope(scope)) || (anyOf?.some((s) => auth.hasScope(s)) ?? false) || (puede ? puede(auth) : false);
  if (ok) return children;
  return <AccesoRestringido texto="Tu rol actual no tiene acceso a esta sección." />;
}

export function AccesoRestringido({ texto }) {
  return (
    <div className="container" style={{ padding: '40px 20px' }}>
      <Alert tone="warning" title="Acceso restringido">
        <p>{texto} <Link to="/">Volver al inicio</Link></p>
      </Alert>
    </div>
  );
}

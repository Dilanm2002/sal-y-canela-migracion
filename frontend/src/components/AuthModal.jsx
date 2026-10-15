import { useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/**
 * El ingreso y el registro ya no son un modal: son las páginas /login y /registro (pages/Acceso.jsx),
 * con la estructura de DescubreEC. Aquí queda lo que usan los enlaces del header y la compatibilidad
 * con los enlaces viejos `?acceso=login|registro`.
 */
export const PARAM_ACCESO = 'acceso';

/**
 * Props de un <Link> a /login o /registro. `volver` = la página pública desde donde se abrió: el cliente
 * regresa ahí; el personal va a su pantalla de trabajo. (`from` lo pone RequireAuth y manda para todos.)
 */
export function useAccesoLink(tab = 'login') {
  const { pathname, search } = useLocation();
  const enAcceso = /^\/(login|registro)/.test(pathname);
  return { to: tab === 'registro' ? '/registro' : '/login', state: enAcceso ? undefined : { volver: pathname + search } };
}

/** Enlaces viejos con `?acceso=login|registro` → la página de acceso, conservando adónde volver. */
export function AccesoLegacy() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = params.get(PARAM_ACCESO);
  useEffect(() => {
    if (tab !== 'login' && tab !== 'registro') return;
    const resto = new URLSearchParams(params);
    resto.delete(PARAM_ACCESO);
    const volver = pathname + (resto.size ? `?${resto}` : '');
    navigate(tab === 'registro' ? '/registro' : '/login', { replace: true, state: volver === '/' ? undefined : { volver } });
  }, [tab, params, pathname, navigate]);
  return null;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Auth, sesionInicial, tokenStore, usuarioDelToken } from '../api/client';
import { useToast } from './ToastContext';

const AuthCtx = createContext(null);

/** Etiqueta visible de cada rol (tabla roles) + invitado (pedidos sin sesión). */
export const ROL_LABEL = { administrador: 'Administrador', cajero: 'Cajero', mesero: 'Mesero', cocinero: 'Cocina', usuario: 'Cliente', invitado: 'Invitado' };

/**
 * Sesión del usuario.
 * `user` = { id, usuario, nombre, apellido, email, telefono, activo, roles[], rolActivo, scope[], _provisional? }
 * (UsuarioPublico de 03 §4.4). `_provisional` = datos tomados del JWT mientras llega /auth/me.
 */
export function AuthProvider({ children }) {
  // Con token, la interfaz se pinta de inmediato con los datos del token (usuario provisional)
  // y las páginas piden sus datos en paralelo con /auth/me, que luego trae el perfil completo.
  const [user, setUser] = useState(() => (tokenStore.get() ? usuarioDelToken(tokenStore.get()) : null));
  const [loading, setLoading] = useState(() => !!tokenStore.get() && !usuarioDelToken(tokenStore.get()));
  const toast = useToast();

  const logout = useCallback((silent = false) => {
    // Revoca la sesión en el servidor (tabla sesion_jwt); si falla, igual se cierra localmente
    if (tokenStore.get() && !silent) Auth.logout().catch(() => {});
    tokenStore.set(null);
    setUser(null);
    if (!silent) toast('Cerraste sesión. ¡Hasta pronto!', 'info');
  }, [toast]);

  // Restaurar sesión al cargar (GET /auth/me). Solo un 401/403 invalida el token: ante un fallo
  // de red (status 0) o un 5xx (arranque en frío) se mantiene el usuario provisional del JWT y se
  // reintenta /auth/me más tarde, para no sacar al cajero o al mesero en mitad del servicio.
  const reintento = useRef(null);
  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    let vivo = true;
    let espera = 5000;
    const restaurar = (p) => {
      p.then((u) => { if (vivo) setUser(u); })
        .catch((e) => {
          if (!vivo) return;
          if (e?.status === 401 || e?.status === 403) {
            tokenStore.set(null);
            setUser(null);
            return;
          }
          const provisional = tokenStore.get() ? usuarioDelToken(tokenStore.get()) : null;
          if (!provisional) { tokenStore.set(null); setUser(null); return; }
          setUser((u) => u ?? provisional);
          reintento.current = setTimeout(() => { if (tokenStore.get()) restaurar(Auth.me()); }, espera);
          espera = Math.min(espera * 2, 60000);
        })
        .finally(() => { if (vivo) setLoading(false); });
    };
    restaurar(sesionInicial ?? Auth.me());
    return () => { vivo = false; clearTimeout(reintento.current); };
  }, []);

  // Si cualquier petición devuelve 401 con token, la sesión expiró
  useEffect(() => {
    const onExpired = () => {
      if (!tokenStore.get()) return;
      logout(true);
      toast('Tu sesión expiró. Vuelve a iniciar sesión para continuar.', 'warning');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [logout, toast]);

  /** Respuesta de login/registro/switch-role: { token, expiraEn, usuario } */
  const applySession = (res) => {
    tokenStore.set(res.token);
    setUser(res.usuario);
    return res.usuario;
  };

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuth: !!user,
      /** Personal del restaurante (cualquier rol activo distinto de cliente) */
      isStaff: !!user && !!user.rolActivo && user.rolActivo !== 'usuario',
      isAdmin: !!user?.scope?.includes('admin:full'),
      hasScope: (s) => !!user?.scope?.includes(s),
      /** `usuario` acepta nombre de usuario o correo */
      login: async (usuario, password) => applySession(await Auth.login(usuario, password)),
      register: async (data) => applySession(await Auth.register(data)),
      loginGoogle: async (accessToken) => applySession(await Auth.google(accessToken)),
      /** Cambia el rol activo (solo si el usuario tiene más de uno). Devuelve el usuario nuevo. */
      switchRole: async (rol) => applySession(await Auth.switchRole(rol)),
      refresh: async () => setUser(await Auth.me()),
      logout,
    }),
    [user, loading, logout],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

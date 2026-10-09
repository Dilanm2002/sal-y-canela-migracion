import { create } from 'zustand';
import { api, ApiError, setToken } from '../api/client';

const TOKEN_KEY = 'salycanela_token';

/**
 * sessionStorage (no localStorage) para el token — mismo criterio que el
 * sistema ACTUAL (sessionStorage['salycanela_session']) y que el de
 * DescubreEC: sobrevive a un F5 pero se borra al cerrar la pestaña, sin
 * dejar el JWT dando vueltas entre sesiones de navegador.
 */
const tokenStore = {
  get: (): string | null => {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t: string | null) => {
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* modo privado */ }
  },
};

export interface Usuario {
  id: string;
  usuario: string;
  nombre: string;
  apellido: string;
  email: string | null;
  telefono: string | null;
  activo: boolean;
  roles: string[];
  rolActivo: string;
  scope: string[];
}

interface AuthState {
  user: Usuario | null;
  loading: boolean;
  error: string | null;
  login: (usuario: string, password: string) => Promise<void>;
  register: (dto: { usuario: string; nombre: string; apellido?: string; email?: string; telefono?: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  switchRole: (rol: string) => Promise<void>;
  restaurarSesion: () => Promise<void>;
  limpiarError: () => void;
}

function aplicarSesion(set: any, res: { token: string; usuario: Usuario }) {
  tokenStore.set(res.token);
  setToken(res.token);
  set({ user: res.usuario, loading: false, error: null });
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  loading: true,
  error: null,

  async login(usuario, password) {
    set({ loading: true, error: null });
    try {
      const res = await api.post<{ token: string; usuario: Usuario }>('/auth/login', { usuario, password });
      aplicarSesion(set, res);
    } catch (e) {
      set({ loading: false, error: e instanceof ApiError ? e.message : 'No se pudo iniciar sesión.' });
      throw e;
    }
  },

  async register(dto) {
    set({ loading: true, error: null });
    try {
      const res = await api.post<{ token: string; usuario: Usuario }>('/auth/register', dto);
      aplicarSesion(set, res);
    } catch (e) {
      set({ loading: false, error: e instanceof ApiError ? e.message : 'No se pudo registrar.' });
      throw e;
    }
  },

  async logout() {
    try { await api.post('/auth/logout'); } catch { /* igual se cierra localmente */ }
    tokenStore.set(null);
    setToken(null);
    set({ user: null });
  },

  async switchRole(rol) {
    const res = await api.post<{ token: string; usuario: Usuario }>('/auth/switch-role', { rol });
    aplicarSesion(set, res);
  },

  /** Al cargar la app: si hay token en sessionStorage, confirma con /auth/me que sigue vigente. */
  async restaurarSesion() {
    const t = tokenStore.get();
    if (!t) { set({ loading: false }); return; }
    setToken(t);
    try {
      const user = await api.get<Usuario>('/auth/me');
      set({ user, loading: false });
    } catch {
      tokenStore.set(null);
      setToken(null);
      set({ user: null, loading: false });
    }
  },

  limpiarError() {
    set({ error: null });
  },
}));

/** Para el interceptor de fetch: si cualquier llamada da 401, cierra sesión. */
export function manejarSesionExpirada() {
  useAuth.getState().logout();
}

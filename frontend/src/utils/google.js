/**
 * «Continuar con Google» como en el sitio estático: Google → Supabase Auth → vuelve a /login con el
 * access_token en el #hash → POST /auth/google lo valida contra Supabase (nunca se confía en el
 * cliente) y devuelve la sesión del sistema. Sin librerías: solo la redirección de Supabase.
 *
 * Se activa con VITE_SUPABASE_URL (y opcionalmente VITE_SUPABASE_ANON_KEY) en el build; sin eso
 * el botón no aparece.
 */
const SB = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const KEY_VOLVER = 'salycanela_google_volver';

export const googleDisponible = !!SB;

/** Sale a Google (vía Supabase); al volver, Acceso termina el inicio de sesión. */
export function iniciarConGoogle(volver) {
  try { sessionStorage.setItem(KEY_VOLVER, volver ?? ''); } catch { /* sin almacenamiento */ }
  const q = new URLSearchParams({ provider: 'google', redirect_to: `${window.location.origin}/login` });
  if (ANON) q.set('apikey', ANON);
  window.location.assign(`${SB}/auth/v1/authorize?${q}`);
}

/**
 * Lee la vuelta de Google del #hash (y lo limpia de la barra de direcciones):
 * { token } si salió bien, { error } si Google/Supabase lo rechazó, o null si no es una vuelta de Google.
 */
export function leerVueltaGoogle() {
  const h = window.location.hash.replace(/^#/, '');
  if (!h || !/(access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (p.get('access_token')) return { token: p.get('access_token') };
  return { error: p.get('error_description') || 'No se pudo iniciar sesión con Google.' };
}

/** Adónde volver después de entrar con Google (la página donde estaba). */
export function volverTrasGoogle() {
  try {
    const v = sessionStorage.getItem(KEY_VOLVER);
    sessionStorage.removeItem(KEY_VOLVER);
    return v || null;
  } catch {
    return null;
  }
}

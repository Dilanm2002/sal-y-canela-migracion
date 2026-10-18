import { Logger } from '@nestjs/common';

/** Cada cuánto se llama a sí misma: menos que los 15 min sin tráfico tras los que Render la duerme. */
export const KEEPALIVE_MS = 10 * 60_000;

/**
 * URL a la que la API se llama para no dormirse en el plan gratuito de Render, o null si no aplica.
 * En Render existe RENDER_EXTERNAL_URL (la dirección pública del servicio): la petición entra por el
 * proxy de Render y cuenta como tráfico. KEEPALIVE_URL la reemplaza; KEEPALIVE=false lo apaga.
 * Fuera de Render (local, pruebas) no hace nada.
 */
export function urlKeepAlive(env: NodeJS.ProcessEnv): string | null {
  if (env.KEEPALIVE === 'false' || env.NODE_ENV === 'test') return null;
  const base = env.KEEPALIVE_URL ?? (env.RENDER_EXTERNAL_URL ? `${env.RENDER_EXTERNAL_URL.replace(/\/$/, '')}/health` : null);
  return base || null;
}

/** Arranca el «despertador»: un GET liviano a /health (no toca la base) cada KEEPALIVE_MS. */
export function iniciarKeepAlive(env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch): NodeJS.Timeout | null {
  const url = urlKeepAlive(env);
  if (!url) return null;
  const log = new Logger('KeepAlive');
  log.log(`Activo: GET ${url} cada ${KEEPALIVE_MS / 60_000} min`);
  const t = setInterval(() => {
    fetchFn(url, { signal: AbortSignal.timeout(15_000) })
      .then((r) => { if (!r.ok) log.warn(`/health respondió ${r.status}`); })
      .catch((e: unknown) => log.warn(`No se pudo llamar a /health: ${e instanceof Error ? e.message : String(e)}`));
  }, KEEPALIVE_MS);
  t.unref(); // no impide el cierre ordenado del proceso
  return t;
}

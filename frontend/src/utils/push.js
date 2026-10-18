import { Push } from '../api/client';

/** Clave VAPID base64url → Uint8Array (copiado del estático, index.html ~L5180). */
export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/**
 * Suscribe el navegador del mesero a Web Push para el «Llamar mesero» (02 §20.8).
 * Solo corre con rolActivo 'mesero' y si el navegador soporta Service Worker + PushManager.
 * Nunca lanza: si algo falla, el llamado igual llega en vivo por WebSocket.
 * @returns {Promise<boolean>} true si quedó suscrito
 */
export async function activarPushMesero(user) {
  try {
    if (user?.rolActivo !== 'mesero') return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    const { key } = (await Push.clave()) ?? {};
    if (!key) return false;
    const reg = await navigator.serviceWorker.register('/sw.js');
    if (Notification.permission === 'default') await Notification.requestPermission();
    if (Notification.permission !== 'granted') return false;
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }));
    const { endpoint, keys } = sub.toJSON();
    await Push.suscribir({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
    return true;
  } catch (e) {
    console.warn('No se pudo activar el aviso push del mesero:', e);
    return false;
  }
}

/**
 * Un solo AudioContext para toda la app. El navegador lo deja «suspendido» hasta que la persona toca
 * o teclea algo en la página: se reactiva con el primer toque (y en cada uno, por si el sistema lo
 * vuelve a suspender), así los avisos suenan aunque la pantalla se haya abierto sin tocar nada.
 */
let audio = null;
function contexto() {
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctx) return null;
  audio ??= new Ctx();
  return audio;
}
if (typeof window !== 'undefined') {
  const desbloquear = () => { const c = contexto(); if (c?.state === 'suspended') c.resume().catch(() => {}); };
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, desbloquear, { passive: true }));
}

/** Tono con WebAudio: `notas` = [[frecuencia, ms], …] una tras otra (por defecto un beep). */
export function beep({ ms = 400, freq = 880, volumen = 0.15, notas } = {}) {
  try {
    const ctx = contexto();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    let t = ctx.currentTime + 0.02;
    for (const [hz, dur] of notas ?? [[freq, ms]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      // Entrada y salida suaves (sin «clic»)
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volumen, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur / 1000);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur / 1000 + 0.02);
      t += dur / 1000 + 0.04;
    }
  } catch { /* sin audio */ }
}

/**
 * Aviso de pedido nuevo en cocina: el mismo «ding» de dos notas del sitio estático
 * (_reproducirAvisoPedido): La5 (880 Hz) y Re6 (1174.66 Hz) a 0.15 s, subida de 20 ms y caída a 0.35 s.
 */
export function timbrePedido() {
  try {
    const ctx = contexto();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const ahora = ctx.currentTime;
    [[880, 0], [1174.66, 0.15]].forEach(([freq, retraso]) => {
      const inicio = ahora + retraso;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, inicio);
      gain.gain.linearRampToValueAtTime(0.25, inicio + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + 0.4);
    });
  } catch { /* sin audio */ }
}

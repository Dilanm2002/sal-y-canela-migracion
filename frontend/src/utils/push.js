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

/** Beep corto con WebAudio (aviso de llamado en la pantalla del mesero). */
export function beep({ ms = 400, freq = 880 } = {}) {
  try {
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, ms);
  } catch { /* sin audio */ }
}

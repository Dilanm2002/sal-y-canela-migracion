// Service worker mínimo — solo existe para poder recibir Web Push y
// mostrar la notificación del "Llamar mesero" aunque el teléfono esté
// bloqueado o el navegador en segundo plano. No cachea nada ni interfiere
// con el resto del sitio.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  const title = data.title || '🔔 Caja te está llamando';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'Acércate al despacho',
    vibrate: [500, 200, 500, 200, 500, 200, 500, 200, 500],
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: 'llamado-mesero',
    renotify: true,
    requireInteraction: true
  }));
});

// Tocar el aviso lleva a la pantalla de Mesero (el único rol que recibe este push)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) {
          const enMesero = new URL(c.url).pathname.startsWith('/mesero');
          const ir = enMesero || !('navigate' in c) ? Promise.resolve(c) : c.navigate('/mesero').catch(() => c);
          return ir.then(w => (w || c).focus());
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow('/mesero');
    })
  );
});

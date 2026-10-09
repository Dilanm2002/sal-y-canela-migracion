import webpush from 'web-push';
import { exec, many } from '../db/pool.js';
import { avisarAUsuario, difundir } from '../realtime/hub.js';

let vapidConfigurado = false;
function asegurarVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error('VAPID no configurado en el servidor.');
  if (!vapidConfigurado) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:soporte@salycanela.lat', pub, priv);
    vapidConfigurado = true;
  }
}

/** Reemplaza la Edge Function `enviar-llamado-mesero`. */
export class PushService {
  async registrarSuscripcion(usuId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
    await exec(
      `INSERT INTO push_subscripciones (usu_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
       ON CONFLICT (endpoint) DO UPDATE SET usu_id = EXCLUDED.usu_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [usuId, sub.endpoint, sub.p256dh, sub.auth],
    );
  }

  /**
   * Llama a un mesero específico (o a todos si no se indica, por
   * compatibilidad). Dos canales independientes, igual que hoy: el
   * broadcast en vivo (toast mientras la app está abierta) SIEMPRE se
   * manda; el Web Push (llega con el teléfono bloqueado) es best-effort —
   * si VAPID no está configurado, no debe tumbar el aviso en vivo.
   */
  async llamarMesero(meseroId?: string) {
    if (meseroId) avisarAUsuario(meseroId, 'waiter:called', { meseroId });
    else difundir('waiter:called', { meseroId: null });

    try {
      asegurarVapid();
    } catch {
      return { ok: true, enviados: 0, vencidos: 0, push: 'no configurado' };
    }
    const subs = meseroId
      ? await many<{ id: string; endpoint: string; p256dh: string; auth: string }>('SELECT id, endpoint, p256dh, auth FROM push_subscripciones WHERE usu_id = $1', [meseroId])
      : await many<{ id: string; endpoint: string; p256dh: string; auth: string }>('SELECT id, endpoint, p256dh, auth FROM push_subscripciones');

    if (!subs.length) return { ok: true, enviados: 0, vencidos: 0 };

    const payload = JSON.stringify({ title: '🔔 Caja te está llamando', body: 'Acércate al despacho' });
    let enviados = 0;
    const vencidos: string[] = [];

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { urgency: 'high' });
          enviados++;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) vencidos.push(s.id);
        }
      }),
    );

    if (vencidos.length) {
      await exec(`DELETE FROM push_subscripciones WHERE id = ANY($1::uuid[])`, [vencidos]);
    }
    return { ok: true, enviados, vencidos: vencidos.length };
  }
}

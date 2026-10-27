jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn() }));

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import * as webpush from 'web-push';
import { DbService } from '../../common/db/db.service';
import { RealtimeService } from '../realtime/realtime.service';
import { esEndpointPush, esSuscripcionVencida, LlamarMeseroDto, PAYLOAD_LLAMADO, PushService, SuscripcionPushDto } from './push.module';

const send = webpush.sendNotification as jest.Mock;
const campos = <T extends object>(cls: new () => T, body: unknown) =>
  validateSync(plainToInstance(cls, body) as object, { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);

describe('DTOs push', () => {
  it('suscripción: endpoint https obligatorio', () => {
    expect(campos(SuscripcionPushDto, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'k', auth: 'a' })).toEqual([]);
    expect(campos(SuscripcionPushDto, { endpoint: 'http://inseguro.com/x', p256dh: 'k', auth: 'a' })).toContain('endpoint');
    expect(campos(SuscripcionPushDto, { endpoint: 'https://x.com/y' })).toEqual(expect.arrayContaining(['p256dh', 'auth']));
  });

  it('llamado: meseroId opcional con formato de id', () => {
    expect(campos(LlamarMeseroDto, {})).toEqual([]);
    expect(campos(LlamarMeseroDto, { meseroId: '' })).toEqual([]);
    expect(campos(LlamarMeseroDto, { meseroId: 'usu000000012' })).toEqual([]);
    expect(campos(LlamarMeseroDto, { meseroId: "x'; DROP" })).toContain('meseroId');
  });
});

describe('esSuscripcionVencida', () => {
  it('solo 404 y 410', () => {
    expect(esSuscripcionVencida({ statusCode: 404 })).toBe(true);
    expect(esSuscripcionVencida({ statusCode: 410 })).toBe(true);
    expect(esSuscripcionVencida({ statusCode: 500 })).toBe(false);
    expect(esSuscripcionVencida(new Error('red'))).toBe(false);
    expect(esSuscripcionVencida(null)).toBe(false);
  });
});

describe('PushService.llamarMesero', () => {
  const env = { ...process.env };
  let db: { query: jest.Mock; exec: jest.Mock };
  let rt: { aUsuario: jest.Mock; difundir: jest.Mock };
  let svc: PushService;

  beforeEach(() => {
    db = { query: jest.fn(), exec: jest.fn().mockResolvedValue(1) };
    rt = { aUsuario: jest.fn(), difundir: jest.fn() };
    svc = new PushService(db as unknown as DbService, rt as unknown as RealtimeService);
    send.mockReset();
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('sin VAPID: avisa en vivo igual y responde push no configurado', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await expect(svc.llamarMesero('usu001')).resolves.toEqual({ ok: true, enviados: 0, vencidos: 0, push: 'no configurado' });
    expect(rt.aUsuario).toHaveBeenCalledWith('usu001', 'waiter:called', { meseroId: 'usu001' });
    expect(db.query).not.toHaveBeenCalled();
    expect(svc.clavePublica()).toEqual({ key: null });
  });

  it('sin mesero: difunde a todos con meseroId null', async () => {
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    db.query.mockResolvedValue([]);
    await expect(svc.llamarMesero()).resolves.toEqual({ ok: true, enviados: 0, vencidos: 0 });
    expect(rt.difundir).toHaveBeenCalledWith('waiter:called', { meseroId: null });
    expect(db.query.mock.calls[0][1]).toBeUndefined();
  });

  it('cuenta enviados y borra las suscripciones 404/410', async () => {
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
    db.query.mockResolvedValue([
      { id: 'a', endpoint: 'https://p/a', p256dh: 'k', auth: 'x' },
      { id: 'b', endpoint: 'https://p/b', p256dh: 'k', auth: 'x' },
      { id: 'c', endpoint: 'https://p/c', p256dh: 'k', auth: 'x' },
      { id: 'd', endpoint: 'https://p/d', p256dh: 'k', auth: 'x' },
    ]);
    send.mockImplementation(async (sub: { endpoint: string }) => {
      if (sub.endpoint.endsWith('/b')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      if (sub.endpoint.endsWith('/c')) throw Object.assign(new Error('nf'), { statusCode: 404 });
      if (sub.endpoint.endsWith('/d')) throw Object.assign(new Error('fallo'), { statusCode: 500 });
    });
    await expect(svc.llamarMesero('usu001')).resolves.toEqual({ ok: true, enviados: 1, vencidos: 2 });
    expect(db.query.mock.calls[0][1]).toEqual(['usu001']);
    expect(send).toHaveBeenCalledWith({ endpoint: 'https://p/a', keys: { p256dh: 'k', auth: 'x' } }, PAYLOAD_LLAMADO, { urgency: 'high' });
    expect(db.exec).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM push_subscripciones'), [expect.arrayContaining(['b', 'c'])]);
    expect(JSON.parse(PAYLOAD_LLAMADO)).toEqual({ title: '🔔 Caja te está llamando', body: 'Acércate al despacho' });
  });
});

describe('esEndpointPush (solo servicios push de los navegadores)', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/QGx',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('acepta %s', (e) => expect(esEndpointPush(e)).toBe(true));
  it.each([
    'https://10.0.0.5:8080/internal',
    'https://attacker.example/x',
    'https://fcm.googleapis.com.attacker.example/x',
    'https://fcm.googleapis.com:8443/x',
    'http://fcm.googleapis.com/x',
    'no es url',
  ])('rechaza %s', (e) => expect(esEndpointPush(e)).toBe(false));
});

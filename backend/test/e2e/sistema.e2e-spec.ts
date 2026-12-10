import { NestExpressApplication } from '@nestjs/platform-express';
import { WebSocket } from 'ws';
import { Rol } from '../../src/common/auth/scopes';
import { SessionService } from '../../src/common/auth/session.service';
import { RealtimeService } from '../../src/modules/realtime/realtime.service';
import { bearer, createTestApp, db, describeDb, http, limpiarQa, usuarioConToken, wsUrl } from './helpers';

/** Infraestructura transversal: health, errores RFC 7807, contratos, sesiones y WebSocket. */
describeDb('Sistema (E2E)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    if (!app) return;
    await limpiarQa(app);
    await app.close();
  });

  it('GET /health (Express, sin prefijo) → { ok, ts }', async () => {
    const r = await http(app).raw().get('/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, ts: expect.any(String) });
  });

  it('en producción: health y contratos no muestran nada interno a visitantes ni a clientes; el admin sí', async () => {
    const [cliente, admin] = await Promise.all([usuarioConToken(app, [Rol.USUARIO]), usuarioConToken(app, [Rol.ADMINISTRADOR])]);
    const antes = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      // Visitante y cliente: solo si está arriba
      for (const req of [http(app).get('/health'), http(app).get('/health').set(bearer(cliente.token))]) {
        const r = await req;
        expect(r.status).toBe(200);
        expect(Object.keys(r.body).sort()).toEqual(['status', 'timestamp']);
        expect(r.body.status).toBe('UP');
      }
      // Contratos (mapa completo de la API): 404 como si no existieran
      expect((await http(app).get('/contracts')).status).toBe(404);
      expect((await http(app).get('/contracts/salycanela-openapi.yaml')).status).toBe(404);
      expect((await http(app).get('/contracts/salycanela-openapi.yaml').set(bearer(cliente.token))).status).toBe(404);
      // Administrador: detalle completo y contratos
      const det = await http(app).get('/health').set(bearer(admin.token));
      expect(det.body).toMatchObject({ database: { status: 'UP' }, instance: expect.any(Object) });
      expect((await http(app).get('/contracts/salycanela-openapi.yaml').set(bearer(admin.token))).status).toBe(200);
    } finally {
      process.env.NODE_ENV = antes;
    }
  });

  it('GET /api/v1/health → base UP con latencia y métricas', async () => {
    const r = await http(app).get('/health');
    expect(r.status).toBe(200);
    expect(r.headers['x-request-id']).toBeTruthy();
    expect(r.body).toMatchObject({ status: 'UP', service: 'sal-y-canela', database: { status: 'UP' } });
    expect(r.body.database.tablas).toBeGreaterThan(20);
  });

  it('GET /api/v1/health sigue en UP si la base no tiene el registro de migraciones (ops.migracion)', async () => {
    await db(app).exec('ALTER SCHEMA ops RENAME TO ops_e2e');
    try {
      const r = await http(app).get('/health');
      expect(r.body).toMatchObject({ status: 'UP', database: { status: 'UP', migraciones: 0 } });
    } finally {
      await db(app).exec('ALTER SCHEMA ops_e2e RENAME TO ops');
    }
  });

  it('ruta inexistente → 404 application/problem+json en español con request_id', async () => {
    const r = await http(app).get('/no-existe').set('X-Request-Id', 'prueba-e2e-123');
    expect(r.status).toBe(404);
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(r.body).toMatchObject({ status: 404, title: 'Recurso no encontrado', request_id: 'prueba-e2e-123' });
    expect(r.body.detail).toMatch(/^No existe la ruta GET/);
  });

  it('catálogo de errores y contratos', async () => {
    const e = await http(app).get('/errores/502');
    expect(e.body).toMatchObject({ status: 502, title: 'Error del servicio externo' });
    const c = await http(app).get('/contracts/salycanela-openapi.yaml');
    expect(c.status).toBe(200);
    expect(c.text).toContain('Sal y Canela');
  });

  it('SessionService: emite, resuelve con el rol activo (D2) y revoca', async () => {
    const u = await usuarioConToken(app, [Rol.CAJERO, Rol.MESERO], Rol.MESERO);
    const sesiones = app.get(SessionService);
    const payload = JSON.parse(Buffer.from(u.token.split('.')[1], 'base64url').toString());
    const resuelto = await sesiones.resolver(payload);
    expect(resuelto).toMatchObject({ sub: u.usuId, rolActivo: 'mesero' });
    expect(resuelto!.scope).not.toContain('caja:gestionar');
    await sesiones.revocar(payload.jti);
    expect(await sesiones.resolver(payload)).toBeNull();
  });

  it('WebSocket: sin token 1008; con token recibe connected y las difusiones', async () => {
    const sinToken = await new Promise<number>((ok) => new WebSocket(wsUrl(app)).on('close', (code) => ok(code)));
    expect(sinToken).toBe(1008);

    const u = await usuarioConToken(app, [Rol.COCINERO]);
    const ws = new WebSocket(wsUrl(app, u.token));
    const mensajes: { canal: string; payload: unknown }[] = [];
    await new Promise<void>((ok, mal) => {
      ws.on('message', (m) => {
        mensajes.push(JSON.parse(String(m)));
        if (mensajes.length === 1) app.get(RealtimeService).difundir('menu:changed', { fecha: '2026-10-13' });
        if (mensajes.length === 2) ok();
      });
      ws.on('error', mal);
    });
    expect(mensajes[0]).toMatchObject({ canal: 'connected', payload: { usuId: u.usuId } });
    expect(mensajes[1]).toMatchObject({ canal: 'menu:changed', payload: { fecha: '2026-10-13' } });
    ws.close();
  });
});

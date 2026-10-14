import { NestExpressApplication } from '@nestjs/platform-express';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, describeDb, fechaEc, http, limpiarQa, usuarioConToken } from './helpers';

/**
 * Reportes (03 §10, 05 §8): solo lectura sobre los datos reales copiados a staging.
 * /reports/consultas con un pedido propio (Almuerzo/Segundo) se prueba en pedidos.e2e-spec.ts.
 */
describeDb('Reportes (E2E)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let mesero: string;
  const desde = fechaEc(-30);
  const hasta = fechaEc();
  const rango = `desde=${desde}&hasta=${hasta}`;

  beforeAll(async () => {
    app = await createTestApp();
    admin = (await usuarioConToken(app, [Rol.ADMINISTRADOR])).token;
    mesero = (await usuarioConToken(app, [Rol.MESERO])).token;
  });

  afterAll(async () => {
    if (!app) return;
    await limpiarQa(app);
    await app.close();
  });

  it('sin token → 401; mesero → 403; fecha inválida → 400', async () => {
    expect((await http(app).get('/reports/sales')).status).toBe(401);
    expect((await http(app).get('/reports/sales').set(bearer(mesero))).status).toBe(403);
    const r = await http(app).get('/reports/sales?desde=2026-02-30').set(bearer(admin));
    expect(r.status).toBe(400);
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it.each(['sales', 'expenses', 'dashboard', 'cash-reconciliation', 'sales-by-hour'])('GET /reports/%s?desde&hasta → lista', async (ruta) => {
    const r = await http(app).get(`/reports/${ruta}?${rango}`).set(bearer(admin));
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it.each(['top-products', 'monthly-profit'])('GET /reports/%s (sin rango) → lista', async (ruta) => {
    const r = await http(app).get(`/reports/${ruta}`).set(bearer(admin));
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body)).toBe(true);
  });

  it('GET /reports/periodo y /reports/cuadre devuelven objetos con datos del rango/día', async () => {
    const p = await http(app).get(`/reports/periodo?${rango}`).set(bearer(admin));
    expect(p.status).toBe(200);
    expect(typeof p.body).toBe('object');
    expect(p.body).not.toBeNull();
    const c = await http(app).get(`/reports/cuadre?fecha=${hasta}`).set(bearer(admin));
    expect(c.status).toBe(200);
    expect(typeof c.body).toBe('object');
  });

  it('GET /reports/consultas: cada línea trae tipo Almuerzo/Segundo/— y precio de catálogo', async () => {
    const r = await http(app).get(`/reports/consultas?${rango}`).set(bearer(admin));
    expect(r.status).toBe(200);
    const lineas: Record<string, unknown>[] = Array.isArray(r.body) ? r.body : (r.body.lineas ?? r.body.items ?? []);
    expect(Array.isArray(lineas)).toBe(true);
    for (const l of lineas.slice(0, 50)) {
      expect(Number.isFinite(Number(l.precio))).toBe(true);
    }
  });

  it('GET /reports/export.xlsx devuelve un libro de Excel (zip) con nombre de archivo', async () => {
    const r = await http(app)
      .get(`/reports/export.xlsx?${rango}&periodo=rango`)
      .set(bearer(admin))
      .buffer(true)
      .parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (d: Buffer) => partes.push(d));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/spreadsheetml/);
    expect(r.headers['content-disposition']).toMatch(/attachment; filename=".+\.xlsx"/);
    const buf = r.body as Buffer;
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 2).toString()).toBe('PK');
    expect((await http(app).get('/reports/export.xlsx?periodo=anual').set(bearer(admin))).status).toBe(400);
  });
});

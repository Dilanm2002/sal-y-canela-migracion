import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, db, describeDb, escucharWs, fechaEc, http, idem, limpiarQa, usuarioConToken } from './helpers';

/** Gastos, categorías de gasto, resumen del día y cierre de caja (03 §6, §17.2). */
describeDb('Caja y gastos (E2E)', () => {
  let app: NestExpressApplication;
  let cajero: string;
  let admin: string;
  let mesero: string;
  const categorias: string[] = [];
  const gastos: string[] = [];
  /** Fecha antigua sin cierre real: el cierre QA se crea y se borra (limpiarQa borra por cierre_usu_id). */
  let fechaCierre = '2020-01-15';

  beforeAll(async () => {
    app = await createTestApp();
    cajero = (await usuarioConToken(app, [Rol.CAJERO])).token;
    admin = (await usuarioConToken(app, [Rol.ADMINISTRADOR])).token;
    mesero = (await usuarioConToken(app, [Rol.MESERO])).token;
    // Busca un día de 2020 sin cierre para no pisar datos reales copiados de producción
    for (let d = 1; d <= 28; d++) {
      const f = `2020-02-${String(d).padStart(2, '0')}`;
      if (!(await db(app).one('SELECT 1 FROM cierres_caja WHERE cierre_fecha = $1', [f]))) {
        fechaCierre = f;
        break;
      }
    }
  });

  afterAll(async () => {
    if (!app) return;
    if (gastos.length) await db(app).exec('DELETE FROM gastos WHERE gast_id = ANY($1)', [gastos]);
    await limpiarQa(app);
    if (categorias.length) await db(app).exec('DELETE FROM categorias_gasto WHERE catgast_id = ANY($1)', [categorias]);
    await db(app).exec("DELETE FROM cierres_caja WHERE cierre_notas = 'QA cierre e2e'");
    await app.close();
  });

  it('sin token → 401; un mesero (sin caja:gestionar) → 403', async () => {
    expect((await http(app).get('/gastos')).status).toBe(401);
    const r = await http(app).get('/gastos').set(bearer(mesero));
    expect(r.status).toBe(403);
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('categorías de gasto: crear (201) y duplicado sin importar mayúsculas/tildes → 409', async () => {
    const nombre = `QA Gasto ${randomBytes(3).toString('hex')}`;
    const r = await http(app).post('/gastos/categorias').set(bearer(cajero)).send({ nombre });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ catgast_id: expect.any(String), catgast_nombre: nombre });
    categorias.push(r.body.catgast_id);

    const dup = await http(app).post('/gastos/categorias').set(bearer(cajero)).send({ nombre: `  ${nombre.toUpperCase()} ` });
    expect(dup.status).toBe(409);
    expect(dup.body.detail).toBe('Esa categoría ya existe.');

    const lista = await http(app).get('/gastos/categorias').set(bearer(cajero));
    expect(lista.status).toBe(200);
    expect(lista.body.map((c: { catgast_id: string }) => c.catgast_id)).toContain(r.body.catgast_id);
  });

  it('POST /gastos valida (monto, fecha futura, categoría inexistente) y crea con hoy/hora de Ecuador', async () => {
    const malMonto = await http(app).post('/gastos').set(bearer(cajero)).send({ descripcion: 'QA gasto', monto: 0 });
    expect(malMonto.status).toBe(400);
    expect(malMonto.body.errors?.length).toBeGreaterThan(0);
    // La fecha la elige solo el administrador (y no puede ser futura); al cajero se le registra hoy
    const futura = await http(app).post('/gastos').set(bearer(admin)).send({ descripcion: 'QA gasto', monto: 1, fecha: fechaEc(2) });
    expect(futura.status).toBe(400);
    const otroDia = await http(app).post('/gastos').set(bearer(cajero)).send({ descripcion: 'QA gasto otro día', monto: 0.1, fecha: fechaEc(-3) });
    expect(otroDia.status).toBe(201);
    gastos.push(otroDia.body.gast_id);
    expect(String(otroDia.body.gast_fecha).slice(0, 10)).toBe(fechaEc());
    const sinCat = await http(app)
      .post('/gastos')
      .set(bearer(cajero))
      .send({ descripcion: 'QA gasto', monto: 1, categoriaId: '00000000-0000-4000-8000-000000000000' });
    expect(sinCat.status).toBe(400);
    expect(sinCat.body.detail).toBe('La categoría de gasto no existe.');

    const ws = await escucharWs(app, cajero);
    try {
      const r = await http(app)
        .post('/gastos')
        .set(bearer(cajero))
        .send({ descripcion: 'QA gasto e2e', monto: 1.25, categoriaId: categorias[0], metodoPago: 'efectivo' });
      expect(r.status).toBe(201);
      gastos.push(r.body.gast_id);
      expect(r.body).toMatchObject({ gast_descripcion: 'QA gasto e2e', gast_metodo_pago: 'efectivo', catgast_nombre: expect.any(String) });
      expect(Number(r.body.gast_monto)).toBe(1.25);
      const m = await ws.esperar((x) => x.canal === 'expenses:changed');
      expect(m.payload).toMatchObject({ tipo: 'creado' });
    } finally {
      ws.cerrar();
    }

    const lista = await http(app).get(`/gastos?desde=${fechaEc(-1)}&hasta=${fechaEc()}`).set(bearer(cajero));
    expect(lista.status).toBe(200);
    expect(lista.body.map((g: { gast_id: string }) => g.gast_id)).toContain(gastos[0]);
    expect((await http(app).get(`/gastos?desde=${fechaEc()}&hasta=${fechaEc(-3)}`).set(bearer(admin))).status).toBe(400); // el rango lo elige el administrador
  });

  it('DELETE /gastos/:id: de hoy → 204, inexistente → 404, de otro día → 409', async () => {
    const r = await http(app).post('/gastos').set(bearer(cajero)).send({ descripcion: 'QA borrar', monto: 0.5 });
    expect(r.status).toBe(201);
    expect((await http(app).delete(`/gastos/${r.body.gast_id}`).set(bearer(cajero))).status).toBe(204);
    expect((await http(app).delete(`/gastos/${r.body.gast_id}`).set(bearer(cajero))).status).toBe(404);

    // Un gasto de ayer solo lo puede registrar el administrador
    const ayer = await http(app).post('/gastos').set(bearer(admin)).send({ descripcion: 'QA ayer', monto: 0.75, fecha: fechaEc(-1) });
    expect(ayer.status).toBe(201);
    gastos.push(ayer.body.gast_id);
    const no = await http(app).delete(`/gastos/${ayer.body.gast_id}`).set(bearer(cajero));
    expect(no.status).toBe(409);
    expect(no.body.detail).toBe('Solo se pueden eliminar gastos de hoy.');
  });

  it('GET /cash/summary: el administrador ve ventas y gastos; el cajero solo los gastos (no las ventas del negocio)', async () => {
    const delCajero = await http(app).get(`/cash/summary?fecha=${fechaEc()}`).set(bearer(cajero));
    expect(delCajero.status).toBe(200);
    expect(delCajero.body.ventas).toBeUndefined();
    expect(delCajero.body.gastos).toMatchObject({ efectivo: expect.anything() });
    const r = await http(app).get(`/cash/summary?fecha=${fechaEc()}`).set(bearer(admin));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      fecha: fechaEc(),
      ventas: { num_facturas: expect.anything(), total: expect.anything(), efectivo_neto: expect.anything(), transferencia: expect.anything() },
      gastos: { efectivo: expect.anything(), transferencia: expect.anything(), externo: expect.anything(), total: expect.anything() },
    });
    expect(Number(r.body.gastos.efectivo)).toBeGreaterThanOrEqual(1.25);
    expect((await http(app).get('/cash/summary?fecha=2026-13-40').set(bearer(cajero))).status).toBe(400);
  });

  it('cierre de caja: GET null → POST (Idempotency-Key obligatoria, repetir no duplica) → GET con cerrado_por_nombre', async () => {
    const antes = await http(app).get(`/cash/close?fecha=${fechaCierre}`).set(bearer(admin));
    expect(antes.status).toBe(200);
    expect(antes.body).toBeNull();

    const cuerpo = { fecha: fechaCierre, fondoInicial: 20, efectivoContado: 25.5, notas: 'QA cierre e2e' };
    expect((await http(app).post('/cash/close').set(bearer(admin)).send(cuerpo)).status).toBe(400);
    const futura = await http(app).post('/cash/close').set(bearer(admin)).set(idem()).send({ ...cuerpo, fecha: fechaEc(3) });
    expect(futura.status).toBe(400);
    // El cajero solo cierra la caja de hoy: un día pasado → 403 (no puede reescribir cierres anteriores)
    const pasado = await http(app).post('/cash/close').set(bearer(cajero)).set(idem()).send(cuerpo);
    expect(pasado.status).toBe(403);

    const clave = idem();
    const r = await http(app).post('/cash/close').set(bearer(admin)).set(clave).send(cuerpo);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ cierre_fecha: expect.any(String), cerrado_por_nombre: 'QA Prueba' });
    expect(Number(r.body.cierre_efectivo_contado)).toBe(25.5);
    expect(Number(r.body.cierre_diferencia)).toBeCloseTo(25.5 - Number(r.body.cierre_efectivo_esperado), 2);

    const otra = await http(app).post('/cash/close').set(bearer(admin)).set(clave).send(cuerpo);
    expect(otra.status).toBe(200);
    expect(otra.body.cierre_id).toBe(r.body.cierre_id);
    const n = await db(app).one<{ n: number }>('SELECT count(*)::int AS n FROM cierres_caja WHERE cierre_fecha = $1', [fechaCierre]);
    expect(n?.n).toBe(1);

    // El cajero no puede consultar días pasados: GET con otra fecha devuelve el cierre de hoy
    const delCajero = await http(app).get(`/cash/close?fecha=${fechaCierre}`).set(bearer(cajero));
    expect(delCajero.body?.cierre_id ?? null).not.toBe(r.body.cierre_id);
  });

  it('cierre a ciegas: el cajero cierra hoy sin ver ventas, esperado ni diferencia (solo si hoy no hay un cierre real)', async () => {
    const hoy = fechaEc();
    if (await db(app).one('SELECT 1 FROM cierres_caja WHERE cierre_fecha = $1', [hoy])) return; // no pisar un cierre real
    try {
      const r = await http(app).post('/cash/close').set(bearer(cajero)).set(idem()).send({ fecha: hoy, fondoInicial: 20, efectivoContado: 21, notas: 'QA cierre e2e' });
      expect(r.status).toBe(200);
      expect(r.body.cierre_efectivo_esperado).toBeUndefined();
      expect(r.body.cierre_diferencia).toBeUndefined();
      expect(r.body.cierre_efectivo_ventas).toBeUndefined();
      const delAdmin = await http(app).get(`/cash/close?fecha=${hoy}`).set(bearer(admin));
      expect(delAdmin.body.cierre_diferencia).toEqual(expect.anything());
    } finally {
      await db(app).exec("DELETE FROM cierres_caja WHERE cierre_fecha = $1 AND cierre_notas = 'QA cierre e2e'", [hoy]);
    }
  });
});

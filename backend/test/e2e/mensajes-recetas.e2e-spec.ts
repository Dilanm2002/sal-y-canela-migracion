import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, db, describeDb, http, limpiarQa, usuarioConToken } from './helpers';

/** Mensajes de contacto (03 §9) y recetas (03 §11). */
describeDb('Mensajes y recetas (E2E)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let cocinero: string;
  let mesero: string;
  const mensajes: string[] = [];
  const recetas: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
    admin = (await usuarioConToken(app, [Rol.ADMINISTRADOR])).token;
    cocinero = (await usuarioConToken(app, [Rol.COCINERO])).token;
    mesero = (await usuarioConToken(app, [Rol.MESERO])).token;
  });

  afterAll(async () => {
    if (!app) return;
    if (mensajes.length) await db(app).exec('DELETE FROM mensajes WHERE mens_id = ANY($1)', [mensajes]);
    if (recetas.length) await db(app).exec('DELETE FROM recetas WHERE rec_id = ANY($1)', [recetas]);
    await limpiarQa(app);
    await app.close();
  });

  it('POST /messages (público): valida, crea y limita a uno por correo cada 5 minutos (429)', async () => {
    const email = `qa_${randomBytes(4).toString('hex')}@prueba.salycanela.lat`;
    const malo = await http(app).post('/messages').send({ nombre: 'Q1', email: 'no-es-correo', telefono: '123', mensaje: 'corto' });
    expect(malo.status).toBe(400);
    expect(malo.body.errors.length).toBeGreaterThanOrEqual(3);

    const r = await http(app)
      .post('/messages')
      .send({ nombre: 'QA Prueba', email, telefono: '0991234567', mensaje: 'Mensaje de prueba QA de la suite e2e.' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ mens_id: expect.any(String) });
    mensajes.push(r.body.mens_id);

    const otra = await http(app).post('/messages').send({ nombre: 'QA Prueba', email: email.toUpperCase(), mensaje: 'Segundo mensaje QA seguido.' });
    expect(otra.status).toBe(429);
    expect(otra.body.detail).toBe('Ya enviaste un mensaje hace poco. Intenta más tarde.');
  });

  it('bandeja: unread-count, lista y marcar leído (204, inexistente 404); mesero → 403', async () => {
    expect((await http(app).get('/messages').set(bearer(mesero))).status).toBe(403);
    const c0 = await http(app).get('/messages/unread-count').set(bearer(admin));
    expect(c0.status).toBe(200);
    expect(c0.body.count).toBeGreaterThanOrEqual(1);

    const lista = await http(app).get('/messages').set(bearer(admin));
    expect(lista.status).toBe(200);
    const m = lista.body.find((x: { mens_id: string }) => x.mens_id === mensajes[0]);
    expect(m).toMatchObject({ mens_nombre: 'QA Prueba', mens_telefono: '0991234567', mens_leido: false });

    expect((await http(app).patch(`/messages/${mensajes[0]}/read`).set(bearer(admin))).status).toBe(204);
    const c1 = await http(app).get('/messages/unread-count').set(bearer(admin));
    expect(c1.body.count).toBe(c0.body.count - 1);
    expect((await http(app).patch('/messages/mens999999999/read').set(bearer(admin))).status).toBe(404);
  });

  it('recetas: admin crea con secciones e ingredientes; cocinero lee; mesero 403; borrar → 404 después', async () => {
    const cuerpo = {
      titulo: `QA Receta ${randomBytes(3).toString('hex')}`,
      secciones: [
        { nombre: 'Base', ingredientes: [{ nombre: 'Arroz', unidad: 'tz', cantidad: '2' }, { nombre: 'Agua', unidad: 'tz', cantidad: '4' }] },
        { nombre: 'Aliño', ingredientes: [{ nombre: 'Sal' }] },
      ],
    };
    expect((await http(app).post('/recipes').set(bearer(cocinero)).send(cuerpo)).status).toBe(403);
    expect((await http(app).post('/recipes').set(bearer(admin)).send({ titulo: '' })).status).toBe(400);

    const r = await http(app).post('/recipes').set(bearer(admin)).send(cuerpo);
    expect(r.status).toBe(201);
    recetas.push(r.body.rec_id);
    expect(r.body.rec_titulo).toBe(cuerpo.titulo);
    expect(JSON.stringify(r.body)).toContain('Arroz');
    expect(JSON.stringify(r.body)).toContain('Aliño');

    const lista = await http(app).get('/recipes').set(bearer(cocinero));
    expect(lista.status).toBe(200);
    expect(lista.body.map((x: { rec_id: string }) => x.rec_id)).toContain(r.body.rec_id);
    const una = await http(app).get(`/recipes/${r.body.rec_id}`).set(bearer(admin));
    expect(una.status).toBe(200);
    expect((await http(app).get('/recipes').set(bearer(mesero))).status).toBe(403);
    expect((await http(app).get('/recipes/no-es-uuid').set(bearer(admin))).status).toBe(400);

    expect((await http(app).delete(`/recipes/${r.body.rec_id}`).set(bearer(admin))).status).toBe(204);
    expect((await http(app).get(`/recipes/${r.body.rec_id}`).set(bearer(admin))).status).toBe(404);
  });
});

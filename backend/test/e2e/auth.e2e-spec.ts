import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, crearUsuarioQa, describeDb, http, limpiarQa, login, registrarQa } from './helpers';

/** /auth/*: register, login, me, switch-role (D2), change-password y logout que revoca. */
describeDb('Auth (E2E)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    if (!app) return;
    await limpiarQa(app);
    await app.close();
  });

  it('register crea un cliente con rol usuario, emite token y rechaza duplicados (409)', async () => {
    const usuario = `qa_${randomBytes(4).toString('hex')}`;
    const r = await http(app)
      .post('/auth/register')
      .send({ usuario, nombre: 'QA', apellido: 'Registro', email: `${usuario}@prueba.salycanela.lat`, telefono: '0991234567', password: 'clave-qa-1' });
    expect(r.status).toBe(201);
    registrarQa(r.body.usuario.id);
    expect(r.body).toMatchObject({ token: expect.any(String), usuario: { usuario, roles: ['usuario'], rolActivo: 'usuario' } });
    expect(r.body.usuario.scope).toEqual(['catalogo:leer', 'pedidos:crear']);

    const dup = await http(app).post('/auth/register').send({ usuario, nombre: 'QA', email: `otro.${usuario}@prueba.salycanela.lat`, telefono: '0991234568', password: 'clave-qa-1' });
    expect(dup.status).toBe(409);
    expect(dup.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(dup.body.detail).toBe('El nombre de usuario ya existe.');
  });

  it('register solo con correo (sitio): genera un usuario interno, entra con el correo y rechaza el correo repetido', async () => {
    const correo = `qa.solo${randomBytes(3).toString('hex')}@prueba.salycanela.lat`;
    const r = await http(app).post('/auth/register').send({ nombre: 'QA', email: correo, telefono: '0991234567', password: 'clave-qa-1' });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    registrarQa(r.body.usuario.id);
    expect(r.body.usuario.usuario).toMatch(/^qa\.solo[0-9a-f]+_[0-9a-f]{6}$/);
    expect(await login(app, { usuario: correo, password: 'clave-qa-1' })).toEqual(expect.any(String));
    const dup = await http(app).post('/auth/register').send({ nombre: 'QA', email: correo.toUpperCase(), telefono: '0991234567', password: 'clave-qa-1' });
    expect(dup.status).toBe(409);
    expect(dup.body.detail).toBe('El correo ya está registrado.');
  });

  it('el límite de login no se salta con tokens falsificados (sub distinto por petición) → 429', async () => {
    const ip = `10.250.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
    const forjado = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
    const estados: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await http(app).raw().post('/api/v1/auth/login')
        .set('X-Forwarded-For', ip).set(bearer(forjado(`falso${i}${randomBytes(3).toString('hex')}`)))
        // Una cuenta distinta por intento: aquí se prueba el límite por IP, no la suspensión por cuenta
        .send({ usuario: `qa_no_existe_${i}_${randomBytes(3).toString('hex')}`, password: 'x' });
      estados.push(r.status);
    }
    expect(estados.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(estados.slice(5)).toEqual([429, 429]);
  });

  it('4 intentos fallidos seguidos suspenden la cuenta 4 min (429), aunque luego la contraseña sea la correcta', async () => {
    const u = await crearUsuarioQa(app, [Rol.CAJERO]);
    const ip = `10.251.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
    const intento = (password: string) => http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', ip).send({ usuario: u.usuario, password });
    const restantes: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await intento('incorrecta');
      expect(r.status).toBe(401);
      restantes.push(r.body.intentosRestantes);
    }
    expect(restantes).toEqual([3, 2, 1]);
    const cuarto = await intento('incorrecta');
    expect(cuarto.status).toBe(429);
    expect(cuarto.body).toMatchObject({ code: 'LOGIN_BLOQUEADO', reintentarEn: expect.any(Number) });
    expect(cuarto.body.reintentarEn).toBeGreaterThan(230);
    const correcta = await intento(u.password);
    expect(correcta.status).toBe(429);
    expect(correcta.body.code).toBe('LOGIN_BLOQUEADO');
  });

  it('register valida el cuerpo (400 con errors[] en español)', async () => {
    const r = await http(app).post('/auth/register').send({ usuario: 'x', nombre: 'Q', password: '1' });
    expect(r.status).toBe(400);
    expect(r.body.errors?.length).toBeGreaterThan(0);
  });

  it('login correcto → token; contraseña mala → 401 sin enumerar cuentas', async () => {
    const u = await crearUsuarioQa(app, [Rol.CAJERO]);
    const token = await login(app, u);
    expect(token).toEqual(expect.any(String));

    const mal = await http(app).post('/auth/login').send({ usuario: u.usuario, password: 'incorrecta' });
    expect(mal.status).toBe(401);
    expect(mal.body.detail).toBe('Usuario o contraseña incorrectos.');
    const noExiste = await http(app).post('/auth/login').send({ usuario: `qa_no_existe_${randomBytes(3).toString('hex')}`, password: 'x' });
    expect(noExiste.status).toBe(401);
    expect(noExiste.body.detail).toBe(mal.body.detail);
  });

  it('me devuelve el usuario con el rol activo de la sesión; sin token → 401', async () => {
    const u = await crearUsuarioQa(app, [Rol.CAJERO, Rol.MESERO]);
    const token = await login(app, u);
    const me = await http(app).get('/auth/me').set(bearer(token));
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: u.usuId, usuario: u.usuario, rolActivo: 'cajero' });
    expect(me.body.roles.sort()).toEqual(['cajero', 'mesero']);
    expect((await http(app).get('/auth/me')).status).toBe(401);
  });

  it('switch-role restringe los scopes al rol nuevo (D2) y revoca el token anterior', async () => {
    const u = await crearUsuarioQa(app, [Rol.CAJERO, Rol.MESERO]);
    const tCajero = await login(app, u);
    expect((await http(app).get('/pedidos/cobrados').set(bearer(tCajero))).status).toBe(200);

    const sw = await http(app).post('/auth/switch-role').set(bearer(tCajero)).send({ rol: 'mesero' });
    expect(sw.status).toBe(200);
    expect(sw.body.usuario).toMatchObject({ rolActivo: 'mesero' });
    expect(sw.body.usuario.scope).not.toContain('caja:gestionar');
    const tMesero = sw.body.token as string;

    expect((await http(app).get('/pedidos/cobrados').set(bearer(tMesero))).status).toBe(403);
    expect((await http(app).get('/pedidos/activos').set(bearer(tMesero))).status).toBe(200);
    expect((await http(app).get('/auth/me').set(bearer(tCajero))).status).toBe(401);

    const sinRol = await http(app).post('/auth/switch-role').set(bearer(tMesero)).send({ rol: 'administrador' });
    expect(sinRol.status).toBe(400);
    expect(sinRol.body.detail).toBe('No tienes ese rol asignado.');
  });

  it('change-password cierra las otras sesiones y deja la actual', async () => {
    const u = await crearUsuarioQa(app, [Rol.USUARIO]);
    const t1 = await login(app, u);
    const t2 = await login(app, u);
    const mal = await http(app).post('/auth/change-password').set(bearer(t1)).send({ actual: 'otra', nueva: 'nueva-qa-1' });
    expect(mal.status).toBe(400);
    const ok = await http(app).post('/auth/change-password').set(bearer(t1)).send({ actual: u.password, nueva: 'nueva-qa-1' });
    expect(ok.status).toBe(204);
    expect((await http(app).get('/auth/me').set(bearer(t1))).status).toBe(200);
    expect((await http(app).get('/auth/me').set(bearer(t2))).status).toBe(401);
    expect(await login(app, { usuario: u.usuario, password: 'nueva-qa-1' })).toEqual(expect.any(String));
  });

  it('logout → 204 y el token queda revocado (401)', async () => {
    const u = await crearUsuarioQa(app, [Rol.USUARIO]);
    const token = await login(app, u);
    expect((await http(app).post('/auth/logout').set(bearer(token))).status).toBe(204);
    const r = await http(app).get('/auth/me').set(bearer(token));
    expect(r.status).toBe(401);
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('google sin Supabase configurado → 400 en español', async () => {
    const r = await http(app).post('/auth/google').send({ access_token: 'token-de-prueba-qa' });
    expect([400, 401]).toContain(r.status);
    expect(typeof r.body.detail).toBe('string');
  });
});

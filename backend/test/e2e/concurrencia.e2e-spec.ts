import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, borrarPedidos, createTestApp, db, describeDb, http, idem, limpiarQa, usuarioConToken } from './helpers';

type Usr = Awaited<ReturnType<typeof usuarioConToken>>;

/**
 * Concurrencia (pruebas de carrera sobre staging, solo datos QA): varias personas tocando lo mismo a
 * la vez. Cada caso dispara N peticiones en paralelo y comprueba el invariante en la base:
 * un solo cobro por pedido, el stock nunca negativo ni «perdido», una sola cuenta por mesa, etc.
 */
describeDb('Concurrencia (E2E)', () => {
  let app: NestExpressApplication;
  let admin: Usr, cajero: Usr, cajero2: Usr, mesero: Usr, mesero2: Usr;
  let platId = '';
  const pedidos: string[] = [];
  let mesaLibre = 0;

  const stockDe = async () =>
    (await db(app).one<{ prod_stock: number }>('SELECT prod_stock FROM productos WHERE plat_id = $1', [platId]))!.prod_stock;
  const ponerStock = (n: number) => http(app).patch(`/platos/${platId}/stock`).set(bearer(admin.token)).send({ stock: n });
  /** Unidades del plato QA en pedidos pendientes (lo «reservado» del stock). */
  const reservadas = async () =>
    (await db(app).one<{ n: number }>(
      `SELECT COALESCE(sum(d.detped_cantidad), 0)::int AS n FROM detalle_pedidos d JOIN pedidos p ON p.ped_id = d.ped_id
        WHERE d.plat_id = $1 AND p.ped_estado = 'pendiente'`,
      [platId],
    ))!.n;
  const nuevoPedido = async (cantidad = 1, quien = mesero) => {
    const r = await http(app).post('/pedidos').set(bearer(quien.token)).send({ paraLlevar: true, clienteNombre: 'QA Concurrencia', items: [{ plat_id: platId, cantidad }] });
    if (r.status !== 201) console.log('[nuevoPedido]', r.status, JSON.stringify(r.body)); // eslint-disable-line no-console
    expect(r.status).toBe(201);
    pedidos.push(r.body.pedId);
    return r.body.pedId as string;
  };
  const cuantas = (rs: { status: number }[], s: number) => rs.filter((r) => r.status === s).length;

  beforeAll(async () => {
    app = await createTestApp();
    [admin, cajero, cajero2, mesero, mesero2] = await Promise.all([
      usuarioConToken(app, [Rol.ADMINISTRADOR]),
      usuarioConToken(app, [Rol.CAJERO]),
      usuarioConToken(app, [Rol.CAJERO]),
      usuarioConToken(app, [Rol.MESERO]),
      usuarioConToken(app, [Rol.MESERO]),
    ]);
    const r = await http(app).post('/platos').set(bearer(admin.token)).send({
      categoria: 'Bebidas Calientes',
      nombre: `qa concurrencia ${randomBytes(3).toString('hex')}`,
      descripcion: 'Plato de prueba de concurrencia',
      precio: 2,
      stockInicial: 50,
    });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    platId = r.body.plat_id;
    const ocupadas = (await http(app).get('/mesas/ocupadas').set(bearer(cajero.token))).body as number[];
    mesaLibre = ((await http(app).get('/mesas')).body as { mes_numero: number }[]).map((m) => m.mes_numero).filter((n) => !ocupadas.includes(n)).at(-1)!;
  });

  afterAll(async () => {
    if (!app) return;
    const sql = db(app);
    if (platId) {
      const todos = (await sql.query<{ ped_id: string }>('SELECT DISTINCT ped_id FROM detalle_pedidos WHERE plat_id = $1', [platId])).map((p) => p.ped_id);
      await borrarPedidos(app, [...new Set([...pedidos, ...todos])]);
      await sql.tx(async (tx) => {
        await tx.exec('DELETE FROM plato_ingredientes WHERE plat_id = $1', [platId]);
        await tx.exec('DELETE FROM productos WHERE plat_id = $1', [platId]);
        await tx.exec('DELETE FROM platos WHERE plat_id = $1', [platId]);
      });
    } else {
      await borrarPedidos(app, pedidos);
    }
    await limpiarQa(app);
    await app.close();
  });

  it('stock: 12 pedidos simultáneos de 1 unidad con stock 5 → exactamente 5 entran, 7 reciben 409, stock 0', async () => {
    expect((await ponerStock(5)).status).toBe(200);
    const rs = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        http(app).post('/pedidos').set(bearer(i % 2 ? mesero.token : mesero2.token))
          .send({ paraLlevar: true, clienteNombre: `QA Carrera ${"abcdefghijkl"[i]}`, items: [{ plat_id: platId, cantidad: 1 }] }),
      ),
    );
    rs.filter((r) => r.status === 201).forEach((r) => pedidos.push(r.body.pedId));
    expect({ ok: cuantas(rs, 201), conflicto: cuantas(rs, 409), otros: rs.length - cuantas(rs, 201) - cuantas(rs, 409) }).toEqual({ ok: 5, conflicto: 7, otros: 0 });
    expect(await stockDe()).toBe(0);
  });

  it('cobro: 2 cajeros cobran el mismo pedido a la vez (claves distintas, ×6) → 1 factura, el resto 409', async () => {
    expect((await ponerStock(50)).status).toBe(200);
    const ped = await nuevoPedido(1);
    const rs = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        http(app).post(`/pedidos/${ped}/cobrar`).set(bearer(i % 2 ? cajero.token : cajero2.token)).set(idem()).send({ metodoId: 'met001', monto: 5, cambio: 3 }),
      ),
    );
    expect(cuantas(rs, 200)).toBe(1);
    expect(cuantas(rs, 409)).toBe(5);
    const n = await db(app).one<{ n: number; pagos: number }>(
      'SELECT count(*)::int AS n, (SELECT count(*)::int FROM pagos pg JOIN facturas f ON f.fact_id = pg.fact_id WHERE f.ped_id = $1) AS pagos FROM facturas WHERE ped_id = $1',
      [ped],
    );
    expect(n).toEqual({ n: 1, pagos: 1 });
  });

  it('idempotencia: la misma Idempotency-Key enviada 8 veces a la vez → 1 sola factura', async () => {
    const ped = await nuevoPedido(1);
    const key = idem();
    const rs = await Promise.all(
      Array.from({ length: 8 }, () => http(app).post(`/pedidos/${ped}/cobrar`).set(bearer(cajero.token)).set(key).send({ metodoId: 'met001', monto: 2 })),
    );
    // Las que llegan mientras la primera sigue en curso pueden recibir 409 «en proceso»; nunca un 500
    expect(rs.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    expect(cuantas(rs, 200)).toBeGreaterThanOrEqual(1);
    const facts = new Set(rs.filter((r) => r.status === 200).map((r) => r.body.factId));
    expect(facts.size).toBe(1);
    expect((await db(app).one<{ n: number }>('SELECT count(*)::int AS n FROM facturas WHERE ped_id = $1', [ped]))!.n).toBe(1);
  });

  it('anular y cobrar el mismo pedido a la vez → solo una de las dos gana y el stock cuadra', async () => {
    const antes = await stockDe();
    const ped = await nuevoPedido(2);
    const [cobro, anul] = await Promise.all([
      http(app).post(`/pedidos/${ped}/cobrar`).set(bearer(cajero.token)).set(idem()).send({ metodoId: 'met001', monto: 4 }),
      http(app).post(`/pedidos/${ped}/anular`).set(bearer(cajero2.token)).set(idem()).send({ motivo: 'QA carrera' }),
    ]);
    const ganadores = [cobro, anul].filter((r) => r.status === 200).length;
    expect(ganadores).toBe(1);
    expect([cobro.status, anul.status].sort()).toEqual([200, 409]);
    const estado = (await db(app).one<{ ped_estado: string }>('SELECT ped_estado FROM pedidos WHERE ped_id = $1', [ped]))!.ped_estado;
    // Cobrado: el stock queda descontado; anulado: se repone completo
    expect(await stockDe()).toBe(estado === 'cobrado' ? antes - 2 : antes);
    expect(estado).toBe(cobro.status === 200 ? 'cobrado' : 'anulado');
  });

  it('edición: 6 personas cambian las líneas del mismo pedido a la vez → total y stock coherentes (sin unidades perdidas)', async () => {
    const inicial = 50;
    await ponerStock(inicial);
    const ped = await nuevoPedido(1);
    const base = (await stockDe()) + (await reservadas()); // stock libre + reservado = constante
    const rs = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n, i) =>
        http(app).put(`/pedidos/${ped}/items`).set(bearer(i % 2 ? mesero.token : mesero2.token)).send({ items: [{ plat_id: platId, cantidad: n }] }),
      ),
    );
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const fila = await db(app).one<{ ped_total: string; cant: number }>(
      `SELECT p.ped_total, COALESCE((SELECT sum(detped_cantidad) FROM detalle_pedidos WHERE ped_id = p.ped_id), 0)::int AS cant FROM pedidos p WHERE p.ped_id = $1`,
      [ped],
    );
    // El total corresponde a las líneas que quedaron (precio 2.00 por unidad) y no se «pierde» stock
    expect(Number(fila!.ped_total)).toBe(fila!.cant * 2);
    expect((await stockDe()) + (await reservadas())).toBe(base);
    // Cada edición quedó registrada (quién y qué) en el historial
    const mods = await db(app).one<{ n: number }>(`SELECT count(*)::int AS n FROM historial_pedido WHERE ped_id = $1 AND hist_estado_anterior = hist_estado_nuevo`, [ped]);
    expect(mods!.n).toBeGreaterThanOrEqual(1);
  });

  it('mesa: 6 pedidos del personal a la misma mesa a la vez → una sola cuenta pendiente en la mesa y stock cuadrado', async () => {
    const libreAntes = await stockDe();
    const reservAntes = await reservadas();
    const rs = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        http(app).post('/pedidos').set(bearer(i % 2 ? mesero.token : mesero2.token))
          .send({ mesa: mesaLibre, clienteNombre: 'QA Mesa', items: [{ plat_id: platId, cantidad: 1 }] }),
      ),
    );
    rs.filter((r) => r.status === 201).forEach((r) => pedidos.push(r.body.pedId));
    expect(rs.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    const pend = await db(app).query<{ ped_id: string }>(
      `SELECT p.ped_id FROM pedidos p JOIN mesas m ON m.mes_id = p.mes_id WHERE m.mes_numero = $1 AND p.ped_estado = 'pendiente' AND p.ped_fecha >= (now() AT TIME ZONE 'America/Guayaquil')::date`,
      [mesaLibre],
    );
    expect(pend).toHaveLength(1);
    // Los pedidos reemplazados devolvieron su unidad: solo 1 unidad nueva reservada
    expect(await reservadas()).toBe(reservAntes + 1);
    expect(await stockDe()).toBe(libreAntes - 1);
  });

  it('dividir: 4 divisiones simultáneas de la misma línea (2 unidades) → nunca cantidades negativas ni unidades de más', async () => {
    const ped = await nuevoPedido(2);
    const det = (await db(app).one<{ detped_id: string }>('SELECT detped_id FROM detalle_pedidos WHERE ped_id = $1', [ped]))!.detped_id;
    const rs = await Promise.all(
      Array.from({ length: 4 }, () => http(app).post(`/pedidos/${ped}/dividir`).set(bearer(cajero.token)).set(idem()).send({ items: [{ detpedId: det, cantidad: 1 }] })),
    );
    rs.filter((r) => r.status === 201).forEach((r) => pedidos.push(r.body.pedIdNuevo));
    expect(rs.every((r) => [201, 400, 409].includes(r.status))).toBe(true);
    // No se puede dejar el original vacío: a lo más 1 división de una línea de 2
    expect(cuantas(rs, 201)).toBe(1);
    const total = await db(app).one<{ n: number; neg: number }>(
      `SELECT COALESCE(sum(d.detped_cantidad), 0)::int AS n, count(*) FILTER (WHERE d.detped_cantidad <= 0)::int AS neg
         FROM detalle_pedidos d WHERE d.ped_id = ANY($1)`,
      [[ped, ...rs.filter((r) => r.status === 201).map((r) => r.body.pedIdNuevo as string)]],
    );
    expect(total).toEqual({ n: 2, neg: 0 });
  });

  it('login: 4 contraseñas malas a la vez desde UNA conexión → esa conexión queda suspendida; el dueño entra desde otra', async () => {
    const u = await usuarioConToken(app, [Rol.CAJERO]);
    const atacante = '10.251.0.7';
    const rs = await Promise.all(
      // 4 = LOGIN_MAX_INTENTOS (con más, el límite por IP del controlador responde antes con RATE_LIMITED)
      Array.from({ length: 4 }, () => http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', atacante).send({ usuario: u.usuario, password: 'incorrecta' })),
    );
    expect(rs.every((r) => r.status === 401 || r.status === 429)).toBe(true);
    const desdeAtacante = await http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', atacante).send({ usuario: u.usuario, password: u.password });
    expect({ s: desdeAtacante.status, code: desdeAtacante.body.code }).toEqual({ s: 429, code: 'LOGIN_BLOQUEADO' });
    // Nadie puede dejar sin acceso al dueño con unos pocos intentos: desde su red entra
    const dueno = await http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', '10.251.9.9').send({ usuario: u.usuario, password: u.password });
    expect(dueno.status).toBe(200);
  });

  it('login: 20 contraseñas malas repartidas entre muchas IP → la cuenta entera queda suspendida', async () => {
    const u = await usuarioConToken(app, [Rol.CAJERO]);
    const ip = () => `10.252.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
    const rs = await Promise.all(
      Array.from({ length: 20 }, () => http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', ip()).send({ usuario: u.usuario, password: 'incorrecta' })),
    );
    expect(rs.every((r) => r.status === 401 || r.status === 429)).toBe(true);
    const correcta = await http(app).raw().post('/api/v1/auth/login').set('X-Forwarded-For', ip()).send({ usuario: u.usuario, password: u.password });
    expect({ s: correcta.status, code: correcta.body.code }).toEqual({ s: 429, code: 'LOGIN_BLOQUEADO' });
  });

  it('carga: 60 lecturas simultáneas (carta y pedidos activos) → todas 200, sin errores', async () => {
    const t0 = Date.now();
    const rs = await Promise.all(
      Array.from({ length: 60 }, (_, i) => (i % 2 ? http(app).get('/platos') : http(app).get('/pedidos/activos').set(bearer(cajero.token)))),
    );
    const ms = Date.now() - t0;
    expect(rs.every((r) => r.status === 200)).toBe(true);
    console.log(`[concurrencia] 60 lecturas simultáneas en ${ms} ms`); // eslint-disable-line no-console
  });
});

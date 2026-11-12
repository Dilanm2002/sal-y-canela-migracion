import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import {
  bearer,
  borrarPedidos,
  createTestApp,
  db,
  describeDb,
  escucharWs,
  fechaEc,
  http,
  idem,
  limpiarQa,
  usuarioConToken,
} from './helpers';

type Usr = Awaited<ReturnType<typeof usuarioConToken>>;

/**
 * Flujo completo del POS sobre la base de staging (03 §17.2–§17.8):
 * catálogo (plato QA de 'Almuerzos' con sopa) → pedido de invitado y de cliente (exclusión de la
 * sopa = segundo con $0.50 menos) → stock descontado → activos → edición → cobro idempotente →
 * dividir → pago mixto → anular repone stock → cobrados/historial → /reports/consultas → WebSocket.
 */
describeDb('Pedidos y catálogo (E2E)', () => {
  let app: NestExpressApplication;
  let admin: Usr, cajero: Usr, mesero: Usr, cocinero: Usr, cliente: Usr;
  const pedidos: string[] = [];
  let platId = '';
  let platNombre = '';
  let sopaId = '';
  let grupo: { grupo_id: string; grupo_nombre: string; opciones: { opcion_id: string; opcion_nombre: string }[] };
  let catQa: string | null = null;
  let mesaLibre = 0;
  let mesaLibre2 = 0;
  let pedInvitado = '';
  let pedCliente = '';
  let factCliente = '';
  let pedHijo = '';

  const stock = async () => {
    const r = await http(app).get('/platos');
    return (r.body as { plat_id: string; stock: number }[]).find((p) => p.plat_id === platId)!.stock;
  };

  beforeAll(async () => {
    app = await createTestApp();
    [admin, cajero, mesero, cocinero, cliente] = await Promise.all([
      usuarioConToken(app, [Rol.ADMINISTRADOR]),
      usuarioConToken(app, [Rol.CAJERO]),
      usuarioConToken(app, [Rol.MESERO]),
      usuarioConToken(app, [Rol.COCINERO]),
      usuarioConToken(app, [Rol.USUARIO]),
    ]);
    const ocupadas = (await http(app).get('/mesas/ocupadas').set(bearer(cajero.token))).body as number[];
    const mesas = ((await http(app).get('/mesas')).body as { mes_numero: number }[]).map((m) => m.mes_numero).filter((n) => !ocupadas.includes(n));
    [mesaLibre, mesaLibre2] = mesas.slice(-2).reverse();
  });

  afterAll(async () => {
    if (!app) return;
    const sql = db(app);
    await borrarPedidos(app, pedidos);
    if (platId) {
      // También borra pedidos huérfanos de este plato (p. ej. si una prueba falló a mitad)
      const resto = (await sql.query<{ ped_id: string }>('SELECT DISTINCT ped_id FROM detalle_pedidos WHERE plat_id = $1', [platId])).map((p) => p.ped_id);
      await borrarPedidos(app, resto);
      await sql.tx(async (tx) => {
        await tx.exec('DELETE FROM grupo_opciones WHERE grupo_id IN (SELECT grupo_id FROM plato_grupos_opciones WHERE plat_id = $1)', [platId]);
        await tx.exec('DELETE FROM plato_grupos_opciones WHERE plat_id = $1', [platId]);
        await tx.exec('DELETE FROM plato_ingredientes WHERE plat_id = $1', [platId]);
        await tx.exec('DELETE FROM productos WHERE plat_id = $1', [platId]);
        await tx.exec('DELETE FROM platos WHERE plat_id = $1', [platId]);
      });
    }
    if (catQa) await sql.exec('DELETE FROM categorias WHERE cat_id = $1 AND NOT EXISTS (SELECT 1 FROM platos WHERE cat_id = $1)', [catQa]);
    await sql.exec(`DELETE FROM menu_dia WHERE mendia_fecha = '2099-12-31'`);
    await limpiarQa(app);
    await app.close();
  });

  // ── Catálogo ───────────────────────────────────────────────────────────────

  it('catálogo público: categorías, ingredientes, mesas, platos y menú del día sin token', async () => {
    for (const ruta of ['/categorias', '/ingredientes', '/mesas', '/platos']) {
      const r = await http(app).get(ruta);
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
      expect(Array.isArray(r.body)).toBe(true);
      // Una base recién creada no trae platos ni ingredientes (el siguiente caso crea un plato con los suyos)
      if (ruta === '/categorias' || ruta === '/mesas') expect(r.body.length).toBeGreaterThan(0);
    }
    const cat = await http(app).get('/categorias');
    expect(cat.headers['cache-control']).toMatch(/public/);
    const menu = await http(app).get(`/menu-dia?fecha=${fechaEc()}`);
    expect({ s: menu.status, b: menu.body }).toMatchObject({ s: 200 });
    expect((await http(app).get('/platos?todos=true')).status).toBe(403);
    expect((await http(app).get('/mesas/ocupadas')).status).toBe(401);
    // El cliente también las consulta (para no elegir una ocupada al pedir): solo números de mesa
    const deCliente = await http(app).get('/mesas/ocupadas').set(bearer(cliente.token));
    expect(deCliente.status).toBe(200);
    expect(Array.isArray(deCliente.body) && deCliente.body.every((n: unknown) => typeof n === 'number')).toBe(true);
  });

  it('admin crea un plato de Almuerzos con sopa, opciones y stock inicial (POST /platos)', async () => {
    const r = await http(app)
      .post('/platos')
      .set(bearer(admin.token))
      .send({
        categoria: 'Almuerzos',
        nombre: `qa almuerzo e2e ${randomBytes(3).toString('hex')}`,
        descripcion: 'Plato de prueba E2E',
        precio: 3.5,
        stockInicial: 10,
        ingredientes: ['Sopa del día', 'Arroz'],
        gruposOpciones: [{ nombre: 'Proteína', opciones: ['Pollo', 'Carne'] }],
      });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    platId = r.body.plat_id;
    platNombre = r.body.plat_nombre;
    expect(platNombre).toMatch(/^Qa Almuerzo E2e /i);
    expect(r.body).toMatchObject({ cat_nombre: 'Almuerzos', plat_precio: '3.50', stock: 10, disponible: true });
    sopaId = (r.body.ingredientes as { ing_id: string; ing_nombre: string }[]).find((i) => /sopa/i.test(i.ing_nombre))!.ing_id;
    grupo = r.body.grupos_opciones[0];
    expect(grupo.opciones).toHaveLength(2);

    const dup = await http(app).post('/platos').set(bearer(admin.token)).send({ categoria: 'Almuerzos', nombre: platNombre.toUpperCase(), precio: 3.5 });
    expect({ s: dup.status, b: dup.body }).toMatchObject({ s: 409 });
    expect(dup.body.detail).toBe('Ya existe un plato con ese nombre.');
    // El cajero crea/edita productos desde Caja (pasa el permiso: cuerpo inválido → 400); el mesero no
    expect((await http(app).post('/platos').set(bearer(cajero.token)).send({})).status).toBe(400);
    expect((await http(app).patch(`/platos/${platId}`).set(bearer(cajero.token)).send({ precio: 3.5 })).status).toBe(200);
    expect((await http(app).post('/platos').set(bearer(mesero.token)).send({ nombre: 'x', precio: 1 })).status).toBe(403);

    const ing = await http(app).get(`/platos/${platId}/ingredientes`);
    expect({ s: ing.status, b: ing.body }).toMatchObject({ s: 200 });
    expect(ing.body.length).toBe(2);
    const todos = await http(app).get('/platos?todos=true').set(bearer(admin.token));
    expect({ s: todos.status, b: todos.body }).toMatchObject({ s: 200 });
  });

  it('admin edita el plato, ajusta stock y crea una categoría (409 si se repite)', async () => {
    const p = await http(app).patch(`/platos/${platId}`).set(bearer(admin.token)).send({ descripcion: 'Editado por E2E' });
    expect({ s: p.status, b: p.body }).toMatchObject({ s: 200 });
    expect(p.body.plat_descripcion).toBe('Editado por E2E');
    const s = await http(app).patch(`/platos/${platId}/stock`).set(bearer(admin.token)).send({ stock: 10 });
    expect({ s: s.status, b: s.body }).toMatchObject({ s: 200 });
    expect(await stock()).toBe(10);

    const nombre = `QA Cat ${randomBytes(3).toString('hex')}`;
    const c = await http(app).post('/categorias').set(bearer(admin.token)).send({ nombre, color: '#AA3300' });
    expect({ s: c.status, b: c.body }).toMatchObject({ s: 201 });
    catQa = c.body.cat_id;
    const dup = await http(app).post('/categorias').set(bearer(admin.token)).send({ nombre: nombre.toLowerCase(), color: '#AA3300' });
    expect({ s: dup.status, b: dup.body }).toMatchObject({ s: 409 });
    const malColor = await http(app).post('/categorias').set(bearer(admin.token)).send({ nombre: 'QA Otro', color: 'rojo' });
    expect({ s: malColor.status, b: malColor.body }).toMatchObject({ s: 400 });
  });

  it('menú del día: PUT (futuro) → GET con nombres → DELETE; un día pasado → 409', async () => {
    const put = await http(app).put('/menu-dia').set(bearer(admin.token)).send({ fecha: '2099-12-31', sopa: 'sopa de quinua qa', platoFuerte: platNombre });
    expect({ s: put.status, b: put.body }).toMatchObject({ s: 200 });
    const get = await http(app).get('/menu-dia?fecha=2099-12-31');
    expect(get.body).toMatchObject({ sopa_nombre: 'Sopa De Quinua Qa', plato_fuerte_nombre: platNombre });
    expect((await http(app).put('/menu-dia').set(bearer(admin.token)).send({ fecha: '2099-12-31' })).status).toBe(400);
    expect((await http(app).put('/menu-dia').set(bearer(admin.token)).send({ fecha: '2020-01-01', sopa: 'x' })).status).toBe(409);
    expect((await http(app).delete('/menu-dia/2099-12-31').set(bearer(admin.token))).status).toBe(204);
  });

  it('PATCH /mesas/:id/estado (personal) conserva el estado actual de la mesa', async () => {
    const mesa = ((await http(app).get('/mesas')).body as { mes_id: string; mes_numero: number; mes_estado: string }[]).find(
      (m) => m.mes_numero === mesaLibre,
    )!;
    const r = await http(app).patch(`/mesas/${mesa.mes_id}/estado`).set(bearer(mesero.token)).send({ estado: mesa.mes_estado });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    expect((await http(app).patch(`/mesas/${mesa.mes_id}/estado`).set(bearer(mesero.token)).send({ estado: 'rota' })).status).toBe(400);
  });

  // ── Crear pedidos ──────────────────────────────────────────────────────────

  it('sin cuenta → 401 (hay que registrarse); el mesero pide para un cliente: 201, descuenta stock y emite orders:changed', async () => {
    const invitado = await http(app).post('/pedidos').send({ nombre: 'QA Invitado', mesa: mesaLibre, items: [{ plat_id: platId, cantidad: 1 }] });
    expect({ s: invitado.status, b: invitado.body }).toMatchObject({ s: 401 });
    const vacio = await http(app).post('/pedidos').set(bearer(mesero.token)).send({ clienteNombre: 'QA', mesa: mesaLibre, items: [] });
    expect({ s: vacio.status, b: vacio.body }).toMatchObject({ s: 400 });

    const ws = await escucharWs(app, cajero.token);
    try {
      const r = await http(app)
        .post('/pedidos')
        .set(bearer(mesero.token))
        .send({ clienteNombre: 'QA Invitado', mesa: mesaLibre, items: [{ plat_id: platId, cantidad: 1, opciones: [{ grupo_nombre: grupo.grupo_nombre, opcion_nombre: 'Pollo' }] }] });
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
      pedInvitado = r.body.pedId;
      pedidos.push(pedInvitado);
      expect(r.body).toMatchObject({ ped_subtotal: '3.50', ped_total: '3.50' });
      const m = await ws.esperar((x) => x.canal === 'orders:changed' && x.payload.pedId === pedInvitado);
      expect(m.payload).toMatchObject({ tipo: 'creado' });
      await ws.esperar((x) => x.canal === 'stock:changed' && x.payload.pedId === pedInvitado);
    } finally {
      ws.cerrar();
    }
    expect(await stock()).toBe(9);
    const ocupadas = (await http(app).get('/mesas/ocupadas').set(bearer(mesero.token))).body as number[];
    expect(ocupadas).toContain(mesaLibre);
  });

  it('cliente: exclusión de la sopa = Segundo con $0.50 menos; Idempotency-Key opcional no duplica', async () => {
    const body = {
      paraLlevar: true,
      items: [
        { plat_id: platId, cantidad: 1, exclusiones: [sopaId] },
        { plat_id: platId, cantidad: 1 },
      ],
    };
    const key = idem();
    const r = await http(app).post('/pedidos').set(bearer(cliente.token)).set(key).send(body);
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    pedCliente = r.body.pedId;
    pedidos.push(pedCliente);
    // 3.50 + 3.00 (sin sopa) + 0.25 × 2 de envase: el pedido es para llevar
    expect(r.body).toMatchObject({ ped_subtotal: '7.00', ped_total: '7.00' });
    const rep = await http(app).post('/pedidos').set(bearer(cliente.token)).set(key).send(body);
    expect(rep.body.pedId).toBe(pedCliente);
    expect(await stock()).toBe(7);

    const mios = await http(app).get('/pedidos/mios').set(bearer(cliente.token));
    expect({ s: mios.status, b: mios.body }).toMatchObject({ s: 200 });
    const p = (mios.body.pendientes as { ped_id: string; es_para_llevar: boolean; items: { precio_unit: string | number; exclusiones: { nombre: string }[] }[] }[]).find(
      (x) => x.ped_id === pedCliente,
    )!;
    expect(p.es_para_llevar).toBe(true);
    // Dentro de items (jsonb) los montos llegan como número, igual que en el servidor Fastify
    const precios = p.items.map((i) => Number(i.precio_unit)).sort();
    // Para llevar: cada almuerzo suma 0.25 de envase (3 + 0.25 sin sopa, 3.5 + 0.25 completo)
    expect(precios).toEqual([3.25, 3.75]);
    expect(p.items.find((i) => Number(i.precio_unit) === 3.25)!.exclusiones[0].nombre).toMatch(/sopa/i);
  });

  it('descuento por ingrediente: Desayuno sin jugo cuesta $0.50 menos (lo fija el admin en el plato)', async () => {
    const crear = await http(app).post('/platos').set(bearer(admin.token)).send({
      categoria: 'Desayunos', nombre: `qa desayuno e2e ${randomBytes(3).toString('hex')}`, precio: 3.5, stockInicial: 5,
      ingredientes: ['Jugo', 'Pan'], descuentosIngredientes: [{ nombre: 'jugo', monto: 0.5 }],
    });
    expect({ s: crear.status, b: crear.body }).toMatchObject({ s: 201 });
    const desayunoId = crear.body.plat_id as string;
    const ings = crear.body.ingredientes as { ing_id: string; ing_nombre: string; pi_descuento: string }[];
    const jugo = ings.find((i) => i.ing_nombre === 'Jugo')!;
    const pan = ings.find((i) => i.ing_nombre === 'Pan')!;
    expect(Number(jugo.pi_descuento)).toBe(0.5);
    expect(Number(pan.pi_descuento)).toBe(0);
    const desayunoPedidos: string[] = [];
    try {
      const pedir = async (exclusiones: string[]) => {
        const r = await http(app).post('/pedidos').set(bearer(mesero.token)).send({ paraLlevar: true, nombre: 'María José', items: [{ plat_id: desayunoId, cantidad: 1, exclusiones }] });
        expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
        desayunoPedidos.push(r.body.pedId);
        return Number(r.body.total ?? r.body.ped_total);
      };
      expect(await pedir([jugo.ing_id])).toBe(3); // sin jugo
      expect(await pedir([pan.ing_id])).toBe(3.5); // quitar el pan no cambia el precio
      // Al editar el plato sin el descuento, el jugo deja de bajar el precio
      expect((await http(app).patch(`/platos/${desayunoId}`).set(bearer(admin.token)).send({ descuentosIngredientes: [] })).status).toBe(200);
      expect(await pedir([jugo.ing_id])).toBe(3.5);
    } finally {
      await borrarPedidos(app, desayunoPedidos);
      await db(app).tx(async (tx) => {
        await tx.exec('DELETE FROM plato_ingredientes WHERE plat_id = $1', [desayunoId]);
        await tx.exec('DELETE FROM productos WHERE plat_id = $1', [desayunoId]);
        await tx.exec('DELETE FROM platos WHERE plat_id = $1', [desayunoId]);
      });
    }
  });

  it('categoría interna «Extra»: solo el personal la ve y la pide; clientes y visitantes no', async () => {
    const crear = await http(app).post('/platos').set(bearer(admin.token)).send({ categoria: 'Extra', nombre: `qa porcion e2e ${randomBytes(3).toString('hex')}`, precio: 1, stockInicial: 5 });
    expect({ s: crear.status, b: crear.body }).toMatchObject({ s: 201 });
    const extraId = crear.body.plat_id as string;
    const extraPedidos: string[] = [];
    try {
      const ids = async (token?: string) => {
        const req = http(app).get('/platos');
        return ((await (token ? req.set(bearer(token)) : req)).body as { plat_id: string }[]).map((p) => p.plat_id);
      };
      expect(await ids()).not.toContain(extraId); // visitante (carta pública)
      expect(await ids(cliente.token)).not.toContain(extraId);
      expect(await ids(mesero.token)).toContain(extraId);
      const item = { plat_id: extraId, cantidad: 1 };
      const delCliente = await http(app).post('/pedidos').set(bearer(cliente.token)).send({ paraLlevar: true, items: [item] });
      expect(delCliente.status).toBe(400);
      const delMesero = await http(app).post('/pedidos').set(bearer(mesero.token)).send({ paraLlevar: true, nombre: 'María José', items: [item] });
      expect({ s: delMesero.status, b: delMesero.body }).toMatchObject({ s: 201 });
      extraPedidos.push(delMesero.body.pedId);
    } finally {
      await borrarPedidos(app, extraPedidos);
      await db(app).tx(async (tx) => {
        await tx.exec('DELETE FROM productos WHERE plat_id = $1', [extraId]);
        await tx.exec('DELETE FROM platos WHERE plat_id = $1', [extraId]);
      });
    }
  });

  it('cocina: marca las sopas que salieron; solo el cocinero; si se agregan almuerzos, faltan las nuevas', async () => {
    // Plato propio (no gasta el stock del almuerzo que usan las demás pruebas)
    const crear = await http(app).post('/platos').set(bearer(admin.token)).send({
      categoria: 'Almuerzos', nombre: `qa sopas e2e ${randomBytes(3).toString('hex')}`, precio: 3.5, stockInicial: 20, ingredientes: ['Sopa del día', 'Arroz'],
    });
    expect({ s: crear.status, b: crear.body }).toMatchObject({ s: 201 });
    const almuerzo = crear.body.plat_id as string;
    const sopa = (crear.body.ingredientes as { ing_id: string; ing_nombre: string }[]).find((i) => /sopa/i.test(i.ing_nombre))!.ing_id;
    const propios: string[] = [];
    try {
      // 2 almuerzos completos + 1 Segundo (sin sopa) = 2 sopas
      const r = await http(app).post('/pedidos').set(bearer(mesero.token)).send({
        paraLlevar: true, nombre: 'María José',
        items: [{ plat_id: almuerzo, cantidad: 2 }, { plat_id: almuerzo, cantidad: 1, exclusiones: [sopa] }],
      });
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
      const id = r.body.pedId as string;
      propios.push(id);
      const sopas = (token: string, despachadas: number) => http(app).patch(`/pedidos/${id}/sopas`).set(bearer(token)).send({ despachadas });

      expect((await sopas(mesero.token, 2)).status).toBe(403); // el mesero no marca sopas
      expect((await sopas(cocinero.token, 3)).status).toBe(400); // no puede pasar de las que lleva
      const ok = await sopas(cocinero.token, 2);
      expect({ s: ok.status, n: ok.body.ped_sopas_despachadas }).toEqual({ s: 200, n: 2 });
      expect(ok.body.ped_sopas_en).toBeTruthy();

      // El mesero agrega otro almuerzo: el pedido lleva 3 sopas y siguen marcadas 2 (falta 1)
      const items = [{ plat_id: almuerzo, cantidad: 3 }, { plat_id: almuerzo, cantidad: 1, exclusiones: [sopa] }];
      expect((await http(app).put(`/pedidos/${id}/items`).set(bearer(mesero.token)).send({ items })).status).toBe(200);
      const despues = await http(app).get('/pedidos/activos').set(bearer(cocinero.token));
      const ped = (despues.body as { ped_id: string; ped_sopas_despachadas: number }[]).find((p) => p.ped_id === id)!;
      expect(ped.ped_sopas_despachadas).toBe(2);

      // Deshacer
      const des = await sopas(cocinero.token, 0);
      expect({ s: des.status, n: des.body.ped_sopas_despachadas, en: des.body.ped_sopas_en }).toEqual({ s: 200, n: 0, en: null });
    } finally {
      await borrarPedidos(app, propios);
      await db(app).tx(async (tx) => {
        await tx.exec('DELETE FROM plato_ingredientes WHERE plat_id = $1', [almuerzo]);
        await tx.exec('DELETE FROM productos WHERE plat_id = $1', [almuerzo]);
        await tx.exec('DELETE FROM platos WHERE plat_id = $1', [almuerzo]);
      });
    }
  });

  it('stock insuficiente → 409 con el mensaje del estático; plato inexistente → 400', async () => {
    const r = await http(app).post('/pedidos').set(bearer(cajero.token)).send({ paraLlevar: true, nombre: 'QA', items: [{ plat_id: platId, cantidad: 50 }] });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 409 });
    expect(r.body.detail).toBe(`"${platNombre}" no se puede pedir: solo hay 7 disponibles`);
    const x = await http(app).post('/pedidos').set(bearer(cajero.token)).send({ paraLlevar: true, nombre: 'QA', items: [{ plat_id: 'plat999999999', cantidad: 1 }] });
    expect({ s: x.status, b: x.body }).toMatchObject({ s: 400 });
  });

  // ── Activos y edición ──────────────────────────────────────────────────────

  it('activos: el personal ve los pedidos de hoy con nombre_mostrar; el cliente no (403)', async () => {
    const r = await http(app).get('/pedidos/activos').set(bearer(mesero.token));
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    const inv = (r.body as { ped_id: string; nombre_mostrar: string; mes_numero: number; rol: string; items: unknown[] }[]).find((p) => p.ped_id === pedInvitado)!;
    expect(inv).toMatchObject({ mes_numero: mesaLibre, rol: 'mesero', cliente_nombre: 'QA Invitado' });
    expect(inv.items).toHaveLength(1);
    expect((r.body as { ped_id: string }[]).some((p) => p.ped_id === pedCliente)).toBe(true);
    expect((await http(app).get('/pedidos/activos').set(bearer(cliente.token))).status).toBe(403);
  });

  it('prioridad, despachado, mesa (mesero) y estado de cocina (cocinero)', async () => {
    const pr = await http(app).patch(`/pedidos/${pedInvitado}/prioridad`).set(bearer(mesero.token)).send({ prioridad: true });
    expect({ s: pr.status, b: pr.body }).toMatchObject({ s: 200 });
    expect(pr.body.ped_prioridad).toBe(true);
    const de = await http(app).patch(`/pedidos/${pedInvitado}/despachado`).set(bearer(mesero.token)).send({ despachado: true });
    expect(de.body.ped_despachado).toBe(true);
    // Despachado quita la prioridad sola
    expect(de.body.ped_prioridad).toBe(false);
    const me = await http(app).patch(`/pedidos/${pedInvitado}/mesa`).set(bearer(mesero.token)).send({ numero: mesaLibre2 });
    expect({ s: me.status, b: me.body }).toMatchObject({ s: 200 });
    expect(me.body.mes_numero).toBe(mesaLibre2);
    const llevar = await http(app).patch(`/pedidos/${pedCliente}/mesa`).set(bearer(mesero.token)).send({ numero: mesaLibre });
    expect({ s: llevar.status, b: llevar.body }).toMatchObject({ s: 400 });

    expect((await http(app).patch(`/pedidos/${pedInvitado}/estado`).set(bearer(mesero.token)).send({ estado: 'en_proceso' })).status).toBe(403);
    const es = await http(app).patch(`/pedidos/${pedInvitado}/estado`).set(bearer(cocinero.token)).send({ estado: 'en_proceso' });
    expect({ s: es.status, b: es.body }).toMatchObject({ s: 200 });
    expect(es.body.ped_estado).toBe('en_proceso');
    expect((await http(app).patch(`/pedidos/${pedInvitado}/estado`).set(bearer(cocinero.token)).send({ estado: 'cobrado' })).status).toBe(400);
    // Solo un pedido pendiente admite prioridad
    expect((await http(app).patch(`/pedidos/${pedInvitado}/prioridad`).set(bearer(mesero.token)).send({ prioridad: false })).status).toBe(409);
    await http(app).patch(`/pedidos/${pedInvitado}/estado`).set(bearer(cocinero.token)).send({ estado: 'pendiente' });
  });

  it('PUT /pedidos/:id/items reemplaza las líneas, recalcula total y stock, y quita el despachado', async () => {
    const r = await http(app)
      .put(`/pedidos/${pedInvitado}/items`)
      .set(bearer(mesero.token))
      .send({ items: [{ plat_id: platId, cantidad: 2 }] });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    expect(r.body).toMatchObject({ ped_id: pedInvitado, ped_total: '7.00', ped_despachado: false });
    expect(r.body.items).toHaveLength(1);
    expect(await stock()).toBe(6);
    // Queda constancia de quién lo modificó y qué cambió
    const mod = (r.body.modificaciones as { usu_id: string; detalle: string }[]).at(-1);
    expect(mod).toMatchObject({ usu_id: mesero.usuId });
    expect(mod!.detalle).toMatch(/^Editó: /);
  });

  // ── Multa por seudónimo ─────────────────────────────────────────────────────

  it('multa: el mesero que escribe un seudónimo recibe $0.25 y un aviso; con nombre real, o desde caja, no', async () => {
    const m = await usuarioConToken(app, [Rol.MESERO]);
    const multas = async () =>
      ((await http(app).get(`/employees/discounts?desde=${fechaEc()}&hasta=${fechaEc()}&usuId=${m.usuId}`).set(bearer(admin.token))).body as { desc_id: string; desc_monto: string; desc_motivo: string }[]);
    const avisos = async () => (await http(app).get('/notifications/mine').set(bearer(m.token))).body as { notif_id: string; notif_titulo: string; notif_mensaje: string }[];
    const pedir = async (token: string, nombre: string) => {
      const r = await http(app).post('/pedidos').set(bearer(token)).send({ paraLlevar: true, nombre, items: [{ plat_id: platId, cantidad: 1 }] });
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
      pedidos.push(r.body.pedId);
    };

    await pedir(m.token, 'María José');
    await pedir(m.token, 'Señora María');
    expect(await multas()).toHaveLength(0);

    await pedir(m.token, 'Señora lentes');
    const [multa, ...resto] = await multas();
    expect(resto).toHaveLength(0);
    expect(Number(multa.desc_monto)).toBe(0.25);
    expect(multa.desc_motivo).toContain('Señora lentes');
    const [aviso] = await avisos();
    expect(aviso.notif_titulo).toBe('Has sido multado con $0.25');
    expect(aviso.notif_mensaje).toContain('«Señora lentes»');

    // Solo el dueño puede marcar su aviso; leído ya no aparece
    await http(app).post(`/notifications/${aviso.notif_id}/read`).set(bearer(cajero.token));
    expect(await avisos()).toHaveLength(1);
    expect((await http(app).post(`/notifications/${aviso.notif_id}/read`).set(bearer(m.token))).status).toBe(204);
    expect(await avisos()).toHaveLength(0);

    // El administrador puede quitar una multa equivocada (el cajero no)
    expect((await http(app).delete(`/employees/discounts/${multa.desc_id}`).set(bearer(cajero.token))).status).toBe(403);
    expect((await http(app).delete(`/employees/discounts/${multa.desc_id}`).set(bearer(admin.token))).status).toBe(204);
    expect(await multas()).toHaveLength(0);

    // Sin la tabla de avisos la multa se aplica igual
    await db(app).exec('ALTER TABLE notificaciones RENAME TO notificaciones_e2e');
    try {
      const sin = await http(app).post('/pedidos').set(bearer(m.token)).send({ paraLlevar: true, nombre: 'Joven', items: [{ plat_id: platId, cantidad: 1 }] });
      expect({ s: sin.status, b: sin.body }).toMatchObject({ s: 201 });
      pedidos.push(sin.body.pedId);
      expect(sin.body.multa).toMatchObject({ notif_id: null, notif_titulo: 'Has sido multado con $0.25' });
      expect(sin.body.multa.notif_mensaje).toContain('«Joven»');
      expect(await multas()).toHaveLength(1);
      expect(await avisos()).toEqual([]);
    } finally {
      await db(app).exec('ALTER TABLE notificaciones_e2e RENAME TO notificaciones');
    }

    // Desde caja no se multa
    const antes = (await http(app).get(`/employees/discounts?desde=${fechaEc()}&hasta=${fechaEc()}&usuId=${cajero.usuId}`).set(bearer(admin.token))).body as unknown[];
    await pedir(cajero.token, 'Señora');
    const despues = (await http(app).get(`/employees/discounts?desde=${fechaEc()}&hasta=${fechaEc()}&usuId=${cajero.usuId}`).set(bearer(admin.token))).body as unknown[];
    expect(despues).toHaveLength(antes.length);
  });

  // ── Caja ───────────────────────────────────────────────────────────────────

  it('cobrar: sin Idempotency-Key → 400; con clave → factura; repetir no duplica; otra clave → 409', async () => {
    const sin = await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(cajero.token)).send({ metodoId: 'met001', monto: 10, cambio: 3 });
    expect({ s: sin.status, b: sin.body }).toMatchObject({ s: 400 });
    expect((await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(mesero.token)).set(idem()).send({})).status).toBe(403);
    // Pago simple por menos del total (auditoría B1): no se cobra
    const corto = await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(cajero.token)).set(idem()).send({ metodoId: 'met001', monto: 1 });
    expect({ s: corto.status, b: corto.body }).toMatchObject({ s: 400 });

    const key = idem();
    const body = { metodoId: 'met001', monto: 10, cambio: 3, email: 'QA.Cliente@Prueba.salycanela.lat' };
    const r = await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(cajero.token)).set(key).send(body);
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    expect(r.body).toMatchObject({ factId: expect.any(String), factNumero: expect.any(String), cobradoEn: expect.any(String) });
    factCliente = r.body.factId;

    const rep = await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(cajero.token)).set(key).send(body);
    expect({ s: rep.status, b: rep.body }).toMatchObject({ s: 200 });
    expect(rep.body.factId).toBe(factCliente);
    const n = await db(app).one<{ n: number }>('SELECT count(*)::int AS n FROM facturas WHERE ped_id = $1', [pedCliente]);
    expect(n!.n).toBe(1);
    const f = await db(app).one<{ fact_email: string; fact_total: string }>('SELECT fact_email, fact_total FROM facturas WHERE fact_id = $1', [factCliente]);
    expect(f).toMatchObject({ fact_email: 'qa.cliente@prueba.salycanela.lat', fact_total: '7.00' });

    const otra = await http(app).post(`/pedidos/${pedCliente}/cobrar`).set(bearer(cajero.token)).set(idem()).send(body);
    expect({ s: otra.status, b: otra.body }).toMatchObject({ s: 409 });
    expect(otra.body.detail).toBe('El pedido ya fue cobrado o anulado.');
  });

  it('dividir: separa una unidad en un pedido nuevo (Idempotency-Key obligatoria)', async () => {
    const ped = (await http(app).get('/pedidos/activos').set(bearer(cajero.token))).body.find((p: { ped_id: string }) => p.ped_id === pedInvitado);
    const detpedId = ped.items[0].detped_id as string;
    expect((await http(app).post(`/pedidos/${pedInvitado}/dividir`).set(bearer(cajero.token)).send({ items: [{ detpedId, cantidad: 1 }] })).status).toBe(400);
    const todo = await http(app).post(`/pedidos/${pedInvitado}/dividir`).set(bearer(cajero.token)).set(idem()).send({ items: [{ detpedId, cantidad: 2 }] });
    expect({ s: todo.status, b: todo.body }).toMatchObject({ s: 400 });

    const r = await http(app).post(`/pedidos/${pedInvitado}/dividir`).set(bearer(cajero.token)).set(idem()).send({ items: [{ detpedId, cantidad: 1 }] });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    expect(r.body.pedIdOriginal).toBe(pedInvitado);
    pedHijo = r.body.pedIdNuevo;
    pedidos.push(pedHijo);
    const activos = (await http(app).get('/pedidos/activos').set(bearer(cajero.token))).body as { ped_id: string; ped_total: string; items: { opciones: unknown[] }[] }[];
    const original = activos.find((p) => p.ped_id === pedInvitado)!;
    const hijo = activos.find((p) => p.ped_id === pedHijo)!;
    expect(original.ped_total).toBe('3.50');
    expect(hijo.ped_total).toBe('3.50');
    // Las dos partes quedan unidas como la misma cuenta dividida
    expect((original as { cuenta_dividida?: string }).cuenta_dividida).toBe(pedInvitado);
    expect((hijo as { cuenta_dividida?: string }).cuenta_dividida).toBe(pedInvitado);
  });

  it('pago mixto: la suma neta debe igualar el total (400 si no); efectivo + transferencia', async () => {
    const mal = await http(app)
      .post(`/pedidos/${pedHijo}/cobrar`)
      .set(bearer(cajero.token))
      .set(idem())
      .send({ pagos: [{ metodo_id: 'met001', monto: 1 }, { metodo_id: 'met004', monto: 1 }] });
    expect({ s: mal.status, b: mal.body }).toMatchObject({ s: 400 });
    expect(mal.body.detail).toMatch(/no coincide con el total del pedido \(3\.50\)/);

    const r = await http(app)
      .post(`/pedidos/${pedHijo}/cobrar`)
      .set(bearer(cajero.token))
      .set(idem())
      .send({ pagos: [{ metodo_id: 'met001', monto: 5, cambio: 2.5 }, { metodo_id: 'met004', monto: 1 }] });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    const pagos = await db(app).query<{ metodo_id: string; pago_monto: string }>('SELECT metodo_id, pago_monto FROM pagos WHERE fact_id = $1 ORDER BY metodo_id', [
      r.body.factId,
    ]);
    expect(pagos).toEqual([
      { metodo_id: 'met001', pago_monto: '5.00' },
      { metodo_id: 'met004', pago_monto: '1.00' },
    ]);
  });

  it('anular repone el stock; anular de nuevo o anular un cobrado → 409', async () => {
    const antes = await stock();
    const r = await http(app).post(`/pedidos/${pedInvitado}/anular`).set(bearer(cajero.token)).set(idem()).send({ motivo: 'Prueba E2E' });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    expect(r.body).toEqual({ ok: true });
    expect(await stock()).toBe(antes + 1);
    const otra = await http(app).post(`/pedidos/${pedInvitado}/anular`).set(bearer(cajero.token)).set(idem()).send({});
    expect({ s: otra.status, b: otra.body }).toMatchObject({ s: 409 });
    expect(otra.body.detail).toBe('El pedido ya está anulado.');
    const cobrado = await http(app).post(`/pedidos/${pedCliente}/anular`).set(bearer(cajero.token)).set(idem()).send({});
    expect({ s: cobrado.status, b: cobrado.body }).toMatchObject({ s: 409 });
    expect((await http(app).post(`/pedidos/${pedHijo}/anular`).set(bearer(mesero.token)).set(idem()).send({})).status).toBe(403);
  });

  it('cobrados e historial del día con factura, pagos[] y anulado_por_nombre', async () => {
    const c = await http(app).get(`/pedidos/cobrados?fecha=${fechaEc()}`).set(bearer(cajero.token));
    expect({ s: c.status, b: c.body }).toMatchObject({ s: 200 });
    const hijo = (c.body as { ped_id: string; pagos: unknown[]; fact_numero: string }[]).find((p) => p.ped_id === pedHijo)!;
    expect(hijo.pagos).toHaveLength(2);
    expect(hijo.fact_numero).toEqual(expect.any(String));
    const h = await http(app).get('/pedidos/historial').set(bearer(cajero.token));
    const anulado = (h.body as { ped_id: string; ped_estado: string; anulado_por_nombre: string; ped_motivo_anulacion: string }[]).find((p) => p.ped_id === pedInvitado)!;
    expect(anulado).toMatchObject({ ped_estado: 'anulado', anulado_por_nombre: 'QA', ped_motivo_anulacion: 'Prueba E2E' });
    expect((await http(app).get('/pedidos/cobrados').set(bearer(mesero.token))).status).toBe(403);
    const mios = await http(app).get('/pedidos/mios').set(bearer(cliente.token));
    expect((mios.body.cobrados as { ped_id: string }[]).some((p) => p.ped_id === pedCliente)).toBe(true);
  });

  it('/reports/consultas clasifica Almuerzo/Segundo con el precio de catálogo (no un promedio)', async () => {
    const hoy = fechaEc();
    const r = await http(app).get(`/reports/consultas?desde=${hoy}&hasta=${hoy}`).set(bearer(cajero.token));
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    const filas = (r.body as { producto: string; categoria: string; tipo: string; precio: number; cantidad: number; valor: number }[]).filter(
      (f) => f.producto === platNombre,
    );
    // Cobrados: pedido del cliente (1 Segundo + 1 Almuerzo) y el pedido hijo (1 Almuerzo). El anulado no cuenta.
    expect(filas).toHaveLength(3);
    const segundo = filas.filter((f) => f.tipo === 'Segundo');
    const almuerzo = filas.filter((f) => f.tipo === 'Almuerzo');
    expect(segundo).toEqual([{ producto: platNombre, categoria: 'Almuerzos', tipo: 'Segundo', precio: 3, cantidad: 1, valor: 3.25 }]); // valor = lo cobrado (con envase)
    expect(almuerzo).toHaveLength(2);
    for (const a of almuerzo) {
      expect(a).toMatchObject({ categoria: 'Almuerzos', precio: 3.5, cantidad: 1 });
      expect([3.5, 3.75]).toContain(a.valor); // 3.75 si fue para llevar (envase)
    }
  });

  it('PUT items con lista vacía elimina el pedido pendiente y repone el stock', async () => {
    const r = await http(app).post('/pedidos').set(bearer(mesero.token)).send({ paraLlevar: true, nombre: 'QA Llevar', items: [{ plat_id: platId, cantidad: 1 }] });
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 201 });
    pedidos.push(r.body.pedId);
    const antes = await stock();
    const del = await http(app).put(`/pedidos/${r.body.pedId}/items`).set(bearer(mesero.token)).send({ items: [] });
    expect({ s: del.status, b: del.body }).toMatchObject({ s: 200 });
    expect(del.body).toEqual({ pedId: r.body.pedId, eliminado: true });
    expect(await stock()).toBe(antes + 1);
  });

  it('email-receipt valida el cuerpo; sin Resend configurado responde 502 en español', async () => {
    expect((await http(app).post(`/pedidos/${pedCliente}/email-receipt`).set(bearer(cajero.token)).send({ email: 'no-es-correo', html: '<p>x</p>' })).status).toBe(400);
    // La nota tiene que ser la de este pedido (lleva su número de nota)
    const ajena = await http(app).post(`/pedidos/${pedCliente}/email-receipt`).set(bearer(cajero.token)).send({ email: 'qa@prueba.salycanela.lat', html: '<p>Nota QA</p>' });
    expect(ajena.status).toBe(400);
    const fact = await db(app).one<{ fact_numero: string }>('SELECT fact_numero FROM facturas WHERE ped_id = $1', [pedCliente]);
    const nv = `NV-${fact!.fact_numero.replace('FACT-', '').padStart(6, '0')}`;
    const r = await http(app).post(`/pedidos/${pedCliente}/email-receipt`).set(bearer(cajero.token)).send({ email: 'qa@prueba.salycanela.lat', html: `<p>Nota QA ${nv}</p>` });
    if (process.env.RESEND_API_KEY) expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
    else {
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 502 });
      expect(r.body.title).toBe('Error del servicio externo');
    }
  });

  // ── Push y llamado al mesero ───────────────────────────────────────────────

  it('push: clave VAPID pública, suscripción y llamado al mesero por WebSocket (waiter:called)', async () => {
    const k = await http(app).get('/push/vapid-public-key');
    expect({ s: k.status, b: k.body }).toMatchObject({ s: 200 });
    expect(k.body).toHaveProperty('key');
    const sub = await http(app)
      .post('/push/subscribe')
      .set(bearer(mesero.token))
      .send({ endpoint: `https://fcm.googleapis.com/fcm/send/qa-${randomBytes(6).toString('hex')}`, p256dh: 'BQa'.padEnd(87, 'x'), auth: 'qa-auth-0123456789' });
    expect({ s: sub.status, b: sub.body }).toMatchObject({ s: 200 });

    const ws = await escucharWs(app, mesero.token);
    try {
      const r = await http(app).post('/tables/call-waiter').set(bearer(cocinero.token)).send({ meseroId: mesero.usuId });
      expect({ s: r.status, b: r.body }).toMatchObject({ s: 200 });
      expect(r.body.ok).toBe(true);
      const m = await ws.esperar((x) => x.canal === 'waiter:called');
      expect(m.payload).toEqual({ meseroId: mesero.usuId });
    } finally {
      ws.cerrar();
    }
    expect((await http(app).post('/tables/call-waiter').set(bearer(mesero.token)).send({})).status).toBe(403);
  });

  it('DELETE /platos/:id → 204 (baja lógica: sale del catálogo público)', async () => {
    const r = await http(app).delete(`/platos/${platId}`).set(bearer(admin.token));
    expect({ s: r.status, b: r.body }).toMatchObject({ s: 204 });
    const pub = (await http(app).get('/platos')).body as { plat_id: string }[];
    expect(pub.some((p) => p.plat_id === platId)).toBe(false);
  });
});

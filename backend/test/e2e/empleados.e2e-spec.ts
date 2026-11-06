import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'crypto';
import { Rol } from '../../src/common/auth/scopes';
import { bearer, createTestApp, db, describeDb, fechaEc, http, idem, limpiarQa, login, registrarQa, usuarioConToken } from './helpers';

/** Empleados, asistencia, RRHH (adelantos, descuentos, nómina) y clientes (03 §8, §17.9). */
describeDb('Empleados, asistencia y nómina (E2E)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let cajero: string;
  const emp = { usuario: `qa_${randomBytes(4).toString('hex')}`, password: 'clave-qa-1', empId: '', usuId: '', token: '' };
  const hoy = fechaEc();

  beforeAll(async () => {
    app = await createTestApp();
    admin = (await usuarioConToken(app, [Rol.ADMINISTRADOR])).token;
    cajero = (await usuarioConToken(app, [Rol.CAJERO])).token;
  });

  afterAll(async () => {
    if (!app) return;
    await limpiarQa(app);
    await app.close();
  });

  it('POST /employees crea usuario + rol + ficha; duplicado → 409; cocinero combinado → 400', async () => {
    const r = await http(app)
      .post('/employees')
      .set(bearer(admin))
      .send({ usuario: emp.usuario, password: emp.password, nombre: 'QA', apellido: 'Mesero', roles: ['mesero'], cargo: 'QA', pagoDia: 20 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ empId: expect.any(String), usuId: expect.any(String) });
    Object.assign(emp, r.body);
    registrarQa(emp.usuId);

    const dup = await http(app).post('/employees').set(bearer(admin)).send({ usuario: emp.usuario, password: 'clave-qa-1', nombre: 'QA' });
    expect(dup.status).toBe(409);
    expect(dup.body.detail).toBe('El nombre de usuario ya existe.');

    const coc = await http(app)
      .post('/employees')
      .set(bearer(admin))
      .send({ usuario: `qa_${randomBytes(4).toString('hex')}`, password: 'clave-qa-1', nombre: 'QA', roles: ['cocinero', 'mesero'] });
    expect(coc.status).toBe(400);

    expect((await http(app).post('/employees').set(bearer(cajero)).send({ usuario: 'qa_x', password: 'clave-qa-1', nombre: 'QA' })).status).toBe(403);
  });

  it('GET /employees, /employees/meseros y /customers', async () => {
    const lista = await http(app).get('/employees').set(bearer(cajero));
    expect(lista.status).toBe(200);
    expect(JSON.stringify(lista.body)).toContain(emp.usuId);
    const meseros = await http(app).get('/employees/meseros').set(bearer(cajero));
    expect(meseros.status).toBe(200);
    expect(meseros.body.map((m: { usu_id: string }) => m.usu_id)).toContain(emp.usuId);
    const clientes = await http(app).get('/customers').set(bearer(admin));
    expect(clientes.status).toBe(200);
    expect(Array.isArray(clientes.body)).toBe(true);
  });

  it('asistencia: today null → entrada → salida → completa', async () => {
    emp.token = await login(app, emp);
    const t0 = await http(app).get('/attendance/today').set(bearer(emp.token));
    expect(t0.status).toBe(200);
    expect(t0.body).toBeNull();

    const e = await http(app).post('/attendance').set(bearer(emp.token));
    expect(e.status).toBe(200);
    expect(e.body.tipo).toBe('entrada');
    const s = await http(app).post('/attendance').set(bearer(emp.token));
    expect(s.body.tipo).toBe('salida');
    const c = await http(app).post('/attendance').set(bearer(emp.token));
    expect(c.body.tipo).toBe('completa');

    const t1 = await http(app).get('/attendance/today').set(bearer(emp.token));
    expect(t1.body).toMatchObject({ entrada: expect.any(String), salida: expect.any(String) });

    const todas = await http(app).get(`/attendance?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    expect(todas.status).toBe(200);
    expect(JSON.stringify(todas.body)).toContain(emp.usuId);
    expect((await http(app).get(`/attendance?desde=${hoy}&hasta=${hoy}`).set(bearer(cajero))).status).toBe(403);
  });

  it('adelanto + descuento → payroll-preview calcula subtotal, descuentos, adelanto y total', async () => {
    expect((await http(app).post(`/employees/${emp.usuId}/advances`).set(bearer(admin)).send({ monto: 5, motivo: 'QA' })).status).toBe(201);
    expect((await http(app).post(`/employees/${emp.usuId}/discounts`).set(bearer(admin)).send({ monto: 2, motivo: 'QA descuento' })).status).toBe(201);
    expect((await http(app).post(`/employees/${emp.usuId}/discounts`).set(bearer(admin)).send({ monto: 2 })).status).toBe(400);

    const adel = await http(app).get('/employees/advances').set(bearer(admin));
    expect(adel.status).toBe(200);
    expect(JSON.stringify(adel.body)).toContain(emp.usuId);
    const desc = await http(app).get(`/employees/discounts?desde=${hoy}&hasta=${hoy}&usuId=${emp.usuId}`).set(bearer(admin));
    expect(desc.status).toBe(200);
    expect(desc.body.length).toBe(1);
    expect((await http(app).get('/employees/pending-balances').set(bearer(admin))).status).toBe(200);

    const p = await http(app).get(`/employees/${emp.usuId}/payroll-preview?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ usuId: emp.usuId, dias: 1, pagoDia: 20, subtotal: 20, descuentos: 2, adelanto: 5, saldoAnterior: 0, total: 13 });
    expect((await http(app).get(`/employees/${emp.usuId}/payroll-preview?desde=${hoy}`).set(bearer(admin))).status).toBe(400);
  });

  it('pago de nómina con Idempotency-Key (repetir no duplica); pago parcial genera saldo pendiente', async () => {
    const cuerpo = { desde: hoy, hasta: hoy, dias: 1, subtotal: 20, descuentos: 2, adelanto: 5, saldoAnterior: 0, montoEntregado: 10, metodoPago: 'transferencia' };
    expect((await http(app).post(`/employees/${emp.usuId}/payroll`).set(bearer(admin)).send(cuerpo)).status).toBe(400);
    // El servidor recalcula: adelanto/saldo inexistentes o días/descuentos que no cuadran → 409
    const pagar = (body: object) => http(app).post(`/employees/${emp.usuId}/payroll`).set(bearer(admin)).set(idem()).send(body);
    for (const malo of [{ adelanto: 50 }, { saldoAnterior: 30 }, { dias: 2, subtotal: 40 }, { descuentos: 0 }, { subtotal: 99 }]) {
      const r409 = await pagar({ ...cuerpo, ...malo });
      expect(r409.status).toBe(409);
      expect(r409.headers['content-type']).toMatch(/application\/problem\+json/);
    }
    // Mi trabajo antes del pago: la semana en curso tiene el día sin pagar
    const mia = async () => (await http(app).get(`/attendance/mine?desde=${hoy}&hasta=${hoy}`).set(bearer(emp.token))).body;
    expect(await mia()).toMatchObject({ semana: { dias: 1, desde: hoy }, ultimoPago: null });

    const clave = idem();
    const r = await http(app).post(`/employees/${emp.usuId}/payroll`).set(bearer(admin)).set(clave).send(cuerpo);
    expect(r.status).toBe(201);
    // …y después: «Semana pagada» (sin montos), el contador vuelve a cero y llega a su campanita
    const despues = await mia();
    expect(despues).toMatchObject({ semana: { dias: 0, desde: null }, ultimoPago: { desde: hoy, hasta: hoy } });
    expect(despues.asistencias[0].pagado).toBe(true);
    expect(JSON.stringify(despues.ultimoPago)).not.toMatch(/monto|total|subtotal/);
    const avisos = (await http(app).get('/notifications/recent').set(bearer(emp.token))).body as { notif_titulo: string; notif_mensaje: string }[];
    expect(avisos.filter((n) => n.notif_titulo === 'Semana pagada')).toHaveLength(1);
    expect(Number(r.body.pago_total_calculado)).toBe(13);
    expect(Number(r.body.pago_diferencia)).toBe(3);
    const rep = await http(app).post(`/employees/${emp.usuId}/payroll`).set(bearer(admin)).set(clave).send(cuerpo);
    expect(rep.body.pago_id).toBe(r.body.pago_id);
    // Mismo período con OTRA Idempotency-Key: ya está pagado → 409 (no hay pago doble)
    expect((await pagar(cuerpo)).status).toBe(409);

    // El pago queda también como gasto «Pago empleados» (una sola vez aunque se repita la petición)
    const gastos = await http(app).get(`/gastos?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    const delPago = (gastos.body as { gast_descripcion: string; gast_monto: string; gast_metodo_pago: string; catgast_nombre?: string; categoria?: string }[])
      .filter((g) => g.gast_descripcion.startsWith('Pago empleado QA Mesero'));
    expect(delPago).toHaveLength(1);
    expect(Number(delPago[0].gast_monto)).toBe(10);
    expect(delPago[0].gast_metodo_pago).toBe('transferencia');
    expect(JSON.stringify(delPago[0])).toContain('Pago empleados');

    const hist = await http(app).get(`/employees/payroll?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    expect(hist.body.filter((x: { usu_id: string }) => x.usu_id === emp.usuId)).toHaveLength(1);

    const p = await http(app).get(`/employees/${emp.usuId}/payroll-preview?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    expect(p.body).toMatchObject({ dias: 0, descuentos: 0, adelantoPendiente: 0, saldoAnterior: 3 });
  });

  it('saldo pendiente manual, alias /employees/:id/discounts y estado de cliente (desactivar revoca)', async () => {
    const sp = await http(app).post(`/employees/${emp.usuId}/pending-balances`).set(bearer(admin)).send({ monto: 1.5, motivo: 'QA saldo' });
    expect(sp.status).toBe(201);
    const p = await http(app).get(`/employees/${emp.usuId}/payroll-preview?desde=${hoy}&hasta=${hoy}`).set(bearer(admin));
    expect(p.body.saldoAnterior).toBe(4.5);

    const alias = await http(app).get(`/employees/${emp.usuId}/discounts?desde=${hoy}&hasta=${hoy}&usuId=${emp.usuId}`).set(bearer(admin));
    expect(alias.status).toBe(200);
    expect(alias.body).toHaveLength(1);

    const cliente = await usuarioConToken(app, [Rol.USUARIO]);
    expect((await http(app).patch(`/customers/${cliente.usuId}/estado`).set(bearer(cajero)).send({ activo: false })).status).toBe(403);
    const off = await http(app).patch(`/customers/${cliente.usuId}/estado`).set(bearer(admin)).send({ activo: false });
    expect(off.status).toBe(200);
    expect(off.body).toEqual({ usuId: cliente.usuId, activo: false });
    expect((await http(app).get('/auth/me').set(bearer(cliente.token))).status).toBe(401);
    const on = await http(app).patch(`/customers/${cliente.usuId}/estado`).set(bearer(admin)).send({ activo: true });
    expect(on.body.activo).toBe(true);
    expect((await http(app).patch('/customers/usu999999999/estado').set(bearer(admin)).send({ activo: true })).status).toBe(404);
    expect((await http(app).patch(`/customers/${cliente.usuId}/estado`).set(bearer(admin)).send({ activo: 'si' })).status).toBe(400);
  });

  it('PATCH activo=false revoca las sesiones del empleado; DELETE con historial solo desactiva (204)', async () => {
    const r = await http(app).patch(`/employees/${emp.empId}`).set(bearer(admin)).send({ activo: false });
    expect(r.status).toBe(200);
    expect((await http(app).get('/attendance/today').set(bearer(emp.token))).status).toBe(401);
    const login2 = await http(app).post('/auth/login').send({ usuario: emp.usuario, password: emp.password });
    expect(login2.status).not.toBe(200);
    expect(r.body).toMatchObject({ emp_activo: false, usu_activo: false });
    // Volver a habilitar deja activas la ficha y la cuenta (la tabla lo muestra «Activo»)
    const on = await http(app).patch(`/employees/${emp.empId}`).set(bearer(admin)).send({ activo: true });
    expect({ s: on.status, b: on.body }).toMatchObject({ s: 200, b: { emp_activo: true, usu_activo: true } });

    expect((await http(app).delete(`/employees/${emp.empId}`).set(bearer(admin))).status).toBe(204);
    // Con historial (asistencia, pago) NO se borra la ficha: queda inactiva y sigue en la lista
    const lista = await http(app).get('/employees').set(bearer(admin));
    expect((lista.body as { emp_id: string; emp_activo: boolean; usu_activo: boolean }[]).find((x) => x.emp_id === emp.empId))
      .toMatchObject({ emp_activo: false, usu_activo: false });
    // Crear otro empleado con ese usuario: la cuenta existe (inactiva) → no se duplica
    // (la ficha sigue, así que no es reactivable y responde 409 normal)
    const dup = await http(app).post('/employees').set(bearer(admin)).send({ usuario: emp.usuario, password: 'OtraClave123', nombre: 'QA', roles: ['mesero'] });
    expect(dup.status).toBe(409);
    // Cuenta del personal que quedó SIN ficha (como dejaba el borrado anterior): 409 CUENTA_REACTIVABLE
    // y, con reactivar: true, vuelve como empleado activo con la misma cuenta (conserva su historial)
    await db(app).exec('DELETE FROM empleados WHERE emp_id = $1', [emp.empId]);
    const cuerpoR = { usuario: emp.usuario, password: 'OtraClave123', nombre: 'QA', apellido: 'Mesero', roles: ['mesero'], pagoDia: 20 };
    const r409 = await http(app).post('/employees').set(bearer(admin)).send(cuerpoR);
    expect({ s: r409.status, code: r409.body.code }).toEqual({ s: 409, code: 'CUENTA_REACTIVABLE' });
    const re = await http(app).post('/employees').set(bearer(admin)).send({ ...cuerpoR, reactivar: true });
    expect(re.status).toBe(201);
    expect(re.body.usuId).toBe(emp.usuId);
    emp.empId = re.body.empId;
    const tras = (await http(app).get('/employees').set(bearer(admin))).body as { emp_id: string; emp_activo: boolean; usu_activo: boolean }[];
    expect(tras.find((x) => x.emp_id === emp.empId)).toMatchObject({ emp_activo: true, usu_activo: true });
    expect((await http(app).post('/auth/login').send({ usuario: emp.usuario, password: 'OtraClave123' })).status).toBe(200);
    // Repetir el DELETE es idempotente → 204 (03 §8.1)
    expect((await http(app).delete(`/employees/${emp.empId}`).set(bearer(admin))).status).toBe(204);
  });
});

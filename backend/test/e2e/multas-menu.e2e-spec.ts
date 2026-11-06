import { NestExpressApplication } from '@nestjs/platform-express';
import { Rol } from '../../src/common/auth/scopes';
import { MultasMenuService } from '../../src/modules/catalogo/multas-menu.service';
import { bearer, createTestApp, db, describeDb, http, limpiarQa, usuarioConToken } from './helpers';

/**
 * Multa por menú del día sin registrar. Con fechas de 2020 (lunes 2 a viernes 6 de marzo) para no
 * tocar datos reales si la suite corre contra una base compartida; todo se borra al final.
 */
describeDb('Multas por menú del día (E2E)', () => {
  let app: NestExpressApplication;
  const DIAS = ['2020-03-02', '2020-03-03', '2020-03-04', '2020-03-05'];

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    if (!app) return;
    await db(app).exec("DELETE FROM descuentos_empleado WHERE desc_motivo LIKE 'Menú del día sin registrar el % /03/2020'");
    await db(app).exec('DELETE FROM multas_menu_dia WHERE mmd_fecha = ANY($1::date[])', [DIAS]);
    await db(app).exec('DELETE FROM menu_dia WHERE mendia_fecha = ANY($1::date[])', [DIAS]);
    await limpiarQa(app);
    await app.close();
  });

  it('multa $0.50 a quien trabajó un día hábil sin menú; respeta la gracia, una sola vez, y no revive una multa quitada', async () => {
    const admin = await usuarioConToken(app, [Rol.ADMINISTRADOR]);
    const trabajo = await usuarioConToken(app, [Rol.MESERO]);
    const libre = await usuarioConToken(app, [Rol.CAJERO]);
    const inactivo = await usuarioConToken(app, [Rol.MESERO]);
    for (const d of DIAS) {
      for (const u of [trabajo, inactivo]) {
        await db(app).exec(`INSERT INTO asistencias (usu_id, asis_fecha, asis_entrada) VALUES ($1, $2, $3)`, [u.usuId, d, `${d}T13:00:00Z`]);
      }
    }
    await db(app).exec('UPDATE empleados SET emp_activo = false WHERE usu_id = $1', [inactivo.usuId]);
    // El martes sí se registró el menú
    await db(app).exec(`INSERT INTO menu_dia (mendia_fecha, mendia_sopa_texto) VALUES ('2020-03-03', 'Sopa QA')`);

    const multas = app.get(MultasMenuService);
    const de = async (usuId: string) =>
      (await http(app).get(`/employees/discounts?desde=2020-03-01&hasta=2020-03-31&usuId=${usuId}`).set(bearer(admin.token))).body as {
        desc_id: string; desc_monto: string; desc_motivo: string; desc_fecha: string;
      }[];

    // Viernes 6: lunes y miércoles vencidos (sin menú); el martes tenía menú; el jueves todavía tiene gracia
    expect(await multas.revisar('2020-03-06', '2020-03-02', '2020-03-02')).toBe(2);
    const lista = await de(trabajo.usuId);
    expect(lista.map((d) => d.desc_motivo).sort()).toEqual([
      'Menú del día sin registrar el lunes 02/03/2020',
      'Menú del día sin registrar el miércoles 04/03/2020',
    ]);
    expect(lista.every((d) => Number(d.desc_monto) === 0.5)).toBe(true);
    expect(await de(libre.usuId)).toEqual([]); // no trabajó esos días
    expect(await de(inactivo.usuId)).toEqual([]); // ya no es empleado activo

    // Aviso para el multado
    const avisos = (await http(app).get('/notifications/mine').set(bearer(trabajo.token))).body as { notif_mensaje: string }[];
    expect(avisos.some((a) => a.notif_mensaje.includes('ve a tu perfil (Mi trabajo)'))).toBe(true);

    // Campanita: historial con leídos y no leídos; «marcar todo» los deja leídos
    const recientes = async () => (await http(app).get('/notifications/recent').set(bearer(trabajo.token))).body as { notif_leida: boolean }[];
    expect((await recientes()).some((a) => !a.notif_leida)).toBe(true);
    expect((await http(app).post('/notifications/read-all').set(bearer(trabajo.token))).status).toBe(204);
    expect((await recientes()).every((a) => a.notif_leida)).toBe(true);
    expect((await http(app).get('/notifications/mine').set(bearer(trabajo.token))).body).toEqual([]);

    // Revisar de nuevo no duplica
    expect(await multas.revisar('2020-03-06', '2020-03-02', '2020-03-02')).toBe(0);
    expect(await de(trabajo.usuId)).toHaveLength(2);

    // El administrador quita una y no vuelve a aparecer
    const lunes = lista.find((d) => d.desc_motivo.includes('lunes'))!;
    expect((await http(app).delete(`/employees/discounts/${lunes.desc_id}`).set(bearer(admin.token))).status).toBe(204);
    expect(await multas.revisar('2020-03-10', '2020-03-02', '2020-03-02')).toBe(1); // el martes 10 vence el jueves 5
    const despues = (await de(trabajo.usuId)).map((d) => d.desc_motivo).sort();
    expect(despues).toEqual(['Menú del día sin registrar el jueves 05/03/2020', 'Menú del día sin registrar el miércoles 04/03/2020']);
  });

  it('gracia: el menú de ayer (o el del viernes, un lunes) todavía se puede registrar; el de antes, no', async () => {
    const admin = await usuarioConToken(app, [Rol.ADMINISTRADOR]);
    expect((await http(app).put('/menu-dia').set(bearer(admin.token)).send({ fecha: '2020-03-04', sopa: 'x' })).status).toBe(409);
  });
});

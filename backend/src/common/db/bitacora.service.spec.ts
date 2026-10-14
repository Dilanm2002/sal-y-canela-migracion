import { BitacoraService } from './bitacora.service';

describe('BitacoraService', () => {
  it('inserta en audit_log y omite datos sensibles', async () => {
    const db = { query: jest.fn().mockResolvedValue([]) };
    const b = new BitacoraService(db as never);
    await b.registrar('usu000000001', 'LOGIN', 'usuarios', 'usu000000001', { usuario: 'qa', password: 'x' }, '1.2.3.4');
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('INSERT INTO audit_log (usu_id, accion, entidad, entidad_id, detalle, ip)');
    expect(params[0]).toBe('usu000000001');
    expect(JSON.parse(params[4])).toEqual({ usuario: 'qa', password: '(omitido)' });
    expect(params[5]).toBe('1.2.3.4');
  });

  it('nunca lanza aunque falle la base', async () => {
    const db = { query: jest.fn().mockRejectedValue(new Error('caída')) };
    const b = new BitacoraService(db as never);
    (b as unknown as { logger: unknown }).logger = { warn: () => undefined };
    await expect(b.registrar(null, 'LOGIN_FALLIDO', 'usuarios', null, { usuario: 'x' })).resolves.toBeUndefined();
  });
});

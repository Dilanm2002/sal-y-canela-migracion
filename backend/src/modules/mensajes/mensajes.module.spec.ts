import { HttpException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DbService } from '../../common/db/db.service';
import { CrearMensajeDto, MensajesService, MSG_ANTI_SPAM } from './mensajes.module';

const validar = (body: Record<string, unknown>) => {
  const dto = plainToInstance(CrearMensajeDto, body);
  const errores = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, campos: errores.map((e) => e.property), mensajes: errores.flatMap((e) => Object.values(e.constraints ?? {})) };
};

const valido = { nombre: "María José O'Neil", email: '  Maria@Gmail.COM ', telefono: '0991234567', mensaje: 'Quisiera reservar una mesa.' };

describe('CrearMensajeDto', () => {
  it('acepta un mensaje válido y normaliza el correo', () => {
    const { dto, campos } = validar(valido);
    expect(campos).toEqual([]);
    expect(dto.email).toBe('maria@gmail.com');
  });

  it('teléfono vacío u omitido es válido; fijo de 9 dígitos también', () => {
    expect(validar({ ...valido, telefono: '' }).campos).toEqual([]);
    expect(validar({ ...valido, telefono: undefined }).campos).toEqual([]);
    expect(validar({ ...valido, telefono: '022345678' }).campos).toEqual([]);
  });

  it.each([
    ['nombre', { nombre: 'J' }],
    ['nombre', { nombre: 'Juan123' }],
    ['nombre', { nombre: 'a'.repeat(61) }],
    ['email', { email: 'correo@x.c' }],
    ['email', { email: 'sin-arroba' }],
    ['telefono', { telefono: '0812345678' }],
    ['telefono', { telefono: '099123456' }],
    ['mensaje', { mensaje: 'corto' }],
    ['mensaje', { mensaje: 'x'.repeat(501) }],
  ])('rechaza %s inválido', (campo, cambio) => {
    const { campos, mensajes } = validar({ ...valido, ...cambio });
    expect(campos).toContain(campo);
    // Los mensajes empiezan con el nombre del campo (errors[].field del filtro RFC 7807)
    expect(mensajes.some((m) => m.startsWith(campo))).toBe(true);
  });

  it('rechaza campos extra', () => {
    expect(validar({ ...valido, mens_leido: true }).campos).toContain('mens_leido');
  });
});

describe('MensajesService', () => {
  const crear = (respuestas: Partial<Record<'one' | 'exec' | 'query', jest.Mock>>) =>
    new MensajesService({ one: jest.fn(), exec: jest.fn(), query: jest.fn(), ...respuestas } as unknown as DbService);

  it('anti-spam: 429 si el correo ya escribió en los últimos 5 minutos', async () => {
    const svc = crear({ one: jest.fn().mockResolvedValueOnce({ '?column?': 1 }) });
    const p = svc.enviar({ ...valido, email: 'maria@gmail.com' } as CrearMensajeDto);
    await expect(p).rejects.toBeInstanceOf(HttpException);
    await p.catch((e: HttpException) => {
      expect(e.getStatus()).toBe(429);
      expect(e.message).toBe(MSG_ANTI_SPAM);
    });
  });

  it('inserta y devuelve { mens_id }', async () => {
    const one = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ mens_id: 'mens000000001' });
    const svc = crear({ one });
    await expect(svc.enviar({ nombre: 'Ana', email: 'ana@gmail.com', mensaje: 'Hola, buenas tardes' } as CrearMensajeDto)).resolves.toEqual({
      mens_id: 'mens000000001',
    });
    expect(one.mock.calls[1][1]).toEqual(['Ana', 'ana@gmail.com', null, 'Hola, buenas tardes']);
  });

  it('marcar leído: 404 si no existe', async () => {
    await expect(crear({ exec: jest.fn().mockResolvedValue(0) }).marcarLeido('mens999')).rejects.toBeInstanceOf(NotFoundException);
    await expect(crear({ exec: jest.fn().mockResolvedValue(1) }).marcarLeido('mens001')).resolves.toBeUndefined();
  });

  it('contador de no leídos', async () => {
    await expect(crear({ one: jest.fn().mockResolvedValue({ n: 3 }) }).contarNoLeidos()).resolves.toBe(3);
    await expect(crear({ one: jest.fn().mockResolvedValue(null) }).contarNoLeidos()).resolves.toBe(0);
  });
});

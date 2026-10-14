import { plainToInstance, Transform } from 'class-transformer';
import { validateSync } from 'class-validator';
import { horaEc, hoyEc, inicioMes, inicioSemana, sumarDias } from './fechas';
import { link, paginate } from './hateoas';
import { escapeLike } from './sql';
import { sinAcentos, titleCase, trim } from './transform';
import { EsEmail, EsFecha, EsTelefonoEc, esCedulaEc, esFechaValida, esRucEc, esTextoLegible, maxDigitosSeguidos, RE_EMAIL, RE_TELEFONO_EC } from './validators';

describe('fechas (D10)', () => {
  it('hoyEc usa America/Guayaquil: 2026-10-14 01:30 UTC sigue siendo 13 en Ecuador', () => {
    const d = new Date('2026-10-14T01:30:00Z');
    expect(hoyEc(d)).toBe('2026-10-13');
    expect(horaEc(d)).toBe('20:30:00');
  });
  it('medianoche local da 00:xx', () => {
    expect(horaEc(new Date('2026-10-14T05:05:09Z'))).toBe('00:05:09');
  });
  it('sumarDias, inicioSemana e inicioMes', () => {
    expect(sumarDias('2026-02-28', 1)).toBe('2026-03-01');
    expect(sumarDias('2026-01-01', -1)).toBe('2025-12-31');
    expect(inicioSemana('2026-10-18')).toBe('2026-10-12'); // domingo → lunes anterior
    expect(inicioSemana('2026-10-12')).toBe('2026-10-12');
    expect(inicioMes('2026-10-18')).toBe('2026-10-01');
  });
});

describe('validators', () => {
  it('RE_EMAIL y RE_TELEFONO_EC', () => {
    expect(RE_EMAIL.test('ana@correo.com')).toBe(true);
    expect(RE_EMAIL.test('ana@correo')).toBe(false);
    expect(RE_TELEFONO_EC.test('0991234567')).toBe(true);
    expect(RE_TELEFONO_EC.test('022345678')).toBe(true);
    expect(RE_TELEFONO_EC.test('0812345678')).toBe(false);
  });
  it('cédula y RUC', () => {
    expect(esCedulaEc('1710034065')).toBe(true);
    expect(esCedulaEc('1710034066')).toBe(false);
    expect(esRucEc('0601335128001')).toBe(true);
    expect(esRucEc('0601335128000')).toBe(false);
  });
  it('fechas válidas del calendario', () => {
    expect(esFechaValida('2026-02-28')).toBe(true);
    expect(esFechaValida('2026-02-30')).toBe(false);
    expect(esFechaValida('26-2-1')).toBe(false);
  });
  it('texto legible', () => {
    expect(esTextoLegible('Pago de luz')).toBe(true);
    expect(esTextoLegible('12312312')).toBe(false);
    expect(esTextoLegible('aaaaaaaa')).toBe(false);
    expect(maxDigitosSeguidos('Mesa 12 y 345')).toBe(3);
  });
  it('decoradores con mensaje que empieza por el campo', () => {
    class Dto {
      @Transform(trim) @EsEmail() email: string;
      @EsTelefonoEc() telefono: string;
      @EsFecha() fecha: string;
    }
    const errores = validateSync(plainToInstance(Dto, { email: ' x@y ', telefono: '123', fecha: '2026-13-01' }));
    const mensajes = errores.flatMap((e) => Object.values(e.constraints ?? {}));
    expect(mensajes.map((m) => m.split(' ')[0]).sort()).toEqual(['email', 'fecha', 'telefono']);
    expect(validateSync(plainToInstance(Dto, { email: ' a@b.co ', telefono: '0991234567', fecha: '2026-10-13' }))).toHaveLength(0);
  });
});

describe('transform', () => {
  it('titleCase igual que el estático', () => {
    expect(titleCase('  seco de POLLO (milanesa)')).toBe('Seco De Pollo (Milanesa)');
    expect(titleCase('alitas BBQ')).toBe('Alitas BBQ');
    expect(titleCase('SOPAS')).toBe('Sopas');
    expect(titleCase('jugo de maracuyá')).toBe('Jugo De Maracuyá');
  });
  it('sinAcentos', () => {
    expect(sinAcentos('Sopa del Día')).toBe('sopa del dia');
  });
});

describe('sql y hateoas', () => {
  it('escapeLike', () => {
    expect(escapeLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
  it('paginate y link', () => {
    expect(link('/pedidos/ped1', 'POST')).toEqual({ href: '/api/v1/pedidos/ped1', method: 'POST' });
    const r = paginate([1, 2], 25, 2, 10, '/gastos');
    expect(r.meta).toMatchObject({ totalPages: 3, currentPage: 2, itemCount: 2 });
    expect(r._links.previous).toBe('/api/v1/gastos?page=1&limit=10');
    expect(r._links.next).toBe('/api/v1/gastos?page=3&limit=10');
  });
});

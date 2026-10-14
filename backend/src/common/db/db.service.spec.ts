import { types } from 'pg';
import { num, Params, sslPara, urlSinSslmode } from './db.service';

describe('db.service', () => {
  it('registra el parser de DATE (OID 1082) como texto', () => {
    expect(types.getTypeParser(1082, 'text')('2026-10-13')).toBe('2026-10-13');
  });

  describe('sslPara', () => {
    it('activa SSL para Neon o sslmode=require', () => {
      expect(sslPara('postgresql://u:p@ep-x.neon.tech/db')).toEqual({ rejectUnauthorized: false });
      expect(sslPara('postgresql://u:p@host/db?sslmode=require')).toEqual({ rejectUnauthorized: false });
    });
    it('no usa SSL en local', () => {
      expect(sslPara('postgres://postgres:x@localhost:5555/salycanela')).toBe(false);
    });
    it('DB_SSL manda sobre la URL', () => {
      expect(sslPara('postgres://localhost/x', 'true')).toEqual({ rejectUnauthorized: false });
      expect(sslPara('postgresql://u:p@ep-x.neon.tech/db', 'false')).toBe(false);
    });
  });

  it('urlSinSslmode quita solo sslmode', () => {
    expect(urlSinSslmode('postgresql://h/db?sslmode=require&channel_binding=require')).toBe('postgresql://h/db?channel_binding=require');
    expect(urlSinSslmode('postgresql://h/db?a=1&sslmode=require')).toBe('postgresql://h/db?a=1');
    expect(urlSinSslmode('postgresql://h/db?sslmode=require')).toBe('postgresql://h/db');
    expect(urlSinSslmode('postgresql://h/db')).toBe('postgresql://h/db');
  });

  it('Params numera los parámetros', () => {
    const p = new Params();
    expect(`a = ${p.add(1)} AND b = ${p.add('x')}`).toBe('a = $1 AND b = $2');
    expect(p.values).toEqual([1, 'x']);
  });

  it('num redondea montos a 2 decimales', () => {
    expect(num('12.505')).toBe(12.51);
    expect(num(null)).toBe(0);
    expect(num(0.1 + 0.2)).toBe(0.3);
  });
});

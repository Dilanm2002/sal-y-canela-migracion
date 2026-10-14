import { JwtService } from '@nestjs/jwt';
import { trackerDe } from './throttler-usuario.guard';

const jwt = new JwtService({ secret: 'secreto-de-prueba-de-al-menos-32-caracteres!!' });
const verificar = (t: string) => jwt.verify<{ sub?: unknown }>(t);
const forjado = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.f`;

describe('trackerDe', () => {
  it('agrupa por usuario si el Bearer tiene firma válida', () => {
    const t = jwt.sign({ sub: 'usu000000007' });
    expect(trackerDe({ headers: { authorization: `Bearer ${t}` }, ip: '1.1.1.1' }, verificar)).toBe('u:usu000000007');
  });
  it('cae a IP sin token o con token ilegible', () => {
    expect(trackerDe({ headers: {}, ip: '1.1.1.1' }, verificar)).toBe('ip:1.1.1.1');
    expect(trackerDe({ headers: { authorization: 'Bearer basura' }, ip: '2.2.2.2' }, verificar)).toBe('ip:2.2.2.2');
  });
  it('ignora el sub de un token sin firma válida (no se puede saltar el límite)', () => {
    for (let i = 0; i < 3; i++) {
      expect(trackerDe({ headers: { authorization: `Bearer ${forjado({ sub: `x${i}` })}` }, ip: '3.3.3.3' }, verificar)).toBe('ip:3.3.3.3');
    }
    const otro = new JwtService({ secret: 'otro-secreto-distinto-de-al-menos-32-caracteres' }).sign({ sub: 'usu1' });
    expect(trackerDe({ headers: { authorization: `Bearer ${otro}` }, ip: '4.4.4.4' }, verificar)).toBe('ip:4.4.4.4');
  });
  it('ignora tokens vencidos', () => {
    const vencido = jwt.sign({ sub: 'usu1', exp: Math.floor(Date.now() / 1000) - 60 });
    expect(trackerDe({ headers: { authorization: `Bearer ${vencido}` }, ip: '5.5.5.5' }, verificar)).toBe('ip:5.5.5.5');
  });
});

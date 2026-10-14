import { BadRequestException } from '@nestjs/common';
import { ParseIdPipe } from './parse-id.pipe';

describe('ParseIdPipe', () => {
  const p = new ParseIdPipe();
  it.each(['ped123', 'emp0012', 'detped000000045', 'usu000000001', '3f0c2c1e-8a4b-4c1d-9e2f-5b6a7c8d9e0f'])('acepta %s', (v) => {
    expect(p.transform(v)).toBe(v);
  });
  it.each(['', 'ab', "ped1'; drop", 'x'.repeat(65), 'ped 1'])('rechaza %p', (v) => {
    expect(() => p.transform(v)).toThrow(new BadRequestException('El identificador no tiene un formato válido.'));
  });
});

import { confianzaProxy } from './proxy';

describe('confianzaProxy', () => {
  it.each([
    [undefined, false, false],
    ['', true, 1],
    ['false', true, false],
    ['0', false, false],
    ['1', false, 1],
    ['loopback', false, 'loopback'],
  ])('TRUST_PROXY=%p (vercel=%p) → %p', (valor, vercel, esperado) => {
    expect(confianzaProxy(valor as string | undefined, vercel as boolean)).toBe(esperado);
  });
});

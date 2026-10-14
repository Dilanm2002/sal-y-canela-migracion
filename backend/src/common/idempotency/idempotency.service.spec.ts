import { ConflictException, ExecutionContext } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { IdempotencyKeyGuard } from '../guards/idempotency-key.guard';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService (memoria)', () => {
  it('ejecuta una sola vez y repite la respuesta', async () => {
    const s = new IdempotencyService();
    const fn = jest.fn().mockResolvedValue({ factId: 'fact000000001' });
    const key = randomUUID();
    const a = await s.execute(key, 'cobrar', 'usu1', { metodo: 'met001' }, fn);
    const b = await s.execute(key, 'cobrar', 'usu1', { metodo: 'met001' }, fn);
    expect(a).toEqual(b);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('otro payload con la misma clave → 409 IDEMPOTENCY_CONFLICT', async () => {
    const s = new IdempotencyService();
    const key = randomUUID();
    await s.execute(key, 'cobrar', 'usu1', { a: 1 }, async () => 1);
    await expect(s.execute(key, 'cobrar', 'usu1', { a: 2 }, async () => 1)).rejects.toMatchObject({
      response: { code: 'IDEMPOTENCY_CONFLICT' },
    });
  });

  it('en curso → 409 IDEMPOTENCY_IN_PROGRESS', async () => {
    const s = new IdempotencyService();
    const key = randomUUID();
    let liberar: (v: number) => void = () => undefined;
    const lenta = s.execute(key, 'op', 'u', {}, () => new Promise<number>((r) => (liberar = r)));
    await expect(s.execute(key, 'op', 'u', {}, async () => 2)).rejects.toBeInstanceOf(ConflictException);
    liberar(1);
    await expect(lenta).resolves.toBe(1);
  });

  it('si falla libera la clave y el reintento se ejecuta', async () => {
    const s = new IdempotencyService();
    const key = randomUUID();
    await expect(s.execute(key, 'op', 'u', {}, async () => { throw new Error('x'); })).rejects.toThrow('x');
    await expect(s.execute(key, 'op', 'u', {}, async () => 7)).resolves.toBe(7);
  });

  it('las claves son por sujeto', async () => {
    const s = new IdempotencyService();
    const key = randomUUID();
    await s.execute(key, 'op', 'u1', {}, async () => 1);
    await expect(s.execute(key, 'op', 'u2', {}, async () => 2)).resolves.toBe(2);
  });
});

describe('IdempotencyKeyGuard', () => {
  const ctx = (h: Record<string, string>) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ headers: h }) }) }) as unknown as ExecutionContext;
  const g = new IdempotencyKeyGuard();

  it('acepta un UUID', () => {
    expect(g.canActivate(ctx({ 'idempotency-key': randomUUID() }))).toBe(true);
  });
  it('rechaza ausente o inválida sin reflejar el valor', () => {
    let falta: unknown;
    try {
      g.canActivate(ctx({}));
    } catch (e) {
      falta = (e as { getResponse: () => unknown }).getResponse();
    }
    expect(falta).toMatchObject({ title: 'Falta la cabecera Idempotency-Key', status: 400 });
    try {
      g.canActivate(ctx({ 'idempotency-key': '<script>' }));
    } catch (e) {
      expect(JSON.stringify((e as { getResponse: () => unknown }).getResponse())).not.toContain('<script>');
    }
  });
});

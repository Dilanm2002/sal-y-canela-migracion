import { ArgumentsHost, BadGatewayException, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { DatabaseError } from 'pg';
import { ProblemDetailsFilter } from './problem-details.filter';

function fakeRes() {
  const res = {
    statusCode: 0,
    tipo: '',
    body: undefined as Record<string, unknown> | undefined,
    status(s: number) { res.statusCode = s; return res; },
    type(t: string) { res.tipo = t; return res; },
    json(b: Record<string, unknown>) { res.body = b; return res; },
  };
  return res;
}

function run(e: unknown, db?: { exec: jest.Mock }) {
  const res = fakeRes();
  const req = { id: 'req-12345678', originalUrl: '/api/v1/x?y=1', method: 'GET', ip: '1.2.3.4' };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
  const f = new ProblemDetailsFilter(db);
  (f as unknown as { logger: unknown }).logger = { error: () => undefined };
  f.catch(e, host);
  return res;
}

const pgError = (code: string, constraint?: string) => Object.assign(new DatabaseError('pg', 0, 'error'), { code, constraint });

describe('ProblemDetailsFilter', () => {
  it('HttpException con mensaje en español → detail, application/problem+json, request_id', () => {
    const r = run(new NotFoundException('Pedido no encontrado.'));
    expect(r.statusCode).toBe(404);
    expect(r.tipo).toBe('application/problem+json');
    expect(r.body).toMatchObject({ title: 'Recurso no encontrado', detail: 'Pedido no encontrado.', status: 404, instance: '/api/v1/x?y=1', request_id: 'req-12345678' });
    expect(String(r.body?.type)).toMatch(/\/api\/v1\/errores\/404$/);
  });

  it('conserva el code de la excepción', () => {
    const r = run(new ConflictException({ message: 'El pedido ya fue cobrado.', code: 'YA_COBRADO' }));
    expect(r.body).toMatchObject({ status: 409, detail: 'El pedido ya fue cobrado.', code: 'YA_COBRADO' });
  });

  it('errores de class-validator → errors[] con field', () => {
    const r = run(new BadRequestException({ message: ['email no tiene un formato válido', 'property foo should not exist'] }));
    expect(r.body).toMatchObject({ code: 'VALIDATION_FAILED', detail: 'email no tiene un formato válido' });
    expect(r.body?.errors).toEqual([
      { field: 'email', message: 'email no tiene un formato válido' },
      { field: 'foo', message: 'foo no es un campo permitido' },
    ]);
  });

  it('502 del servicio externo (D1)', () => {
    const r = run(new BadGatewayException('No se pudo enviar el correo: dominio no verificado'));
    expect(r.body).toMatchObject({ status: 502, title: 'Error del servicio externo' });
  });

  it('403 con el texto del guard', () => {
    const r = run(new ForbiddenException('No tienes permisos suficientes (requiere: admin:full).'));
    expect(r.body).toMatchObject({ status: 403, detail: 'No tienes permisos suficientes (requiere: admin:full).' });
  });

  it('ruta inexistente en español', () => {
    const r = run(new NotFoundException('Cannot GET /api/v1/x'));
    expect(r.body?.detail).toBe('No existe la ruta GET /api/v1/x.');
  });

  it.each([
    ['22P02', 400, 'VALIDATION_FAILED'],
    ['23514', 400, 'CONSTRAINT_VIOLATION'],
    ['23502', 400, 'CONSTRAINT_VIOLATION'],
    ['23503', 409, 'FOREIGN_KEY'],
    ['23505', 409, 'DUPLICATE'],
  ])('error de Postgres %s → %i %s', (code, status, c) => {
    const r = run(pgError(code, 'ck_x'));
    expect(r.statusCode).toBe(status);
    expect(r.body?.code).toBe(c);
  });

  it('429 del throttler → RATE_LIMITED en español', () => {
    const r = run(new ThrottlerException());
    expect(r.body).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect(String(r.body?.detail)).toMatch(/demasiadas solicitudes/);
  });

  it('body-parser: 413 y JSON inválido', () => {
    const e413 = Object.assign(new Error('request entity too large'), { expose: true, status: 413 });
    expect(run(e413).body).toMatchObject({ status: 413, detail: 'El cuerpo de la solicitud supera el tamaño máximo permitido.' });
    const eJson = Object.assign(new SyntaxError('Unexpected token'), { expose: true, status: 400, type: 'entity.parse.failed' });
    expect(run(eJson).body).toMatchObject({ status: 400, detail: 'El cuerpo de la solicitud no es un JSON válido.' });
  });

  it('500 nunca filtra el mensaje interno y lo guarda en log_errores', () => {
    const db = { exec: jest.fn().mockResolvedValue(1) };
    const r = run(new Error('conexión rechazada a 10.0.0.1'), db);
    expect(r.statusCode).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain('10.0.0.1');
    expect(db.exec).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO log_errores'), expect.arrayContaining(['Error', '/api/v1/x']));
  });
});

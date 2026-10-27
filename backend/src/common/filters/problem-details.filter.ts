import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { DatabaseError } from 'pg';
import { Sql } from '../db/db.service';
import { tipoError } from '../errors/problem-types';

type Req = Request & { id?: string; user?: { sub?: string } };

/** Error de `http-errors` (body-parser y otros middlewares) con estado 4xx pensado para el cliente. */
const esErrorHttpCliente = (e: unknown): e is Error & { status: number; type?: string } => {
  const { expose, status } = e as { expose?: unknown; status?: unknown };
  return e instanceof Error && expose === true && typeof status === 'number' && status >= 400 && status < 500;
};

/** Error de PostgreSQL (pg.DatabaseError o un objeto equivalente con SQLSTATE de 5 caracteres). */
export const esErrorPg = (e: unknown): e is Error & { code: string; constraint?: string } =>
  e instanceof DatabaseError ||
  (e instanceof Error && typeof (e as { code?: unknown }).code === 'string' && /^[0-9A-Z]{5}$/.test((e as unknown as { code: string }).code) && 'severity' in e);

/** Mensajes en inglés de Nest/class-validator que pueden llegar al usuario → español. */
function traducir(m: string): string {
  const prop = /^property (\S+) should not exist$/.exec(m);
  if (prop) return `${prop[1]} no es un campo permitido`;
  return m;
}

/**
 * Convierte cualquier error en una respuesta RFC 7807 (application/problem+json), D1.
 * Los errores de validación de class-validator se devuelven además en `errors`
 * (`field` = primera palabra del mensaje: los mensajes de los DTO empiezan con el campo).
 * Los 500 se registran en el log y, sin bloquear la respuesta, en la tabla `log_errores`.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemDetails');

  constructor(private readonly db?: Pick<Sql, 'exec'>) {}

  private static readonly TITLES: Record<number, string> = {
    400: 'Solicitud inválida',
    401: 'No autenticado',
    403: 'Acceso denegado',
    404: 'Recurso no encontrado',
    409: 'Conflicto',
    413: 'Solicitud demasiado grande',
    422: 'No se pudo procesar la solicitud',
    429: 'Demasiadas solicitudes',
    500: 'Error interno del servidor',
    502: 'Error del servicio externo',
    503: 'Servicio no disponible',
  };

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Req>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'object' && payload !== null && 'type' in payload && 'title' in payload) {
        // Ya viene en formato Problem Details (IdempotencyKeyGuard, IdempotencyService…)
        body = { ...(payload as object) };
      } else if (typeof payload === 'object' && payload !== null && Array.isArray((payload as { message?: unknown }).message)) {
        // Errores de class-validator
        const messages = (payload as { message: string[] }).message.map(traducir);
        body = {
          type: tipoError('validation'),
          title: 'Datos de entrada inválidos',
          detail: messages[0],
          code: 'VALIDATION_FAILED',
          errors: messages.map((m) => ({ field: m.split(' ')[0], message: m })),
        };
      } else {
        const obj = typeof payload === 'object' && payload !== null ? (payload as { message?: string; code?: string }) : {};
        let message = typeof payload === 'string' ? payload : obj.message;
        // Ruta inexistente: Nest responde "Cannot GET /x"
        if (status === HttpStatus.NOT_FOUND && typeof message === 'string' && /^Cannot [A-Z]+ /.test(message)) {
          message = `No existe la ruta ${req.method} ${req.originalUrl.split('?')[0]}.`;
        }
        // Nest convierte el SyntaxError del JSON inválido en un 400 con el mensaje de V8 (en inglés y con
        // un trozo del cuerpo): se responde en español y sin repetir lo recibido
        if (status === HttpStatus.BAD_REQUEST && typeof message === 'string' && /\bJSON\b/.test(message)) {
          message = 'El cuerpo de la solicitud no es un JSON válido.';
        }
        body = {
          type: tipoError(status),
          title: ProblemDetailsFilter.TITLES[status] ?? 'Error',
          detail: message,
          ...(obj.code ? { code: obj.code } : {}),
        };
      }
    } else if (esErrorPg(exception) && ['22P02', '22007', '22008'].includes(exception.code)) {
      // Valor con formato inválido para la columna (p. ej. un uuid mal formado): es un 400, no un 500
      status = HttpStatus.BAD_REQUEST;
      body = {
        type: tipoError('invalid-value'),
        title: 'Solicitud inválida',
        detail: 'Uno de los valores enviados no tiene el formato esperado.',
        code: 'VALIDATION_FAILED',
      };
    } else if (esErrorPg(exception) && ['23514', '23502', '22001', '22003'].includes(exception.code)) {
      // CHECK, NOT NULL, texto demasiado largo o número fuera de rango
      status = HttpStatus.BAD_REQUEST;
      body = {
        type: tipoError('constraint'),
        title: 'Solicitud inválida',
        detail: 'Alguno de los datos no cumple las reglas del sistema (valor obligatorio, fuera de rango o demasiado largo).',
        code: 'CONSTRAINT_VIOLATION',
        constraint: exception.constraint,
      };
    } else if (esErrorPg(exception) && exception.code === '23503') {
      status = HttpStatus.CONFLICT;
      body = {
        type: tipoError('in-use'),
        title: 'Conflicto',
        detail: 'La operación no es posible porque el registro está relacionado con otros datos.',
        code: 'FOREIGN_KEY',
      };
    } else if (esErrorPg(exception) && exception.code === '23505') {
      status = HttpStatus.CONFLICT;
      body = {
        type: tipoError('duplicate'),
        title: 'Registro duplicado',
        detail: 'Ya existe un registro con esos datos únicos.',
        code: 'DUPLICATE',
      };
    } else if (esErrorHttpCliente(exception)) {
      // Errores 4xx de los middlewares de Express (cuerpo demasiado grande, JSON inválido…)
      status = exception.status;
      body = {
        type: tipoError(status),
        title: ProblemDetailsFilter.TITLES[status] ?? 'Solicitud inválida',
        detail:
          status === HttpStatus.PAYLOAD_TOO_LARGE
            ? 'El cuerpo de la solicitud supera el tamaño máximo permitido.'
            : exception.type === 'entity.parse.failed'
              ? 'El cuerpo de la solicitud no es un JSON válido.'
              : exception.message,
      };
    } else {
      this.logger.error(`[${req.id ?? '-'}] ${exception instanceof Error ? exception.stack : String(exception)}`);
      this.guardarError(exception, req);
      body = {
        type: tipoError('internal'),
        title: ProblemDetailsFilter.TITLES[500],
        detail: 'Ocurrió un error inesperado. Intenta nuevamente en unos minutos.',
      };
    }

    if (status === HttpStatus.TOO_MANY_REQUESTS && body.code !== 'RATE_LIMITED' && body.code !== 'LOGIN_BLOQUEADO') {
      // El anti-spam de mensajes lanza su propio 429 con un detail claro: se respeta si no es el del throttler
      if (!body.detail || /ThrottlerException|Too Many Requests/i.test(String(body.detail))) {
        body.detail = 'Hiciste demasiadas solicitudes seguidas. Espera un momento e intenta de nuevo.';
      }
      body.code = 'RATE_LIMITED';
    }
    const requestId = req.id;
    res
      .status(status)
      .type('application/problem+json')
      .json({ ...body, status, instance: req.originalUrl, ...(requestId ? { request_id: requestId } : {}) });
  }

  /** INSERT en log_errores sin await (B.9.5): nunca retrasa ni rompe la respuesta. */
  private guardarError(e: unknown, req: Req) {
    if (!this.db) return;
    const err = e instanceof Error ? e : new Error(String(e));
    this.db
      .exec('INSERT INTO log_errores (codigo, mensaje, stack, endpoint, usu_id, ip, detalle) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
        err.constructor?.name ?? 'Error',
        (err.message ?? '').slice(0, 500),
        (err.stack ?? '').slice(0, 4000),
        req.originalUrl.split('?')[0].slice(0, 300), // sin query string: nunca datos personales
        req.user?.sub ?? null,
        req.ip ?? null,
        JSON.stringify({ metodo: req.method, ...(req.id ? { request_id: req.id } : {}) }),
      ])
      .catch(() => undefined);
  }
}

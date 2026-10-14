import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { tipoError } from '../errors/problem-types';

/**
 * Exige la cabecera `Idempotency-Key` en formato UUID (D8: cobrar, dividir, anular,
 * cierre de caja y pago de nómina).
 *
 *   @UseGuards(JwtAuthGuard, IdempotencyKeyGuard)
 *   @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })
 *   @Post(':id/cobrar')
 *   cobrar(@Headers('idempotency-key') key: string, …) { return this.idem.execute(key, …) }
 *
 * Sin cabecera o con un valor que no es UUID responde 400 antes de llegar al controlador.
 */
@Injectable()
export class IdempotencyKeyGuard implements CanActivate {
  static readonly UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const idempotencyKey = request.headers['idempotency-key'] as string | undefined;

    if (!idempotencyKey || idempotencyKey.trim() === '') {
      throw new HttpException(
        {
          type: tipoError('missing-idempotency-key'),
          title: 'Falta la cabecera Idempotency-Key',
          status: HttpStatus.BAD_REQUEST,
          detail:
            'Las operaciones transaccionales requieren la cabecera Idempotency-Key (UUID v4) ' +
            'para evitar operaciones duplicadas, como cobros dobles.',
          code: 'VALIDATION_FAILED',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!IdempotencyKeyGuard.UUID_REGEX.test(idempotencyKey)) {
      throw new HttpException(
        {
          type: tipoError('invalid-idempotency-key'),
          title: 'Idempotency-Key con formato inválido',
          status: HttpStatus.BAD_REQUEST,
          // No se refleja el valor recibido: evita inyectar texto del cliente en la respuesta y en los logs
          detail: 'La cabecera Idempotency-Key debe ser un UUID v4 válido (p. ej. 3f0c2c1e-8a4b-4c1d-9e2f-5b6a7c8d9e0f).',
          code: 'VALIDATION_FAILED',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    return true;
  }
}

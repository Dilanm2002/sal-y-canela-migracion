import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Valida un identificador `text` del modelo (D9). Los IDs reales de producción tienen prefijo y
 * 3, 4, 6 o 9 dígitos ('ped123', 'emp0012', 'detped000000045') y existe un usu_id con forma
 * de UUID, así que solo se exige [A-Za-z0-9-] de 3 a 64 caracteres.
 *
 *   @Param('id', ParseIdPipe) id: string
 *
 * Para PK uuid (rec_id, catgast_id, asis_id, adel_id, sp_id, desc_id, pago_id, cierre_id,
 * mendia_id) usa `new ParseUUIDPipe({ errorHttpStatusCode: 400 })`.
 */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !/^[A-Za-z0-9-]{3,64}$/.test(value)) {
      throw new BadRequestException('El identificador no tiene un formato válido.');
    }
    return value;
  }
}

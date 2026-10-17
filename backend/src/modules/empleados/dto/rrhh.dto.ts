import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { trim, vacioAUndefined } from '../../../common/utils/transform';
import { EsFecha } from '../../../common/utils/validators';

/** Tope de los montos de RRHH (las columnas son numeric(10,2); el estático no pasa de cientos). */
export const MONTO_MAX_RRHH = 99999.99;

/** ?desde&hasta (obligatorios; `desde <= hasta` se valida en el servicio). */
export class RangoFechasQueryDto {
  @ApiProperty({ example: '2026-10-01' }) @EsFecha()
  desde: string;

  @ApiProperty({ example: '2026-10-31' }) @EsFecha()
  hasta: string;
}

/** GET /employees/discounts?desde&hasta[&usuId] */
export class DescuentosQueryDto extends RangoFechasQueryDto {
  @ApiPropertyOptional({ example: 'usu000000012' })
  @IsOptional() @Transform(vacioAUndefined)
  @Matches(/^[A-Za-z0-9-]{3,64}$/, { message: 'usuId no tiene un formato válido' })
  usuId?: string;
}

/** POST /employees/:usuId/advances y /pending-balances: `{ monto > 0, motivo? }`. */
export class MovimientoDto {
  @ApiProperty({ example: 20 }) @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(0.01, { message: 'monto debe ser mayor que 0' }) @Max(MONTO_MAX_RRHH, { message: `monto no puede superar ${MONTO_MAX_RRHH}` })
  monto: number;

  @ApiPropertyOptional({ example: 'Adelanto de sueldo' })
  @IsOptional() @Transform(vacioAUndefined) @IsString({ message: 'motivo debe ser texto' }) @MaxLength(200, { message: 'motivo no puede superar 200 caracteres' })
  motivo?: string;
}

/** POST /employees/:usuId/discounts: el motivo es obligatorio (2..200), como en el estático. */
export class DescuentoDto {
  @ApiProperty({ example: 3.5 }) @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(0.01, { message: 'monto debe ser mayor que 0' }) @Max(MONTO_MAX_RRHH, { message: `monto no puede superar ${MONTO_MAX_RRHH}` })
  monto: number;

  @ApiProperty({ example: 'Rompió 2 vasos' })
  @Transform(trim) @IsString({ message: 'motivo es obligatorio' })
  @Length(2, 200, { message: 'motivo debe tener entre 2 y 200 caracteres' })
  motivo: string;
}

/** Monto del pago de nómina: número ≥ 0 con hasta 2 decimales. */
const MontoPago = (campo: string) =>
  applyDecorators(
    Type(() => Number),
    IsNumber({ maxDecimalPlaces: 2 }, { message: `${campo} debe ser un número con hasta 2 decimales` }),
    Min(0, { message: `${campo} no puede ser negativo` }),
    Max(MONTO_MAX_RRHH, { message: `${campo} no puede superar ${MONTO_MAX_RRHH}` }),
  );

/** POST /employees/:usuId/payroll (03 §17.9). `registradoPor` lo pone el servidor. */
export class PagoNominaDto {
  @ApiProperty({ example: '2026-10-05' }) @EsFecha()
  desde: string;

  @ApiProperty({ example: '2026-10-11' }) @EsFecha()
  hasta: string;

  @ApiProperty({ example: 6 }) @Type(() => Number)
  @IsInt({ message: 'dias debe ser un número entero' }) @Min(0, { message: 'dias no puede ser negativo' }) @Max(366, { message: 'dias no puede superar 366' })
  dias: number;

  @ApiProperty({ example: 150 }) @MontoPago('subtotal')
  subtotal: number;

  @ApiProperty({ example: 5 }) @MontoPago('descuentos')
  descuentos: number;

  @ApiProperty({ example: 20 }) @MontoPago('adelanto')
  adelanto: number;

  @ApiProperty({ example: 0 }) @MontoPago('saldoAnterior')
  saldoAnterior: number;

  @ApiProperty({ example: 125 }) @MontoPago('montoEntregado')
  montoEntregado: number;

  /** Con qué se pagó: queda en el gasto «Pago empleados» que se registra junto con el pago. */
  @ApiPropertyOptional({ enum: ['efectivo', 'transferencia'], default: 'efectivo' })
  @IsOptional()
  @IsIn(['efectivo', 'transferencia'], { message: 'metodoPago debe ser efectivo o transferencia' })
  metodoPago?: 'efectivo' | 'transferencia';
}

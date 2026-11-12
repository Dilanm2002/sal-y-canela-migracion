import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { lower, trim, vacioAUndefined } from '../../../common/utils/transform';
import { EsEmail, EsFecha } from '../../../common/utils/validators';

const RE_ID = /^[A-Za-z0-9-]{3,64}$/;
/** Tope de un cobro en caja (`_CC_MAX` del estático). */
export const MONTO_MAX = 5000;

// ── Consultas ────────────────────────────────────────────────────────────────

/** `?fecha=YYYY-MM-DD` (por defecto hoy en Ecuador). */
export class FechaQueryDto {
  @ApiPropertyOptional({ example: '2026-10-13' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @EsFecha()
  fecha?: string;
}

// ── Flags del mesero / cocina ────────────────────────────────────────────────

export class PrioridadDto {
  @ApiProperty()
  @IsBoolean({ message: 'prioridad debe ser verdadero o falso' })
  prioridad: boolean;
}

export class DespachadoDto {
  @ApiProperty()
  @IsBoolean({ message: 'despachado debe ser verdadero o falso' })
  despachado: boolean;
}

export class SopasDto {
  @ApiProperty({ example: 3, description: 'Cuántas sopas del pedido ya salieron (0 para deshacer)' })
  @Type(() => Number)
  @IsInt({ message: 'despachadas debe ser un número entero' })
  @Min(0, { message: 'despachadas no puede ser negativo' })
  @Max(999, { message: 'despachadas no puede superar 999' })
  despachadas: number;
}

export class CambiarMesaDto {
  @ApiProperty({ example: 4 })
  @Type(() => Number)
  @IsInt({ message: 'numero debe ser un número entero' })
  @Min(1, { message: 'numero debe ser al menos 1' })
  @Max(999, { message: 'numero no puede superar 999' })
  numero: number;
}

export const ESTADOS_EDITABLES = ['pendiente', 'en_proceso'] as const;
export class CambiarEstadoDto {
  @ApiProperty({ enum: ESTADOS_EDITABLES })
  @IsIn(ESTADOS_EDITABLES, { message: 'estado debe ser pendiente o en_proceso' })
  estado: (typeof ESTADOS_EDITABLES)[number];
}

// ── Cobro ────────────────────────────────────────────────────────────────────

export class PagoDto {
  @ApiProperty({ example: 'met001' })
  @IsString({ message: 'metodo_id debe ser texto' })
  @Matches(RE_ID, { message: 'metodo_id no tiene un formato válido' })
  metodo_id: string;

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(0.01, { message: 'monto debe ser al menos 0.01' })
  @Max(MONTO_MAX, { message: `monto no puede superar ${MONTO_MAX}` })
  monto: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'cambio debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'cambio no puede ser negativo' })
  @Max(MONTO_MAX, { message: `cambio no puede superar ${MONTO_MAX}` })
  cambio?: number;
}

/** POST /pedidos/:id/cobrar (03 §5.3): pago simple (metodoId/monto/cambio) o mixto (`pagos[]`). */
export class CobrarDto {
  @ApiPropertyOptional({ example: 'met001', description: 'Pago simple (por defecto met001 Efectivo)' })
  @IsOptional()
  @IsString({ message: 'metodoId debe ser texto' })
  @Matches(RE_ID, { message: 'metodoId no tiene un formato válido' })
  metodoId?: string;

  @ApiPropertyOptional({ example: 20, description: 'Monto recibido (por defecto el total del pedido)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'monto no puede ser negativo' })
  @Max(MONTO_MAX, { message: `monto no puede superar ${MONTO_MAX}` })
  monto?: number;

  @ApiPropertyOptional({ example: 2.5 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'cambio debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'cambio no puede ser negativo' })
  @Max(MONTO_MAX, { message: `cambio no puede superar ${MONTO_MAX}` })
  cambio?: number;

  @ApiPropertyOptional({ description: 'Correo para la Nota de Venta (se guarda en facturas.fact_email)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value))
  @EsEmail()
  email?: string;

  @ApiPropertyOptional({ type: [PagoDto], description: 'Pago mixto: la suma neta (monto − cambio) debe igualar el total' })
  @IsOptional()
  @IsArray({ message: 'pagos debe ser una lista' })
  @ArrayMaxSize(5, { message: 'pagos admite como máximo 5 formas de pago' })
  @ValidateNested({ each: true })
  @Type(() => PagoDto)
  pagos?: PagoDto[];
}

// ── Dividir / anular ─────────────────────────────────────────────────────────

export class ItemDivisionDto {
  @ApiProperty({ example: 'detped000000045' })
  @IsString({ message: 'detpedId debe ser texto' })
  @Matches(RE_ID, { message: 'detpedId no tiene un formato válido' })
  detpedId: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt({ message: 'cantidad debe ser un número entero' })
  @Min(1, { message: 'cantidad debe ser al menos 1' })
  @Max(99, { message: 'cantidad no puede superar 99' })
  cantidad: number;
}

export class DividirDto {
  @ApiProperty({ type: [ItemDivisionDto] })
  @IsArray({ message: 'items debe ser una lista' })
  @ArrayMinSize(1, { message: 'items: indica al menos una línea para separar.' })
  @ArrayMaxSize(60, { message: 'items admite como máximo 60 líneas' })
  @ValidateNested({ each: true })
  @Type(() => ItemDivisionDto)
  items: ItemDivisionDto[];
}

export class AnularDto {
  @ApiPropertyOptional({ example: 'El cliente se retiró' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'motivo debe ser texto' })
  @MaxLength(200, { message: 'motivo no puede superar 200 caracteres' })
  motivo?: string;
}

// ── Nota de venta por correo ─────────────────────────────────────────────────

export class EmailReceiptDto {
  @ApiProperty({ example: 'cliente@correo.com' })
  @Transform(lower)
  @EsEmail()
  email: string;

  @ApiProperty({ description: 'HTML de la Nota de Venta (lo arma el frontend), hasta 200 000 caracteres' })
  @IsString({ message: 'html debe ser texto' })
  @MinLength(1, { message: 'html: faltan email o contenido.' })
  @MaxLength(200_000, { message: 'html no puede superar 200000 caracteres' })
  html: string;

  @ApiPropertyOptional({ example: 'NV-000123' })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'numNota debe ser texto' })
  @MaxLength(40, { message: 'numNota no puede superar 40 caracteres' })
  numNota?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { trim, vacioAUndefined } from '../../../common/utils/transform';
import { EsFecha } from '../../../common/utils/validators';
import { CIERRE_MAX, GASTO_MAX, GASTO_MIN, METODOS_GASTO, MetodoGasto, NOTAS_MAX } from '../caja.reglas';

/** 'HH:MM' o 'HH:MM:SS' (24 h). */
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export class CrearGastoDto {
  @ApiProperty({ example: 'Compra de gas' })
  @Transform(trim) @IsString({ message: 'descripcion es obligatoria' })
  @Length(1, 200, { message: 'descripcion es obligatoria (máximo 200 caracteres)' })
  // Texto real: al menos 3 letras y sin series largas de números (p. ej. «12312313123»)
  @Matches(/^(?:[^\p{L}]*\p{L}){3}/u,{ message: 'descripcion debe tener al menos 3 letras (ej. «Compra de gas»)' })
  @Matches(/^(?!.*\d{7})/u,{ message: 'descripcion no puede tener más de 6 números seguidos' })
  descripcion: string;

  @ApiProperty({ example: 12.5, minimum: GASTO_MIN, maximum: GASTO_MAX })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }, { message: 'monto debe ser un número con hasta 2 decimales' })
  @Min(GASTO_MIN, { message: `monto debe ser al menos ${GASTO_MIN}` })
  @Max(GASTO_MAX, { message: `monto no puede superar ${GASTO_MAX}` })
  monto: number;

  @ApiPropertyOptional({ example: '2026-10-13', description: 'Por defecto, hoy en Ecuador. No puede ser futura.' })
  @IsOptional() @Transform(vacioAUndefined) @EsFecha()
  fecha?: string;

  @ApiPropertyOptional({ example: '14:30', description: 'HH:MM o HH:MM:SS. Por defecto, la hora actual en Ecuador.' })
  @IsOptional() @Transform(vacioAUndefined) @IsString({ message: 'hora debe tener formato HH:MM' })
  @Matches(RE_HORA, { message: 'hora debe tener formato HH:MM' })
  hora?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'catgast_id de categorias_gasto' })
  @IsOptional() @Transform(vacioAUndefined) @IsUUID('all', { message: 'categoriaId debe ser un identificador válido' })
  categoriaId?: string;

  @ApiPropertyOptional({ enum: METODOS_GASTO, default: 'efectivo' })
  @IsOptional() @Transform(vacioAUndefined)
  @IsIn(METODOS_GASTO as unknown as string[], { message: 'metodoPago debe ser efectivo, transferencia o externo' })
  metodoPago?: MetodoGasto;
}

export class RangoGastosQueryDto {
  @ApiPropertyOptional({ example: '2026-09-13', description: 'Por defecto, 30 días antes de `hasta`' })
  @IsOptional() @Transform(vacioAUndefined) @EsFecha()
  desde?: string;

  @ApiPropertyOptional({ example: '2026-10-13', description: 'Por defecto, hoy en Ecuador' })
  @IsOptional() @Transform(vacioAUndefined) @EsFecha()
  hasta?: string;
}

export class CrearCategoriaGastoDto {
  @ApiProperty({ example: 'Mantenimiento' })
  @Transform(trim) @IsString({ message: 'nombre es obligatorio' })
  @Length(2, 60, { message: 'nombre debe tener entre 2 y 60 caracteres' })
  nombre: string;
}

export class FechaQueryDto {
  @ApiPropertyOptional({ example: '2026-10-13', description: 'Por defecto, hoy en Ecuador' })
  @IsOptional() @Transform(vacioAUndefined) @EsFecha()
  fecha?: string;
}

export class CerrarCajaDto {
  @ApiProperty({ example: '2026-10-13' })
  @EsFecha()
  fecha: string;

  @ApiProperty({ example: 50, minimum: 0, maximum: CIERRE_MAX })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }, { message: 'fondoInicial debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'fondoInicial no puede ser negativo' })
  @Max(CIERRE_MAX, { message: `fondoInicial no puede superar ${CIERRE_MAX}` })
  fondoInicial: number;

  @ApiProperty({ example: 230.75, minimum: 0, maximum: CIERRE_MAX })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }, { message: 'efectivoContado debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'efectivoContado no puede ser negativo' })
  @Max(CIERRE_MAX, { message: `efectivoContado no puede superar ${CIERRE_MAX}` })
  efectivoContado: number;

  @ApiPropertyOptional({ maxLength: NOTAS_MAX })
  @IsOptional() @Transform(vacioAUndefined) @IsString({ message: 'notas debe ser texto' })
  @MaxLength(NOTAS_MAX, { message: `notas no puede superar ${NOTAS_MAX} caracteres` })
  notas?: string;
}

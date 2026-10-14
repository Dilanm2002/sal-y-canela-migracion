import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { vacioAUndefined } from '../../../common/utils/transform';
import { EsFecha } from '../../../common/utils/validators';

/** `?desde&hasta` (YYYY-MM-DD). Si faltan, cada ruta aplica su rango por defecto con hoyEc(). */
export class RangoQueryDto {
  @ApiPropertyOptional({ example: '2026-10-01', description: 'Fecha inicial (AAAA-MM-DD)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @EsFecha()
  desde?: string;

  @ApiPropertyOptional({ example: '2026-10-13', description: 'Fecha final (AAAA-MM-DD)' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @EsFecha()
  hasta?: string;
}

/** `?fecha=` (YYYY-MM-DD); por defecto hoy en Ecuador. */
export class FechaQueryDto {
  @ApiPropertyOptional({ example: '2026-10-13', description: 'Día a consultar (AAAA-MM-DD); por defecto hoy' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @EsFecha()
  fecha?: string;
}

export const PERIODOS = ['hoy', 'semana', 'mes', 'rango'] as const;
export type Periodo = (typeof PERIODOS)[number];

/** Export a Excel: rango + pestaña de origen (solo cambia etiquetas y nombre del archivo). */
export class ExportQueryDto extends RangoQueryDto {
  @ApiPropertyOptional({ enum: PERIODOS, description: 'Pestaña de Reportes que genera el archivo' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsIn(PERIODOS as unknown as string[], { message: 'periodo debe ser hoy, semana, mes o rango' })
  periodo?: Periodo;
}

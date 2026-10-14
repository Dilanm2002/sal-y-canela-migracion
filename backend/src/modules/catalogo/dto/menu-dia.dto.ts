import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { trim } from '../../../common/utils/transform';
import { EsFecha } from '../../../common/utils/validators';

/** GET /menu-dia: `?fecha=` (una fila o null) o `?desde&hasta` (lista). Sin nada → hoy en Ecuador. */
export class MenuDiaQueryDto {
  @ApiPropertyOptional({ example: '2026-10-13' }) @IsOptional() @EsFecha()
  fecha?: string;

  @ApiPropertyOptional({ example: '2026-10-01' }) @IsOptional() @EsFecha()
  desde?: string;

  @ApiPropertyOptional({ example: '2026-10-31' }) @IsOptional() @EsFecha()
  hasta?: string;
}

const MAX = 80;

/** PUT /menu-dia (03 §17.6): texto libre por campo; el servidor lo enlaza al plato si coincide. */
export class GuardarMenuDiaDto {
  @ApiProperty({ example: '2026-10-13' }) @EsFecha()
  fecha: string;

  @ApiPropertyOptional({ example: 'Sopa de quinua', nullable: true })
  @IsOptional() @Transform(trim) @IsString({ message: 'sopa debe ser texto' }) @MaxLength(MAX, { message: `sopa no puede superar ${MAX} caracteres` })
  sopa?: string | null;

  @ApiPropertyOptional({ example: 'Seco de pollo', nullable: true })
  @IsOptional() @Transform(trim) @IsString({ message: 'platoFuerte debe ser texto' }) @MaxLength(MAX, { message: `platoFuerte no puede superar ${MAX} caracteres` })
  platoFuerte?: string | null;

  @ApiPropertyOptional({ example: 'Ensalada fresca', nullable: true })
  @IsOptional() @Transform(trim) @IsString({ message: 'ensalada debe ser texto' }) @MaxLength(MAX, { message: `ensalada no puede superar ${MAX} caracteres` })
  ensalada?: string | null;

  @ApiPropertyOptional({ example: 'Jugo de mora', nullable: true })
  @IsOptional() @Transform(trim) @IsString({ message: 'jugo debe ser texto' }) @MaxLength(MAX, { message: `jugo no puede superar ${MAX} caracteres` })
  jugo?: string | null;
}

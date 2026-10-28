import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { trim, vacioAUndefined } from '../../../common/utils/transform';
import { EsEmail, EsFecha, EsTelefonoEc, MSG_PASSWORD_SEGURA, NoEsPasswordComun, PASSWORD_MIN, RE_PASSWORD_SEGURA } from '../../../common/utils/validators';
import { ROLES_EMPLEADO } from '../reglas/reglas-empleado';

const MSG_PASSWORD = `password debe tener al menos ${PASSWORD_MIN} caracteres`;
const MSG_ROLES = `roles debe contener solo: ${ROLES_EMPLEADO.join(', ')}`;

/** POST /employees (03 §8.2 + §17.2). Los roles van por nombre, no por rol_id. */
export class CrearEmpleadoDto {
  @ApiProperty({ example: 'maria01' })
  @Transform(trim) @IsString({ message: 'usuario es obligatorio' })
  @Length(3, 50, { message: 'usuario debe tener entre 3 y 50 caracteres' })
  @Matches(/^[^\s@]+$/, { message: 'usuario no puede tener espacios ni @' })
  usuario: string;

  @ApiProperty({ example: '******' })
  @IsString({ message: MSG_PASSWORD }) @MinLength(PASSWORD_MIN, { message: MSG_PASSWORD }) @MaxLength(200, { message: 'password no puede superar 200 caracteres' })
  @Matches(RE_PASSWORD_SEGURA, { message: `password ${MSG_PASSWORD_SEGURA}` }) @NoEsPasswordComun()
  password: string;

  @ApiProperty({ example: 'María' })
  @Transform(trim) @IsString({ message: 'nombre es obligatorio' })
  @Length(2, 80, { message: 'nombre debe tener entre 2 y 80 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 'Pérez' })
  @IsOptional() @Transform(vacioAUndefined) @IsString({ message: 'apellido debe ser texto' }) @MaxLength(80, { message: 'apellido no puede superar 80 caracteres' })
  apellido?: string;

  @ApiPropertyOptional({ example: 'maria@gmail.com' })
  @IsOptional() @Transform(vacioAUndefined) @EsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '0991234567' })
  @IsOptional() @Transform(vacioAUndefined) @EsTelefonoEc()
  telefono?: string;

  @ApiPropertyOptional({ enum: ROLES_EMPLEADO, isArray: true, example: ['mesero'], description: 'Vacío → cajero. cocinero es exclusivo.' })
  @IsOptional() @IsArray({ message: 'roles debe ser una lista' }) @ArrayMaxSize(4, { message: 'roles admite como máximo 4 elementos' })
  @IsIn([...ROLES_EMPLEADO], { each: true, message: MSG_ROLES })
  roles?: string[];

  @ApiPropertyOptional({ example: 'Mesera' })
  @IsOptional() @Transform(trim) @IsString({ message: 'cargo debe ser texto' }) @MaxLength(60, { message: 'cargo no puede superar 60 caracteres' })
  cargo?: string;

  @ApiPropertyOptional({ example: '2026-10-01' })
  @IsOptional() @Transform(vacioAUndefined) @EsFecha()
  fechaIngreso?: string;

  @ApiPropertyOptional()
  @IsOptional() @Transform(trim) @IsString({ message: 'observaciones debe ser texto' }) @MaxLength(500, { message: 'observaciones no puede superar 500 caracteres' })
  observaciones?: string;

  @ApiPropertyOptional({ example: 25, nullable: true, description: 'Pago por día trabajado; null = sin definir' })
  @IsOptional() @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'pagoDia debe ser un número con hasta 2 decimales' })
  @Min(0, { message: 'pagoDia no puede ser negativo' }) @Max(9999.99, { message: 'pagoDia no puede superar 9999.99' })
  pagoDia?: number | null;

  /**
   * true = el usuario ya existe como cuenta del personal SIN ficha de empleado (p. ej. se «borró» con
   * historial): se reactiva esa misma cuenta (conserva sus pedidos) con los datos y la contraseña nuevos.
   */
  @ApiPropertyOptional({ default: false })
  @IsOptional() @IsBoolean({ message: 'reactivar debe ser true o false' })
  reactivar?: boolean;
}

/**
 * PATCH /employees/:id (emp_id). Parcial; `activo=false` desactiva la cuenta y revoca sus sesiones.
 * Se edita todo lo que se ingresó al crearlo (también usuario, correo, teléfono y fecha de ingreso);
 * `email` / `telefono` en null los borran. La contraseña va por POST /employees/:id/password.
 */
export class ActualizarEmpleadoDto extends PartialType(OmitType(CrearEmpleadoDto, ['reactivar', 'password'] as const)) {
  @ApiPropertyOptional({ example: true })
  @IsOptional() @IsBoolean({ message: 'activo debe ser verdadero o falso' })
  activo?: boolean;
}

/** POST /employees/:id/password: el administrador le pone una contraseña nueva (si la olvidó). */
export class RestablecerPasswordDto {
  @ApiProperty({ example: 'Choclo7341' })
  @IsString({ message: MSG_PASSWORD }) @MinLength(PASSWORD_MIN, { message: MSG_PASSWORD }) @MaxLength(200, { message: 'password no puede superar 200 caracteres' })
  @Matches(RE_PASSWORD_SEGURA, { message: `password ${MSG_PASSWORD_SEGURA}` }) @NoEsPasswordComun()
  password: string;
}

/** PATCH /customers/:usuId/estado */
export class EstadoClienteDto {
  @ApiProperty({ example: false })
  @IsBoolean({ message: 'activo debe ser verdadero o falso' })
  activo: boolean;
}

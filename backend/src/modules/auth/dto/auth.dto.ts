import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { Rol } from '../../../common/auth/scopes';
import { trim, vacioAUndefined } from '../../../common/utils/transform';
import { EsEmail, EsTelefonoEc, MSG_PASSWORD_SEGURA, NoEsPasswordComun, PASSWORD_MIN, RE_PASSWORD_SEGURA } from '../../../common/utils/validators';

export { PASSWORD_MIN };
const MSG_PASSWORD = `password debe tener al menos ${PASSWORD_MIN} caracteres`;
const MSG_NUEVA = `nueva debe tener al menos ${PASSWORD_MIN} caracteres`;

export class LoginDto {
  @ApiProperty({ example: 'juan123', description: 'Usuario o correo' })
  @Transform(trim) @IsString({ message: 'usuario es obligatorio' })
  @Length(1, 120, { message: 'usuario es obligatorio' })
  usuario: string;

  @ApiProperty({ example: '******' })
  @IsString({ message: 'password es obligatoria' }) @Length(1, 200, { message: 'password es obligatoria' })
  password: string;
}

export class RegisterDto {
  /** Opcional: el cliente entra con su correo. Si no se envía, se genera uno interno a partir del correo. */
  @ApiPropertyOptional({ example: 'juan123' })
  @IsOptional() @Transform(vacioAUndefined) @Transform(trim) @IsString({ message: 'usuario debe ser texto' })
  @Length(3, 50, { message: 'usuario debe tener entre 3 y 50 caracteres' })
  @Matches(/^[^@]+$/, { message: 'usuario no puede contener @ (para el correo usa el campo email)' })
  usuario?: string;

  @ApiProperty({ example: 'Juan' })
  @Transform(trim) @IsString({ message: 'nombre es obligatorio' })
  @Length(2, 80, { message: 'nombre debe tener entre 2 y 80 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 'Pérez' })
  @IsOptional() @Transform(vacioAUndefined) @Transform(trim) @IsString() @MaxLength(80, { message: 'apellido no puede superar 80 caracteres' })
  apellido?: string;

  // Correo y teléfono son obligatorios al registrarse: así el restaurante puede enviar la nota de venta y contactar al cliente
  @ApiProperty({ example: 'juan@gmail.com' })
  @Transform(trim) @EsEmail()
  email: string;

  @ApiProperty({ example: '0991234567' })
  @Transform(trim) @EsTelefonoEc()
  telefono: string;

  @ApiProperty({ example: 'Quinoa7mesa' })
  @IsString({ message: MSG_PASSWORD }) @MinLength(PASSWORD_MIN, { message: MSG_PASSWORD }) @MaxLength(200, { message: 'password no puede superar 200 caracteres' })
  @Matches(RE_PASSWORD_SEGURA, { message: `password ${MSG_PASSWORD_SEGURA}` }) @NoEsPasswordComun()
  password: string;
}

export class GoogleDto {
  @ApiProperty({ description: 'access_token de Supabase Auth' })
  @IsString({ message: 'access_token es obligatorio' }) @Length(10, 4000, { message: 'access_token no es válido' })
  access_token: string;
}

export class SwitchRoleDto {
  @ApiProperty({ enum: Rol })
  @IsIn(Object.values(Rol), { message: 'rol no es válido' })
  rol: Rol;
}

export class ChangePasswordDto {
  @ApiProperty() @IsString({ message: 'actual es obligatoria' }) @Length(1, 200, { message: 'actual es obligatoria' })
  actual: string;

  @ApiProperty() @IsString({ message: MSG_NUEVA }) @MinLength(PASSWORD_MIN, { message: MSG_NUEVA }) @MaxLength(200, { message: 'nueva no puede superar 200 caracteres' })
  @Matches(RE_PASSWORD_SEGURA, { message: `nueva ${MSG_PASSWORD_SEGURA}` }) @NoEsPasswordComun()
  nueva: string;
}

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { Public, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { SCOPES } from '../../common/auth/scopes';
import { DbService } from '../../common/db/db.service';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { lower, trim, vacioAUndefined } from '../../common/utils/transform';
import { EsEmail, EsTelefonoEc, RE_NOMBRE_CONTACTO } from '../../common/utils/validators';

/**
 * Módulo pequeño (todo en un archivo): formulario de contacto del sitio público (03 §9).
 * Validaciones = regex literales de migracion/server (mensajes.service.ts) vía validators.ts.
 */

// ─── DTO ──────────────────────────────────────────────────────────────────

export const MSG_NOMBRE_CONTACTO = 'nombre inválido: usa solo letras, espacios, apóstrofes o guiones (2 a 60 caracteres)';
export const MSG_MENSAJE = 'mensaje debe tener entre 10 y 500 caracteres';
export const MSG_ANTI_SPAM = 'Ya enviaste un mensaje hace poco. Intenta más tarde.';

export class CrearMensajeDto {
  @ApiProperty({ example: 'María José' })
  @Transform(trim)
  @IsString({ message: MSG_NOMBRE_CONTACTO })
  @Matches(RE_NOMBRE_CONTACTO, { message: MSG_NOMBRE_CONTACTO })
  nombre: string;

  @ApiProperty({ example: 'maria@gmail.com' })
  @Transform(lower)
  @EsEmail()
  email: string;

  @ApiPropertyOptional({ example: '0991234567', description: 'Celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @EsTelefonoEc()
  telefono?: string;

  @ApiProperty({ example: 'Quisiera reservar una mesa para 8 personas el sábado.' })
  @Transform(trim)
  @IsString({ message: MSG_MENSAJE })
  @Length(10, 500, { message: MSG_MENSAJE })
  mensaje: string;
}

// ─── Service ──────────────────────────────────────────────────────────────

export interface MensajeFila {
  mens_id: string;
  mens_nombre: string;
  mens_email: string;
  mens_telefono: string | null;
  mens_mensaje: string;
  mens_leido: boolean;
  mens_enviado_en: Date;
}

@Injectable()
export class MensajesService {
  constructor(private readonly db: DbService) {}

  /** Público. Anti-spam: un mensaje por correo cada 5 minutos (429). */
  async enviar(dto: CrearMensajeDto): Promise<{ mens_id: string }> {
    const reciente = await this.db.one(
      `SELECT 1 FROM mensajes WHERE mens_email = lower($1) AND mens_enviado_en > now() - interval '5 minutes'`,
      [dto.email],
    );
    if (reciente) throw new HttpException(MSG_ANTI_SPAM, HttpStatus.TOO_MANY_REQUESTS);

    const fila = await this.db.one<{ mens_id: string }>(
      'INSERT INTO mensajes (mens_nombre, mens_email, mens_telefono, mens_mensaje) VALUES ($1,$2,$3,$4) RETURNING mens_id',
      [dto.nombre, dto.email.toLowerCase(), dto.telefono ?? null, dto.mensaje],
    );
    return { mens_id: fila!.mens_id };
  }

  listar(): Promise<MensajeFila[]> {
    return this.db.query<MensajeFila>(
      'SELECT mens_id, mens_nombre, mens_email, mens_telefono, mens_mensaje, mens_leido, mens_enviado_en FROM mensajes ORDER BY mens_enviado_en DESC',
    );
  }

  async marcarLeido(mensId: string): Promise<void> {
    const n = await this.db.exec('UPDATE mensajes SET mens_leido = true WHERE mens_id = $1', [mensId]);
    if (!n) throw new NotFoundException('Mensaje no encontrado.');
  }

  async contarNoLeidos(): Promise<number> {
    const r = await this.db.one<{ n: number }>('SELECT count(*)::int AS n FROM mensajes WHERE mens_leido = false');
    return Number(r?.n ?? 0);
  }
}

// ─── Controller ───────────────────────────────────────────────────────────

@ApiTags('Mensajes')
@UseGuards(JwtAuthGuard)
@Controller('messages')
export class MensajesController {
  constructor(private readonly service: MensajesService) {}

  @Post()
  @Public()
  @Throttle({ default: { limit: 5, ttl: 600_000 } })
  @ApiOperation({ summary: 'Enviar un mensaje desde el formulario de contacto (público, 5 cada 10 min)' })
  enviar(@Body() dto: CrearMensajeDto) {
    return this.service.enviar(dto);
  }

  @Get('unread-count')
  @Scopes(SCOPES.MENSAJES_LEER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cantidad de mensajes sin leer' })
  async noLeidos() {
    return { count: await this.service.contarNoLeidos() };
  }

  @Get()
  @Scopes(SCOPES.MENSAJES_LEER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar los mensajes de contacto (más recientes primero)' })
  listar() {
    return this.service.listar();
  }

  @Patch(':id/read')
  @Scopes(SCOPES.MENSAJES_LEER)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marcar un mensaje como leído' })
  async marcarLeido(@Param('id', ParseIdPipe) id: string) {
    await this.service.marcarLeido(id);
  }
}

@Module({ controllers: [MensajesController], providers: [MensajesService] })
export class MensajesModule {}

import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Injectable, Logger, Module, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUrl, Length, Matches, MaxLength } from 'class-validator';
import * as webpush from 'web-push';
import { CurrentUser, Public, ScopesAny } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { DbService } from '../../common/db/db.service';
import { trim, vacioAUndefined } from '../../common/utils/transform';
import { RealtimeService } from '../realtime/realtime.service';

/**
 * Push del llamado al mesero (03 §11) + clave VAPID pública (17.2 NUEVO).
 * Reemplaza la Edge Function `enviar-llamado-mesero`. Dos canales independientes:
 * el aviso en vivo por WebSocket (`waiter:called`) SIEMPRE sale; el Web Push es best-effort.
 */

// ─── DTO ──────────────────────────────────────────────────────────────────

export class SuscripcionPushDto {
  @ApiProperty({ example: 'https://fcm.googleapis.com/fcm/send/abc…' })
  @Transform(trim)
  @IsString({ message: 'endpoint es obligatorio' })
  @MaxLength(1000, { message: 'endpoint no puede superar 1000 caracteres' })
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: false }, { message: 'endpoint debe ser una URL https' })
  endpoint: string;

  @ApiProperty({ description: 'Clave pública del navegador (base64url)' })
  @Transform(trim)
  @IsString({ message: 'p256dh es obligatorio' })
  @Length(1, 200, { message: 'p256dh debe tener entre 1 y 200 caracteres' })
  p256dh: string;

  @ApiProperty({ description: 'Secreto de autenticación (base64url)' })
  @Transform(trim)
  @IsString({ message: 'auth es obligatorio' })
  @Length(1, 200, { message: 'auth debe tener entre 1 y 200 caracteres' })
  auth: string;
}

export class LlamarMeseroDto {
  @ApiPropertyOptional({ example: 'usu000000012', description: 'usu_id del mesero; sin él se llama a todos' })
  @IsOptional()
  @Transform(vacioAUndefined)
  @IsString({ message: 'meseroId debe ser texto' })
  @Matches(/^[A-Za-z0-9-]{3,64}$/, { message: 'meseroId no tiene un formato válido' })
  meseroId?: string;
}

// ─── Service ──────────────────────────────────────────────────────────────

interface SuscripcionFila {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface ResultadoLlamado {
  ok: true;
  enviados: number;
  vencidos: number;
  push?: 'no configurado';
}

/** Payload que consume el Service Worker del frontend: no cambiar las claves. */
export const PAYLOAD_LLAMADO = JSON.stringify({ title: '🔔 Caja te está llamando', body: 'Acércate al despacho' });

/**
 * Servicios push de los navegadores (Chrome/Edge/Android, Firefox, Safari, Windows). Solo se guardan
 * suscripciones hacia ellos: si no, el servidor mandaría peticiones a cualquier dirección (SSRF).
 */
const HOSTS_PUSH = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export const esEndpointPush = (endpoint: string): boolean => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && HOSTS_PUSH.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
};

/** Códigos con los que el servicio push dice que la suscripción ya no existe. */
export const esSuscripcionVencida = (e: unknown): boolean => {
  const status = (e as { statusCode?: number } | null)?.statusCode;
  return status === 404 || status === 410;
};

@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  private vapidConfigurado = false;

  constructor(private readonly db: DbService, private readonly rt: RealtimeService) {}

  private asegurarVapid() {
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    if (!pub || !priv) throw new Error('VAPID no configurado en el servidor.');
    if (!this.vapidConfigurado) {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:soporte@salycanela.lat', pub, priv);
      this.vapidConfigurado = true;
    }
  }

  clavePublica(): { key: string | null } {
    return { key: process.env.VAPID_PUBLIC_KEY || null };
  }

  async registrarSuscripcion(usuId: string, sub: SuscripcionPushDto): Promise<void> {
    if (!esEndpointPush(sub.endpoint)) throw new BadRequestException('endpoint no es de un servicio de notificaciones del navegador.');
    await this.db.exec(
      `INSERT INTO push_subscripciones (usu_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
       ON CONFLICT (endpoint) DO UPDATE SET usu_id = EXCLUDED.usu_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [usuId, sub.endpoint, sub.p256dh, sub.auth],
    );
  }

  /** Aviso a los dispositivos de una persona; sin push configurado no hace nada (best-effort). */
  async aUsuario(usuId: string, titulo: string, cuerpo: string): Promise<void> {
    try {
      this.asegurarVapid();
    } catch {
      return;
    }
    const subs = await this.db.query<SuscripcionFila>('SELECT id, endpoint, p256dh, auth FROM push_subscripciones WHERE usu_id = $1', [usuId]);
    await Promise.all(
      subs.map((s) =>
        webpush
          .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: titulo, body: cuerpo }), { urgency: 'high' })
          .catch((e: Error) => this.logger.warn(`No se pudo enviar el push ${s.id}: ${e.message}`)),
      ),
    );
  }

  /** Llama a un mesero (o a todos si no se indica). */
  async llamarMesero(meseroId?: string): Promise<ResultadoLlamado> {
    if (meseroId) this.rt.aUsuario(meseroId, 'waiter:called', { meseroId });
    else this.rt.difundir('waiter:called', { meseroId: null });

    try {
      this.asegurarVapid();
    } catch {
      return { ok: true, enviados: 0, vencidos: 0, push: 'no configurado' };
    }

    const subs = meseroId
      ? await this.db.query<SuscripcionFila>('SELECT id, endpoint, p256dh, auth FROM push_subscripciones WHERE usu_id = $1', [meseroId])
      // Sin mesero indicado: los dispositivos del personal con la cuenta activa
      : await this.db.query<SuscripcionFila>(
        `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscripciones s JOIN usuarios u ON u.usu_id = s.usu_id
          WHERE u.usu_activo AND EXISTS (SELECT 1 FROM usuario_rol ur JOIN roles r ON r.rol_id = ur.rol_id
                                          WHERE ur.usu_id = s.usu_id AND r.rol_nombre <> 'usuario')`,
      );
    if (!subs.length) return { ok: true, enviados: 0, vencidos: 0 };

    let enviados = 0;
    const vencidos: string[] = [];
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, PAYLOAD_LLAMADO, { urgency: 'high' });
          enviados++;
        } catch (e) {
          if (esSuscripcionVencida(e)) vencidos.push(s.id);
          else this.logger.warn(`No se pudo enviar el push ${s.id}: ${(e as Error).message}`);
        }
      }),
    );

    if (vencidos.length) await this.db.exec('DELETE FROM push_subscripciones WHERE id = ANY($1::uuid[])', [vencidos]);
    return { ok: true, enviados, vencidos: vencidos.length };
  }
}

// ─── Controllers ──────────────────────────────────────────────────────────

@ApiTags('Notificaciones push')
@UseGuards(JwtAuthGuard)
@Controller('push')
export class PushController {
  constructor(private readonly service: PushService) {}

  @Get('vapid-public-key')
  @Public()
  @ApiOperation({ summary: 'Clave pública VAPID para suscribir el navegador (null si push no está configurado)' })
  clave() {
    return this.service.clavePublica();
  }

  @Post('subscribe')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ScopesAny(SCOPES.PEDIDOS_LEER)
  @ApiOperation({ summary: 'Registrar este dispositivo para recibir el llamado (personal)' })
  async suscribir(@Body() dto: SuscripcionPushDto, @CurrentUser() u: AuthUser) {
    await this.service.registrarSuscripcion(u.sub, dto);
    return { ok: true };
  }
}

@ApiTags('Mesas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tables')
export class LlamadoMeseroController {
  constructor(private readonly service: PushService) {}

  @Post('call-waiter')
  @HttpCode(HttpStatus.OK)
  @ScopesAny(SCOPES.CAJA_GESTIONAR, SCOPES.PEDIDOS_GESTIONAR)
  @ApiOperation({ summary: 'Llamar al mesero desde caja o cocina (WebSocket waiter:called + Web Push)' })
  llamar(@Body() dto: LlamarMeseroDto) {
    return this.service.llamarMesero(dto.meseroId);
  }
}

@Module({ controllers: [PushController, LlamadoMeseroController], providers: [PushService], exports: [PushService] })
export class PushModule {}

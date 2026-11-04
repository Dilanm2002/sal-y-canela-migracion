import { Controller, Get, HttpCode, HttpStatus, Injectable, Logger, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser } from '../../common/auth/scopes';
import { DbService } from '../../common/db/db.service';
import { esErrorPg } from '../../common/filters/problem-details.filter';

/**
 * Avisos para una persona (tabla `notificaciones`): quedan guardados, así el empleado los ve aunque
 * no estuviera conectado cuando ocurrió. Hoy los usa la multa por seudónimo.
 */
@Injectable()
export class AvisosService {
  private readonly logger = new Logger('Avisos');

  constructor(private readonly db: DbService) {}

  /** Avisos sin leer de la persona, del más antiguo al más nuevo. */
  async sinLeer(usuId: string) {
    try {
      return await this.db.query(
        `SELECT notif_id, notif_titulo, notif_mensaje, notif_tipo, created_at FROM notificaciones
          WHERE usu_id = $1 AND NOT notif_leida ORDER BY created_at LIMIT 20`,
        [usuId],
      );
    } catch (e) {
      // Una base sin la tabla no debe romper ninguna pantalla: simplemente no hay avisos
      if (esErrorPg(e) && e.code === '42P01') {
        this.logger.warn('La tabla notificaciones no existe en esta base.');
        return [];
      }
      throw e;
    }
  }

  /** Solo sobre los avisos propios: uno ajeno o inexistente no cambia nada. */
  async marcarLeida(usuId: string, id: string): Promise<void> {
    await this.db.exec('UPDATE notificaciones SET notif_leida = true WHERE notif_id = $1 AND usu_id = $2', [id, usuId]);
  }
}

@ApiTags('Avisos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class AvisosController {
  constructor(private readonly service: AvisosService) {}

  @Get('mine')
  @ApiOperation({ summary: 'Mis avisos sin leer' })
  mios(@CurrentUser() u: AuthUser) {
    return this.service.sinLeer(u.sub);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marcar como leído un aviso propio' })
  async leida(@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string, @CurrentUser() u: AuthUser) {
    await this.service.marcarLeida(u.sub, id);
  }
}

@Module({ controllers: [AvisosController], providers: [AvisosService] })
export class AvisosModule {}

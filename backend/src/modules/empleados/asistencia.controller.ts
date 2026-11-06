import { Controller, Get, HttpCode, HttpStatus, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { RangoFechasQueryDto } from './dto/rrhh.dto';
import { RrhhService } from './rrhh.service';

/** Asistencia (03 §8.6 + §17.2). La fecha de hoy es la de Ecuador. */
@ApiTags('Asistencia')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('attendance')
export class AsistenciaController {
  constructor(private readonly service: RrhhService) {}

  /**
   * `{ entrada, salida }` o `null`. Se responde con `res.json` porque Nest envía un cuerpo
   * VACÍO cuando el handler devuelve null, y el frontend espera el JSON `null`.
   */
  @Get('today')
  @Scopes(SCOPES.ASISTENCIA_PROPIA)
  @ApiOperation({ summary: 'Mi asistencia de hoy ({ entrada, salida } o null)' })
  async hoy(@CurrentUser() u: AuthUser, @Res() res: Response) {
    res.json(await this.service.hoy(u.sub));
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @Scopes(SCOPES.ASISTENCIA_PROPIA)
  @ApiOperation({ summary: 'Marcar entrada o salida (la que falte); idempotente cuando el día está completo' })
  marcar(@CurrentUser() u: AuthUser) {
    return this.service.marcar(u.sub);
  }

  @Get('mine')
  @Scopes(SCOPES.ASISTENCIA_PROPIA)
  @ApiOperation({ summary: 'Mi trabajo en un período: días con entrada y salida, multas y descuentos, montos a favor' })
  mio(@CurrentUser() u: AuthUser, @Query() q: RangoFechasQueryDto) {
    return this.service.miResumen(u.sub, q.desde, q.hasta);
  }

  @Get()
  @Scopes(SCOPES.RRHH_GESTIONAR)
  @ApiOperation({ summary: 'Asistencias de todos en un rango de fechas' })
  listar(@Query() q: RangoFechasQueryDto) {
    return this.service.asistencias(q.desde, q.hasta);
  }
}

import { Body, Controller, Get, Header, Headers, HttpCode, HttpStatus, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { IdempotencyKeyGuard } from '../../common/guards/idempotency-key.guard';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { CajaService } from './caja.service';
import { CerrarCajaDto, FechaQueryDto } from './dto/caja.dto';

@ApiTags('Caja')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Scopes(SCOPES.CAJA_GESTIONAR)
@Controller('cash')
export class CashController {
  constructor(
    private readonly caja: CajaService,
    private readonly idem: IdempotencyService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Resumen del día: ventas (sin doble conteo) y gastos por método' })
  resumen(@Query() q: FechaQueryDto) {
    return this.caja.resumenDia(q.fecha);
  }

  @Get('close')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @ApiOperation({ summary: 'Cierre de caja del día (o null si aún no se cerró)' })
  async cierre(@Query() q: FechaQueryDto) {
    // Express envía un cuerpo vacío si el handler devuelve null: se manda el JSON literal `null`
    return (await this.caja.obtenerCierre(q.fecha)) ?? 'null';
  }

  @Post('close')
  @HttpCode(HttpStatus.OK)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })
  @ApiOperation({ summary: 'Cerrar (o volver a cerrar) la caja del día' })
  cerrar(
    @Body() dto: CerrarCajaDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
    @Req() req: Request,
  ) {
    return this.idem.execute(key, 'POST /cash/close', u.sub, dto, () => this.caja.cerrarCaja(u, dto, req.ip));
  }
}

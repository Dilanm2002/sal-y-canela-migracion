import { Body, Controller, Get, Header, Headers, HttpCode, HttpStatus, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES, diaPermitido, esAdmin } from '../../common/auth/scopes';
import { IdempotencyKeyGuard } from '../../common/guards/idempotency-key.guard';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { hoyEc } from '../../common/utils/fechas';
import { CajaService } from './caja.service';
import { CerrarCajaDto, FechaQueryDto } from './dto/caja.dto';

/**
 * El cajero opera la caja pero no ve las ventas del negocio: el resumen le llega sin `ventas` y el
 * cierre sin ventas en efectivo, efectivo esperado ni diferencia («cierre a ciegas»: cuenta el
 * efectivo sin conocer lo esperado). Solo el administrador ve el cuadre completo.
 */
const CAMPOS_SOLO_ADMIN = ['cierre_efectivo_ventas', 'cierre_efectivo_esperado', 'cierre_diferencia'];
function cierreParaRol<T extends Record<string, unknown> | null | undefined>(c: T, u: AuthUser): T {
  if (!c || esAdmin(u)) return c;
  const copia = { ...c } as Record<string, unknown>;
  for (const k of CAMPOS_SOLO_ADMIN) delete copia[k];
  return copia as T;
}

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
  async resumen(@Query() q: FechaQueryDto, @CurrentUser() u: AuthUser) {
    const r = await this.caja.resumenDia(diaPermitido(u, q.fecha, hoyEc()));
    return esAdmin(u) ? r : { fecha: r.fecha, gastos: r.gastos };
  }

  @Get('close')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @ApiOperation({ summary: 'Cierre de caja del día (o null si aún no se cerró)' })
  async cierre(@Query() q: FechaQueryDto, @CurrentUser() u: AuthUser) {
    // Express envía un cuerpo vacío si el handler devuelve null: se manda el JSON literal `null`
    // Como en el resumen: el cajero solo ve el cierre de hoy
    return cierreParaRol(await this.caja.obtenerCierre(diaPermitido(u, q.fecha, hoyEc())), u) ?? 'null';
  }

  @Post('close')
  @HttpCode(HttpStatus.OK)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })
  @ApiOperation({ summary: 'Cerrar (o volver a cerrar) la caja del día' })
  async cerrar(
    @Body() dto: CerrarCajaDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
    @Req() req: Request,
  ) {
    const r = await this.idem.execute(key, 'POST /cash/close', u.sub, dto, () => this.caja.cerrarCaja(u, dto, req.ip));
    return cierreParaRol(r as Record<string, unknown> | null, u);
  }
}

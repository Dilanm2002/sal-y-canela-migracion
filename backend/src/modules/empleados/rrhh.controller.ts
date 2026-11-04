import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { IdempotencyKeyGuard } from '../../common/guards/idempotency-key.guard';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { DescuentoDto, DescuentosQueryDto, MovimientoDto, PagoNominaDto, RangoFechasQueryDto } from './dto/rrhh.dto';
import { RrhhService } from './rrhh.service';

/**
 * RRHH: adelantos, saldos pendientes, descuentos y nómina (03 §8.7 y §17.9). Todo exige
 * `rrhh:gestionar`. `:usuId` es el usu_id del empleado. Las rutas estáticas van antes que las
 * de `:usuId` (y ninguna choca con PATCH/DELETE /employees/:id de EmpleadosController).
 */
@ApiTags('RRHH')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Scopes(SCOPES.RRHH_GESTIONAR)
@Controller('employees')
export class RrhhController {
  constructor(private readonly service: RrhhService, private readonly idem: IdempotencyService) {}

  @Get('advances')
  @ApiOperation({ summary: 'Listar adelantos' })
  adelantos() {
    return this.service.adelantos();
  }

  @Get('pending-balances')
  @ApiOperation({ summary: 'Listar saldos pendientes a favor del empleado' })
  saldos() {
    return this.service.saldosPendientes();
  }

  @Get('discounts')
  @ApiOperation({ summary: 'Listar descuentos en un rango (opcional: de un empleado)' })
  descuentos(@Query() q: DescuentosQueryDto) {
    return this.service.descuentos(q.desde, q.hasta, q.usuId);
  }

  @Get('payroll')
  @ApiOperation({ summary: 'Historial de pagos de nómina (por fecha de fin del período)' })
  historial(@Query() q: RangoFechasQueryDto) {
    return this.service.historialNomina(q.desde, q.hasta);
  }

  @Post(':usuId/advances')
  @ApiOperation({ summary: 'Registrar un adelanto' })
  registrarAdelanto(@Param('usuId', ParseIdPipe) usuId: string, @Body() dto: MovimientoDto, @CurrentUser() u: AuthUser) {
    return this.service.registrarAdelanto(usuId, dto, u.sub);
  }

  @Post(':usuId/pending-balances')
  @ApiOperation({ summary: 'Registrar un saldo pendiente a favor del empleado' })
  registrarSaldo(@Param('usuId', ParseIdPipe) usuId: string, @Body() dto: MovimientoDto, @CurrentUser() u: AuthUser) {
    return this.service.registrarSaldoPendiente(usuId, dto, u.sub);
  }

  /** Alias heredado de migracion/server: `:usuId` se ignora (lista de todos) salvo `?usuId=`. */
  @Get(':usuId/discounts')
  @ApiOperation({ summary: 'Alias de GET /employees/discounts (el parámetro de ruta se ignora)', deprecated: true })
  descuentosAlias(@Param('usuId', ParseIdPipe) _usuId: string, @Query() q: DescuentosQueryDto) {
    return this.service.descuentos(q.desde, q.hasta, q.usuId);
  }

  @Post(':usuId/discounts')
  @ApiOperation({ summary: 'Registrar un descuento (motivo obligatorio)' })
  registrarDescuento(@Param('usuId', ParseIdPipe) usuId: string, @Body() dto: DescuentoDto, @CurrentUser() u: AuthUser) {
    return this.service.registrarDescuento(usuId, dto, u.sub);
  }

  @Delete('discounts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Quitar un descuento aún no aplicado (p. ej. una multa equivocada)' })
  async eliminarDescuento(@Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 400 })) id: string) {
    await this.service.eliminarDescuento(id);
  }

  @Get(':usuId/payroll-preview')
  @ApiOperation({ summary: 'Calcular el pago de nómina del período (días, subtotal, descuentos, adelanto, saldo, total)' })
  preview(@Param('usuId', ParseIdPipe) usuId: string, @Query() q: RangoFechasQueryDto) {
    return this.service.previewNomina(usuId, q.desde, q.hasta);
  }

  @Post(':usuId/payroll')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' })
  @ApiOperation({ summary: 'Registrar pago de nómina (marca asistencias/descuentos, aplica adelantos y saldos, crea saldo por pago parcial)' })
  pagar(
    @Param('usuId', ParseIdPipe) usuId: string,
    @Body() dto: PagoNominaDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
  ) {
    return this.idem.execute(key, `POST /employees/${usuId}/payroll`, u.sub, dto, () => this.service.pagarNomina(usuId, dto, u.sub));
  }
}

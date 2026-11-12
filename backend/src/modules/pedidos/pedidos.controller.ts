import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES, diaPermitido } from '../../common/auth/scopes';
import { hoyEc } from '../../common/utils/fechas';
import { IdempotencyKeyGuard } from '../../common/guards/idempotency-key.guard';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import {
  AnularDto,
  CambiarEstadoDto,
  SopasDto,
  CambiarMesaDto,
  CobrarDto,
  DespachadoDto,
  DividirDto,
  EmailReceiptDto,
  FechaQueryDto,
  PrioridadDto,
} from './dto/acciones-pedido.dto';
import { ActualizarItemsDto, CrearPedidoDto } from './dto/crear-pedido.dto';
import { PedidosService } from './pedidos.service';

const IDEMPOTENCY_HEADER = { name: 'Idempotency-Key', required: true, description: 'UUID v4 único por operación' };

/**
 * Pedidos: el núcleo del POS (03 §5 y §17.2–§17.8).
 * Rutas estáticas (activos, mios, cobrados, historial) ANTES de las que llevan `:id`.
 */
@ApiTags('Pedidos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('pedidos')
export class PedidosController {
  constructor(
    private readonly service: PedidosService,
    private readonly idem: IdempotencyService,
  ) {}

  // ── Crear (solo con cuenta: el cliente debe registrarse para pedir) ────────

  @Post()
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @Throttle({ default: { limit: 30, ttl: 300_000 } })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Opcional: UUID v4 para reintentos seguros' })
  @ApiOperation({ summary: 'Crear un pedido (cliente registrado o personal); valida y descuenta stock' })
  crear(
    @Body() dto: CrearPedidoDto,
    @Req() req: Request,
    @CurrentUser() u?: AuthUser,
    @Headers('idempotency-key') key?: string,
  ) {
    if (!key) return this.service.crear(dto, u);
    if (!IdempotencyKeyGuard.UUID_REGEX.test(key)) {
      throw new BadRequestException('La cabecera Idempotency-Key debe ser un UUID v4 válido.');
    }
    return this.idem.execute(key, 'POST /pedidos', u?.sub ?? `invitado:${req.ip}`, dto, () => this.service.crear(dto, u));
  }

  // ── Listados ───────────────────────────────────────────────────────────────

  @Get('activos')
  @Scopes(SCOPES.PEDIDOS_LEER)
  @ApiOperation({ summary: 'Pedidos pendientes y en proceso de hoy (prioritarios primero)' })
  activos() {
    return this.service.activos();
  }

  @Get('mios')
  @ApiOperation({ summary: 'Mis pedidos: pendientes y últimos 50 cobrados' })
  mios(@CurrentUser() u: AuthUser) {
    return this.service.mios(u);
  }

  @Get('cobrados')
  @Scopes(SCOPES.CAJA_GESTIONAR)
  @ApiOperation({ summary: 'Pedidos cobrados de un día, con factura y pagos (por defecto hoy)' })
  cobrados(@Query() q: FechaQueryDto, @CurrentUser() u: AuthUser) {
    return this.service.cobrados(diaPermitido(u, q.fecha, hoyEc()));
  }

  @Get('historial')
  @Scopes(SCOPES.CAJA_GESTIONAR)
  @ApiOperation({ summary: 'Pedidos cobrados y anulados de un día (por defecto hoy)' })
  historial(@Query() q: FechaQueryDto, @CurrentUser() u: AuthUser) {
    return this.service.historial(diaPermitido(u, q.fecha, hoyEc()));
  }

  // ── Edición (mesero, caja, cocina) ─────────────────────────────────────────

  @Put(':id/items')
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Reemplazar las líneas de un pedido pendiente (lista vacía = eliminarlo)' })
  actualizarItems(@Param('id', ParseIdPipe) id: string, @Body() dto: ActualizarItemsDto, @CurrentUser() u: AuthUser) {
    return this.service.actualizarItems(id, dto, u);
  }

  @Patch(':id/prioridad')
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Marcar o quitar la prioridad de un pedido pendiente' })
  prioridad(@Param('id', ParseIdPipe) id: string, @Body() dto: PrioridadDto, @CurrentUser() u: AuthUser) {
    return this.service.prioridad(id, dto.prioridad, u);
  }

  @Patch(':id/despachado')
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Marcar un pedido como despachado (recogido de cocina) o deshacerlo' })
  despachado(@Param('id', ParseIdPipe) id: string, @Body() dto: DespachadoDto, @CurrentUser() u: AuthUser) {
    return this.service.despachado(id, dto.despachado, u);
  }

  @Patch(':id/mesa')
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Cambiar el número de mesa de un pedido pendiente' })
  cambiarMesa(@Param('id', ParseIdPipe) id: string, @Body() dto: CambiarMesaDto, @CurrentUser() u: AuthUser) {
    return this.service.cambiarMesa(id, dto.numero, u);
  }

  @Patch(':id/sopas')
  @Scopes(SCOPES.PEDIDOS_GESTIONAR)
  @ApiOperation({ summary: 'Cocina: marcar cuántas sopas del pedido ya salieron (o deshacerlo)' })
  sopas(@Param('id', ParseIdPipe) id: string, @Body() dto: SopasDto) {
    return this.service.sopas(id, dto.despachadas);
  }

  @Patch(':id/estado')
  @Scopes(SCOPES.PEDIDOS_GESTIONAR)
  @ApiOperation({ summary: 'Cambiar el estado de cocina (pendiente ↔ en_proceso)' })
  cambiarEstado(@Param('id', ParseIdPipe) id: string, @Body() dto: CambiarEstadoDto) {
    return this.service.cambiarEstado(id, dto.estado);
  }

  // ── Caja (Idempotency-Key obligatoria, D8) ─────────────────────────────────

  @Post(':id/cobrar')
  @HttpCode(HttpStatus.OK)
  @Scopes(SCOPES.PEDIDOS_COBRAR)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Cobrar un pedido (pago simple o mixto); emite la factura' })
  cobrar(
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: CobrarDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
  ) {
    return this.idem.execute(key, `POST /pedidos/${id}/cobrar`, u.sub, dto, () => this.service.cobrar(id, dto, u));
  }

  @Post(':id/dividir')
  @Scopes(SCOPES.PEDIDOS_CREAR)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Separar líneas de un pedido pendiente en un pedido nuevo' })
  dividir(
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: DividirDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
  ) {
    return this.idem.execute(key, `POST /pedidos/${id}/dividir`, u.sub, dto, () => this.service.dividir(id, dto, u));
  }

  @Post(':id/anular')
  @HttpCode(HttpStatus.OK)
  @Scopes(SCOPES.PEDIDOS_ANULAR)
  @UseGuards(IdempotencyKeyGuard)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Anular un pedido no cobrado y reponer su stock' })
  anular(
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: AnularDto,
    @CurrentUser() u: AuthUser,
    @Headers('idempotency-key') key: string,
  ) {
    return this.idem.execute(key, `POST /pedidos/${id}/anular`, u.sub, dto, () => this.service.anular(id, dto, u));
  }

  @Post(':id/email-receipt')
  @HttpCode(HttpStatus.OK)
  @Scopes(SCOPES.CAJA_GESTIONAR)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Enviar la Nota de Venta por correo (Resend)' })
  emailReceipt(@Param('id', ParseIdPipe) id: string, @Body() dto: EmailReceiptDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.service.enviarNota(id, dto, u, req.ip);
  }
}

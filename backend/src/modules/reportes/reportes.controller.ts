import { Controller, Get, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { SCOPES } from '../../common/auth/scopes';
import { hoyEc } from '../../common/utils/fechas';
import { ConsultasService } from './consultas.service';
import { ExportQueryDto, FechaQueryDto, RangoQueryDto } from './dto/reportes.dto';
import { ExcelService } from './excel.service';
import { nombreArchivoReporte, rangoHoy, rangoMesActual, rangoUltimos30, resolverRango } from './reportes.calculos';
import { ReportesService } from './reportes.service';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Reportes y Consultas (03 §10 + 05 §8–§9). Todo exige `caja:gestionar` (el NAV solo lo muestra al admin). */
@ApiTags('Reportes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Scopes(SCOPES.CAJA_GESTIONAR)
@Controller('reports')
export class ReportesController {
  constructor(
    private readonly reportes: ReportesService,
    private readonly consultasSvc: ConsultasService,
    private readonly excel: ExcelService,
  ) {}

  // ─── Heredados (03 §10): por defecto los últimos 30 días hasta hoy en Ecuador ──────────────

  @Get('sales')
  @ApiOperation({ summary: 'Ventas diarias (v_ventas_diarias) en el rango' })
  sales(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    return this.reportes.ventasDiarias(desde, hasta);
  }

  @Get('expenses')
  @ApiOperation({ summary: 'Gastos diarios por método (v_gastos_diarios) en el rango' })
  expenses(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    return this.reportes.gastosDiarios(desde, hasta);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Resultado diario: ventas, gastos y neto (v_resultado_diario)' })
  dashboard(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    return this.reportes.resultadoDiario(desde, hasta);
  }

  @Get('top-products')
  @ApiOperation({ summary: 'Top 20 platos más vendidos (histórico, v_top_platos)' })
  topProducts() {
    return this.reportes.topPlatos();
  }

  @Get('monthly-profit')
  @ApiOperation({ summary: 'Utilidad mensual: ventas, gastos y utilidad (v_utilidad_mensual)' })
  monthlyProfit() {
    return this.reportes.utilidadMensual();
  }

  @Get('cash-reconciliation')
  @ApiOperation({ summary: 'Cierres de caja en el rango (v_resumen_caja)' })
  cashReconciliation(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    return this.reportes.cuadreCaja(desde, hasta);
  }

  @Get('sales-by-hour')
  @ApiOperation({ summary: 'Facturas y total por hora del día (06–23, hora de Ecuador)' })
  salesByHour(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    return this.reportes.ventasPorHora(desde, hasta);
  }

  @Get('export.xlsx')
  @ApiProduces(XLSX_MIME)
  @ApiOperation({ summary: 'Excel del Reporte de Ventas con estilo de marca (5 hojas)' })
  async exportXlsx(@Query() q: ExportQueryDto, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { desde, hasta } = resolverRango(q, rangoUltimos30());
    const buffer = await this.excel.exportarReporte(desde, hasta, q.periodo);
    res.set({
      'Content-Type': XLSX_MIME,
      'Content-Disposition': `attachment; filename="${nombreArchivoReporte(q.periodo, desde, hasta)}"`,
    });
    return new StreamableFile(buffer);
  }

  // ─── NUEVOS (05 §8.2, §8.9, §9.3) ───────────────────────────────────────────────────────────

  @Get('periodo')
  @ApiOperation({ summary: 'Pedidos cobrados (con ítems y pagos), anulados, gastos y ediciones de pedidos del período (por defecto hoy)' })
  periodo(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoHoy());
    return this.reportes.periodo(desde, hasta);
  }

  @Get('cuadre')
  @ApiOperation({ summary: 'Control de Caja de un día: pedidos de todos los estados, gastos, cierre y resumen' })
  cuadre(@Query() q: FechaQueryDto) {
    return this.reportes.cuadre(q.fecha ?? hoyEc());
  }

  @Get('consultas')
  @ApiOperation({ summary: 'Líneas vendidas clasificadas (Almuerzo/Segundo) con precio de catálogo (por defecto el mes actual)' })
  consultas(@Query() q: RangoQueryDto) {
    const { desde, hasta } = resolverRango(q, rangoMesActual());
    return this.consultasSvc.consultar(desde, hasta);
  }
}

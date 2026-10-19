import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES, esAdmin } from '../../common/auth/scopes';
import { hoyEc } from '../../common/utils/fechas';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { CajaService } from './caja.service';
import { CrearCategoriaGastoDto, CrearGastoDto, RangoGastosQueryDto } from './dto/caja.dto';

@ApiTags('Gastos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Scopes(SCOPES.CAJA_GESTIONAR)
@Controller('gastos')
export class GastosController {
  constructor(private readonly caja: CajaService) {}

  @Get()
  @ApiOperation({ summary: 'Listar gastos por rango de fechas (por defecto, los últimos 30 días)' })
  listar(@Query() q: RangoGastosQueryDto, @CurrentUser() u: AuthUser) {
    // Caja solo ve los gastos de hoy; el historial es del administrador
    if (!esAdmin(u)) { const hoy = hoyEc(); return this.caja.listarGastos(hoy, hoy); }
    return this.caja.listarGastos(q.desde, q.hasta);
  }

  @Get('categorias')
  @ApiOperation({ summary: 'Listar las categorías de gasto' })
  categorias() {
    return this.caja.categoriasGasto();
  }

  @Post('categorias')
  @ApiOperation({ summary: 'Crear una categoría de gasto' })
  crearCategoria(@Body() dto: CrearCategoriaGastoDto) {
    return this.caja.crearCategoriaGasto(dto);
  }

  @Post()
  @ApiOperation({ summary: 'Registrar un gasto (fecha y hora de Ecuador por defecto)' })
  crear(@Body() dto: CrearGastoDto, @CurrentUser() u: AuthUser) {
    return this.caja.registrarGasto(u, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar un gasto (solo los de hoy)' })
  async eliminar(@Param('id', ParseIdPipe) id: string) {
    await this.caja.eliminarGasto(id);
  }
}

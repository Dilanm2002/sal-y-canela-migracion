import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Scopes, ScopesAny } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { CachePublico } from '../../common/http/cache-publico';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { Throttle } from '@nestjs/throttler';
import { CatalogoService } from './catalogo.service';
import { ImagenesService } from './imagenes.service';
import {
  ActualizarPlatoDto,
  AjustarStockDto,
  CrearCategoriaDto,
  CrearPlatoDto,
  EstadoMesaDto,
  PlatosQueryDto,
  SubirImagenDto,
} from './dto/catalogo.dto';

/**
 * Catálogo (03 §7 + §17.2): lectura PÚBLICA (el invitado ve el menú sin iniciar sesión);
 * la escritura exige catalogo:escribir. En las rutas @Public el JwtAuthGuard igual deja el
 * usuario en `req.user` si llega un token válido (equivale a OptionalJwtGuard).
 */
@ApiTags('Catálogo')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class CatalogoController {
  constructor(
    private readonly catalogo: CatalogoService,
    private readonly imagenes: ImagenesService,
  ) {}

  // ── Categorías ──────────────────────────────────────────────────────────

  @Get('categorias')
  @Public()
  @CachePublico(60)
  @ApiOperation({ summary: 'Listar categorías (incluye las que no tienen platos)' })
  categorias() {
    return this.catalogo.categorias();
  }

  @Post('categorias')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @ApiOperation({ summary: 'Crear una categoría' })
  crearCategoria(@Body() dto: CrearCategoriaDto) {
    return this.catalogo.crearCategoria(dto);
  }

  // ── Ingredientes ────────────────────────────────────────────────────────

  @Get('ingredientes')
  @Public()
  @ApiOperation({ summary: 'Listar ingredientes' })
  ingredientes() {
    return this.catalogo.ingredientes();
  }

  // ── Mesas ───────────────────────────────────────────────────────────────

  @Get('mesas')
  @Public()
  @ApiOperation({ summary: 'Listar mesas' })
  mesas() {
    return this.catalogo.mesas();
  }

  @Get('mesas/ocupadas')
  // También el cliente (pedidos:crear): para pedir necesita saber qué mesas están ocupadas y no
  // elegirlas. Solo devuelve números de mesa, sin datos de los pedidos ni de las personas.
  @ScopesAny(SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Números de mesa con pedidos pendientes' })
  mesasOcupadas() {
    return this.catalogo.mesasOcupadas();
  }

  @Patch('mesas/:id/estado')
  // Solo personal de sala (mesero, cajero, admin): el cliente también tiene pedidos:crear,
  // pero no debe poder cambiar el plano de mesas.
  @Scopes(SCOPES.PEDIDOS_LEER, SCOPES.PEDIDOS_CREAR)
  @ApiOperation({ summary: 'Cambiar el estado de una mesa (libre, ocupada o reservada)' })
  cambiarEstadoMesa(@Param('id', ParseIdPipe) id: string, @Body() dto: EstadoMesaDto) {
    return this.catalogo.cambiarEstadoMesa(id, dto.estado);
  }

  // ── Platos ──────────────────────────────────────────────────────────────

  @Get('platos')
  @Public()
  @ApiOperation({ summary: 'Catálogo de platos con stock, ingredientes y grupos de opciones (?todos=true incluye inactivos)' })
  platos(@Query() q: PlatosQueryDto, @CurrentUser() u?: AuthUser) {
    return this.catalogo.platos(q.todos, u);
  }

  @Get('platos/:id/ingredientes')
  @Public()
  @ApiOperation({ summary: 'Ingredientes de un plato' })
  ingredientesDePlato(@Param('id', ParseIdPipe) id: string) {
    return this.catalogo.ingredientesDePlato(id);
  }

  @Post('platos/imagen')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Subir la foto de un plato (Supabase Storage); devuelve su URL pública' })
  subirImagen(@Body() dto: SubirImagenDto) {
    return this.imagenes.subirFotoPlato(dto.imagen);
  }

  @Post('platos')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @ApiOperation({ summary: 'Crear un plato (con stock, ingredientes y grupos de opciones)' })
  crearPlato(@Body() dto: CrearPlatoDto) {
    return this.catalogo.crearPlato(dto);
  }

  @Patch('platos/:id/stock')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @ApiOperation({ summary: 'Ajustar el stock de un plato' })
  ajustarStock(@Param('id', ParseIdPipe) id: string, @Body() dto: AjustarStockDto) {
    return this.catalogo.ajustarStock(id, dto);
  }

  @Patch('platos/:id')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @ApiOperation({ summary: 'Editar un plato (solo los campos enviados)' })
  actualizarPlato(@Param('id', ParseIdPipe) id: string, @Body() dto: ActualizarPlatoDto) {
    return this.catalogo.actualizarPlato(id, dto);
  }

  @Delete('platos/:id')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Dar de baja un plato (baja lógica)' })
  async eliminarPlato(@Param('id', ParseIdPipe) id: string) {
    await this.catalogo.eliminarPlato(id);
  }
}

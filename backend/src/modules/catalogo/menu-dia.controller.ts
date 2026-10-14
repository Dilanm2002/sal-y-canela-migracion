import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { SCOPES } from '../../common/auth/scopes';
import { esFechaValida } from '../../common/utils/validators';
import { GuardarMenuDiaDto, MenuDiaQueryDto } from './dto/menu-dia.dto';
import { MenuDiaService } from './menu-dia.service';

@ApiTags('Menú del día')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('menu-dia')
export class MenuDiaController {
  constructor(private readonly menu: MenuDiaService) {}

  /**
   * `?fecha=` (o sin parámetros = hoy) → la fila o `null`; `?desde&hasta` → lista.
   * Se responde con `res.json` porque Nest envía un cuerpo VACÍO cuando el handler devuelve
   * null, y el contrato (03 §7) es el JSON `null`.
   */
  @Get()
  @Public()
  @ApiOperation({ summary: 'Menú del día de una fecha (o de un rango con ?desde&hasta)' })
  async consultar(@Query() q: MenuDiaQueryDto, @Res() res: Response) {
    res.json(await this.menu.consultar(q));
  }

  @Put()
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @ApiOperation({ summary: 'Registrar o reemplazar el menú de una fecha' })
  guardar(@Body() dto: GuardarMenuDiaDto) {
    return this.menu.guardar(dto);
  }

  @Delete(':fecha')
  @Scopes(SCOPES.CATALOGO_ESCRIBIR)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar el menú de una fecha (hoy o futura)' })
  async eliminar(@Param('fecha') fecha: string) {
    if (!esFechaValida(fecha)) throw new BadRequestException('fecha debe ser una fecha con formato AAAA-MM-DD');
    await this.menu.eliminar(fecha);
  }
}

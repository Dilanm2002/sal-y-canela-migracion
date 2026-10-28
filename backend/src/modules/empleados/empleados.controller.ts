import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { ActualizarEmpleadoDto, CrearEmpleadoDto, RestablecerPasswordDto } from './dto/empleado.dto';
import { EmpleadosService } from './empleados.service';

/** CRUD de empleados (03 §8.1–§8.4 + §17.2). `:id` es emp_id. */
@ApiTags('Empleados')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('employees')
export class EmpleadosController {
  constructor(private readonly service: EmpleadosService) {}

  @Get()
  @Scopes(SCOPES.EMPLEADOS_LEER)
  @ApiOperation({ summary: 'Listar empleados (sin administradores)' })
  listar() {
    return this.service.listar();
  }

  @Get('personal')
  @Scopes(SCOPES.PEDIDOS_LEER)
  @ApiOperation({ summary: 'Ids del personal (mismo conjunto que /employees), para el color de cada persona' })
  personal() {
    return this.service.personal();
  }

  @Get('meseros')
  @Scopes(SCOPES.PEDIDOS_LEER)
  @ApiOperation({ summary: 'Meseros activos (para «Llamar mesero»)' })
  meseros() {
    return this.service.meseros();
  }

  @Post()
  @Scopes(SCOPES.EMPLEADOS_GESTIONAR)
  @ApiOperation({ summary: 'Crear empleado (usuario + roles + ficha); cocinero es exclusivo' })
  crear(@Body() dto: CrearEmpleadoDto) {
    return this.service.crear(dto);
  }

  @Patch(':id')
  @Scopes(SCOPES.EMPLEADOS_GESTIONAR)
  @ApiOperation({ summary: 'Actualizar empleado; activo=false revoca sus sesiones' })
  actualizar(@Param('id', ParseIdPipe) id: string, @Body() dto: ActualizarEmpleadoDto, @CurrentUser() u: AuthUser) {
    return this.service.actualizar(id, dto, u);
  }

  @Post(':id/password')
  @Scopes(SCOPES.EMPLEADOS_GESTIONAR)
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Restablecer la contraseña de un empleado (la olvidó); cierra sus sesiones' })
  restablecerPassword(@Param('id', ParseIdPipe) id: string, @Body() dto: RestablecerPasswordDto, @CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.service.restablecerPassword(id, dto.password, u, req.ip);
  }

  @Delete(':id')
  @Scopes(SCOPES.EMPLEADOS_GESTIONAR)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar empleado (si tiene historial, solo se desactiva la cuenta)' })
  async eliminar(@Param('id', ParseIdPipe) id: string, @CurrentUser() u: AuthUser) {
    await this.service.eliminar(id, u);
  }
}

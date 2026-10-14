import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Scopes } from '../../common/auth/auth.decorators';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, SCOPES } from '../../common/auth/scopes';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe';
import { EstadoClienteDto } from './dto/empleado.dto';
import { EmpleadosService } from './empleados.service';

/** Clientes registrados (03 §8.5) y activar/desactivar (estático `cambiar_estado_usuario`). */
@ApiTags('Clientes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('customers')
export class ClientesController {
  constructor(private readonly service: EmpleadosService) {}

  @Get()
  @Scopes(SCOPES.EMPLEADOS_LEER)
  @ApiOperation({ summary: 'Clientes (rol usuario) con su total de pedidos y gasto' })
  listar() {
    return this.service.clientes();
  }

  @Patch(':usuId/estado')
  @Scopes(SCOPES.ADMIN)
  @ApiOperation({ summary: 'Activar o desactivar una cuenta; desactivar revoca sus sesiones' })
  estado(@Param('usuId', ParseIdPipe) usuId: string, @Body() dto: EstadoClienteDto, @CurrentUser() u: AuthUser) {
    return this.service.estadoCliente(usuId, dto.activo, u);
  }
}

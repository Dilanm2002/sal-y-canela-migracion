import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module';
import { AsistenciaController } from './asistencia.controller';
import { ClientesController } from './clientes.controller';
import { EmpleadosController } from './empleados.controller';
import { EmpleadosService } from './empleados.service';
import { RrhhController } from './rrhh.controller';
import { RrhhService } from './rrhh.service';

/**
 * Empleados, asistencia, RRHH/nómina y clientes (03 §8 + §17.2/§17.9).
 * CommonModule (DbService, SessionService, IdempotencyService) y RealtimeModule son @Global.
 * RrhhController va antes que EmpleadosController: sus rutas estáticas (`advances`,
 * `pending-balances`, `discounts`, `payroll`) quedan registradas primero.
 */
@Module({
  imports: [CatalogoModule],
  controllers: [RrhhController, EmpleadosController, AsistenciaController, ClientesController],
  providers: [EmpleadosService, RrhhService],
})
export class EmpleadosModule {}

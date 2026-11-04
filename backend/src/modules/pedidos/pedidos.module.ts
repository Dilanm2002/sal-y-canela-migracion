import { Module } from '@nestjs/common';
import { PushModule } from '../push/push.module';
import { PedidosController } from './pedidos.controller';
import { PedidosService } from './pedidos.service';

/**
 * Pedidos (03 §5 y §17). DbService, CatalogosService, IdempotencyService, EmailService,
 * BitacoraService y RealtimeService vienen de módulos @Global (CommonModule, RealtimeModule).
 */
@Module({
  imports: [PushModule],
  controllers: [PedidosController],
  providers: [PedidosService],
  exports: [PedidosService],
})
export class PedidosModule {}

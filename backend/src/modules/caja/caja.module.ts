import { Module } from '@nestjs/common';
import { CajaService } from './caja.service';
import { CashController } from './cash.controller';
import { GastosController } from './gastos.controller';

/**
 * Caja (03 §6 + 17.2): gastos, categorías de gasto, resumen del día y cierre de caja.
 * Todo exige `caja:gestionar`. DbService, BitacoraService, IdempotencyService y RealtimeService
 * vienen de módulos @Global (CommonModule, RealtimeModule).
 */
@Module({
  controllers: [GastosController, CashController],
  providers: [CajaService],
})
export class CajaModule {}

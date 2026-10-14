import { Global, Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeService } from './realtime.service';

/**
 * Tiempo real (WebSocket `/api/v1/ws?token=`). @Global: cualquier servicio inyecta
 * `RealtimeService` sin importar el módulo.
 */
@Global()
@Module({
  providers: [RealtimeService, RealtimeGateway],
  exports: [RealtimeService],
})
export class RealtimeModule {}

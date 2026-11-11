import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { CommonModule } from './common/common.module';
import { ThrottlerUsuarioGuard } from './common/guards/throttler-usuario.guard';
import { validateEnv } from './config/env.validation';
import { MigracionesService } from './database/migraciones.service';
import { PrivilegiosDbService } from './database/privilegios';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SistemaModule } from './modules/sistema/sistema.module';
// MÓDULOS DE DOMINIO: los importa el integrador (ver _specs/10-backend-convenciones.md)
import { AuthModule } from './modules/auth/auth.module';
import { CatalogoModule } from './modules/catalogo/catalogo.module';
import { PedidosModule } from './modules/pedidos/pedidos.module';
import { CajaModule } from './modules/caja/caja.module';
import { EmpleadosModule } from './modules/empleados/empleados.module';
import { MensajesModule } from './modules/mensajes/mensajes.module';
import { ReportesModule } from './modules/reportes/reportes.module';
import { RecetasModule } from './modules/recetas/recetas.module';
import { AvisosModule } from './modules/avisos/avisos.module';
import { PushModule } from './modules/push/push.module';

@Module({
  imports: [
    // Variables de entorno globales, validadas al arrancar (fail-fast)
    ConfigModule.forRoot({
      isGlobal: true,
      // En producción (Render) solo cuentan las variables del panel: nunca un .env olvidado
      envFilePath: ['.env.local', '.env'],
      ignoreEnvFile: process.env.NODE_ENV === 'production',
      validate: validateEnv,
    }),

    // Límite global 300/min por USUARIO (o por IP sin token, ver ThrottlerUsuarioGuard).
    // Las rutas sensibles lo endurecen con @Throttle (login 10/min, register 5/h, …).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 300 }]),

    // Transversales: DbService, sesiones/guards, bitácora, idempotencia, correo (@Global)
    CommonModule,
    // WebSocket /api/v1/ws (@Global: RealtimeService inyectable en cualquier módulo)
    RealtimeModule,
    // /api/v1/health, /api/v1/contracts, /api/v1/errores
    SistemaModule,

    // MÓDULOS DE DOMINIO
    AuthModule,
    CatalogoModule,
    PedidosModule,
    CajaModule,
    EmpleadosModule,
    MensajesModule,
    ReportesModule,
    RecetasModule,
    PushModule,
    AvisosModule,
  ],
  controllers: [],
  providers: [MigracionesService, PrivilegiosDbService, { provide: APP_GUARD, useClass: ThrottlerUsuarioGuard }],
})
export class AppModule {}

import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { JwtAuthGuard, OptionalJwtGuard } from './auth/jwt-auth.guard';
import { SessionService } from './auth/session.service';
import { BitacoraService } from './db/bitacora.service';
import { CatalogosService } from './db/catalogos.service';
import { DbService } from './db/db.service';
import { EmailService } from './email/email.service';
import { IdempotencyKeyGuard } from './guards/idempotency-key.guard';
import { IdempotencyService } from './idempotency/idempotency.service';

const PROVIDERS = [
  DbService,
  CatalogosService,
  BitacoraService,
  IdempotencyService,
  IdempotencyKeyGuard,
  JwtAuthGuard,
  OptionalJwtGuard,
  SessionService,
  EmailService,
];

/** Servicios transversales disponibles en todos los módulos sin importarlos (@Global). */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        // Un solo algoritmo, al firmar y al verificar: un token con otro (p. ej. «none») se rechaza
        signOptions: { algorithm: 'HS256', expiresIn: config.get<string>('JWT_EXPIRES_IN', '12h') as JwtSignOptions['expiresIn'] },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  providers: PROVIDERS,
  exports: [...PROVIDERS, JwtModule],
})
export class CommonModule {}

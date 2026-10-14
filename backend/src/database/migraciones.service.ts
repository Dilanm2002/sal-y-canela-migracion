import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DbService } from '../common/db/db.service';
import { migrar } from './migrator';

/**
 * Aplica las migraciones SQL pendientes al arrancar SOLO si DB_MIGRATIONS_RUN=true
 * (por defecto false en todos los entornos: la base de producción ya tiene el esquema).
 * Pensado para la base local de Docker y CI. Nunca contra Neon/producción.
 */
@Injectable()
export class MigracionesService implements OnModuleInit {
  private readonly logger = new Logger('Migraciones');

  constructor(private readonly db: DbService, private readonly config: ConfigService) {}

  async onModuleInit() {
    if (this.config.get<string>('DB_MIGRATIONS_RUN', 'false') !== 'true') return;
    await migrar(this.db.pool, (m) => this.logger.log(m));
  }
}

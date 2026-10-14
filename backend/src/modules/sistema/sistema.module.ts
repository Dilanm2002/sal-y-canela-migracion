import { BadRequestException, Controller, Get, Header, Logger, Module, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Response } from 'express';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { DbService, HOY_EC } from '../../common/db/db.service';
import { EmailService } from '../../common/email/email.service';
import { PROBLEMAS, tipoError } from '../../common/errors/problem-types';
import { metricas } from '../../common/logging/json-logger';
import { API_VERSION } from '../../config/version';
import { RealtimeService } from '../realtime/realtime.service';

/**
 * Módulo pequeño (todo en un archivo, patrón IntegracionModule de DescubreEC):
 * health rico, contratos publicados y catálogo de errores RFC 7807.
 */

@ApiTags('Sistema')
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(private readonly db: DbService, private readonly email: EmailService, private readonly rt: RealtimeService) {}

  @Get()
  @ApiOperation({ summary: 'Estado de la API y de la base de datos (lo usa Render: healthCheckPath)' })
  async health() {
    let database: Record<string, unknown>;
    try {
      const latency = await this.db.ping();
      const [info] = await this.db.query<{ tablas: number; pedidos_hoy: number; hay_ops: boolean }>(
        `SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tablas,
                (SELECT count(*)::int FROM pedidos WHERE ped_fecha = ${HOY_EC}) AS pedidos_hoy,
                to_regclass('ops.migracion') IS NOT NULL AS hay_ops`,
      );
      const migraciones = info?.hay_ops
        ? (await this.db.query<{ mig_nombre: string }>('SELECT mig_nombre FROM ops.migracion ORDER BY mig_nombre')).map((m) => m.mig_nombre)
        : [];
      database = { status: 'UP', latency_ms: latency, tablas: info?.tablas ?? 0, migraciones, pedidos_hoy: info?.pedidos_hoy ?? 0 };
    } catch (e) {
      // El detalle va al log, nunca a la respuesta
      this.logger.warn(`La base no responde: ${(e as Error).message}`);
      database = { status: 'DOWN' };
    }
    return {
      status: database.status === 'UP' ? 'UP' : 'DEGRADED',
      service: 'sal-y-canela',
      version: API_VERSION,
      timestamp: new Date().toISOString(),
      database,
      servicios: {
        email: this.email.configurado() ? 'CONFIGURADO' : 'NO_CONFIGURADO',
        push: process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? 'CONFIGURADO' : 'NO_CONFIGURADO',
        google: process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? 'CONFIGURADO' : 'NO_CONFIGURADO',
      },
      realtime: { conexiones: this.rt.conectados() },
      instance: {
        uptime_s: Math.round((Date.now() - metricas.inicio) / 1000),
        requests: metricas.peticiones,
        errors_4xx: metricas.errores4xx,
        errors_5xx: metricas.errores5xx,
        slow_requests: metricas.lentas,
      },
    };
  }
}

/** Contratos publicados (API-First). */
export const CONTRATOS: Record<string, { archivo: string; tipo: string }> = {
  'salycanela-openapi.yaml': { archivo: 'contracts/salycanela-openapi.yaml', tipo: 'application/yaml' },
  'salycanela-asyncapi.yaml': { archivo: 'contracts/salycanela-asyncapi.yaml', tipo: 'application/yaml' },
};

/** Busca el archivo con cwd = backend (dev, Docker) o relativo a dist/. */
function leerContrato(rel: string): string | null {
  for (const base of [process.cwd(), join(__dirname, '..', '..', '..')]) {
    const p = join(base, rel);
    if (existsSync(p)) return readFileSync(p, 'utf8');
  }
  return null;
}

@ApiTags('Sistema')
@Controller('contracts')
export class ContratosController {
  @Get()
  @ApiOperation({ summary: 'Contratos disponibles (REST y WebSocket)' })
  list() {
    return Object.keys(CONTRATOS).map((nombre) => ({ name: nombre, href: `/api/v1/contracts/${nombre}` }));
  }

  @Get(':nombre')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Descargar un contrato' })
  get(@Param('nombre') nombre: string, @Res() res: Response) {
    const c = Object.prototype.hasOwnProperty.call(CONTRATOS, nombre) ? CONTRATOS[nombre] : undefined;
    if (!c) throw new BadRequestException(`Contrato desconocido. Disponibles: ${Object.keys(CONTRATOS).join(', ')}`);
    const contenido = leerContrato(c.archivo);
    if (contenido === null) throw new NotFoundException('El contrato no está disponible en este despliegue.');
    res.type(`${c.tipo}; charset=utf-8`).send(contenido);
  }
}

/** Tipos de problema resolubles: la URI del campo `type` de cada error apunta aquí (RFC 7807 §3.1). */
@ApiTags('Sistema')
@Controller('errores')
export class ErroresController {
  @Get()
  @ApiOperation({ summary: 'Catálogo de tipos de error (application/problem+json)' })
  listar() {
    return Object.entries(PROBLEMAS).map(([tipo, p]) => ({ type: tipoError(tipo), status: p.status, title: p.titulo, description: p.descripcion }));
  }

  @Get(':tipo')
  @ApiOperation({ summary: 'Qué significa un tipo de error y cómo resolverlo' })
  uno(@Param('tipo') tipo: string) {
    const p = Object.prototype.hasOwnProperty.call(PROBLEMAS, tipo) ? PROBLEMAS[tipo] : undefined;
    if (!p) throw new NotFoundException('Ese tipo de error no existe.');
    return { type: tipoError(tipo), status: p.status, title: p.titulo, description: p.descripcion };
  }
}

@Module({ controllers: [HealthController, ContratosController, ErroresController] })
export class SistemaModule {}

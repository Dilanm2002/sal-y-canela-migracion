import { BadRequestException, Controller, Get, Header, Logger, Module, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CurrentUser } from '../../common/auth/auth.decorators';
import { OptionalJwtGuard } from '../../common/auth/jwt-auth.guard';
import { AuthUser, esAdmin } from '../../common/auth/scopes';
import { DbService } from '../../common/db/db.service';
import { EmailService } from '../../common/email/email.service';
import { PROBLEMAS, tipoError } from '../../common/errors/problem-types';
import { metricas } from '../../common/logging/json-logger';
import { API_VERSION } from '../../config/version';
import { RealtimeService } from '../realtime/realtime.service';

/**
 * Módulo pequeño (todo en un archivo, patrón IntegracionModule de DescubreEC):
 * health rico, contratos publicados y catálogo de errores RFC 7807.
 *
 * Seguridad: en producción el detalle interno (tablas, migraciones, servicios configurados, métricas)
 * y los contratos (el mapa completo de la API) son solo para el administrador; a los demás el health
 * les dice solo si está arriba y los contratos responden 404, como si no existieran.
 */
const enProduccion = () => process.env.NODE_ENV === 'production';
/** ¿Puede ver información interna? Siempre fuera de producción; en producción solo el administrador. */
const veInterno = (u?: AuthUser) => !enProduccion() || esAdmin(u);

@ApiTags('Sistema')
// Render y el despertador usan /health (fuera de Nest); este, con consultas a la base, tiene límite
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@UseGuards(OptionalJwtGuard)
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(private readonly db: DbService, private readonly email: EmailService, private readonly rt: RealtimeService) {}

  @Get()
  @ApiOperation({ summary: 'Estado de la API y de la base de datos (lo usa Render: healthCheckPath)' })
  async health(@CurrentUser() u?: AuthUser) {
    if (!veInterno(u)) {
      // Público en producción: solo si está arriba (sin datos que ayuden a conocer el sistema por dentro)
      let arriba = true;
      try { await this.db.ping(); } catch { arriba = false; }
      return { status: arriba ? 'UP' : 'DEGRADED', timestamp: new Date().toISOString() };
    }
    let database: Record<string, unknown>;
    try {
      const latency = await this.db.ping();
      // Es público: solo estado técnico, nada del negocio (antes mostraba los pedidos del día y los nombres de las migraciones)
      const [info] = await this.db.query<{ tablas: number; hay_ops: boolean }>(
        `SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tablas,
                to_regclass('ops.migracion') IS NOT NULL AS hay_ops`,
      );
      // Consulta aparte: Postgres valida la tabla aunque un CASE no llegue a usarla, y no toda base la tiene
      const mig = info?.hay_ops ? await this.db.one<{ n: number }>('SELECT count(*)::int AS n FROM ops.migracion') : null;
      database = { status: 'UP', latency_ms: latency, tablas: info?.tablas ?? 0, migraciones: mig?.n ?? 0 };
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
@UseGuards(OptionalJwtGuard)
@Controller('contracts')
export class ContratosController {
  @Get()
  @ApiOperation({ summary: 'Contratos disponibles (REST y WebSocket); en producción solo el administrador' })
  list(@CurrentUser() u?: AuthUser) {
    if (!veInterno(u)) throw new NotFoundException();
    return Object.keys(CONTRATOS).map((nombre) => ({ name: nombre, href: `/api/v1/contracts/${nombre}` }));
  }

  @Get(':nombre')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'Descargar un contrato' })
  get(@Param('nombre') nombre: string, @Res() res: Response, @CurrentUser() u?: AuthUser) {
    if (!veInterno(u)) throw new NotFoundException();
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

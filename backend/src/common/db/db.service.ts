import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, PoolConfig, types } from 'pg';

/**
 * Columnas `date` (OID 1082) como texto 'YYYY-MM-DD' y no como Date de JS: evita el corrimiento
 * de un día por UTC-5 (America/Guayaquil). Se registra al cargar el módulo, antes de crear el pool.
 * `numeric` sigue llegando como string ("12.50"): es el contrato que el frontend ya consume.
 */
types.setTypeParser(1082, (v: string) => v);

/**
 * API de acceso a datos (la misma de DescubreEC, más `many`/`exec` del server Fastify).
 * La implementan `DbService` (pool) y el objeto `tx` que recibe `db.tx(fn)` (una conexión
 * dentro de BEGIN/COMMIT). Todo el SQL es a mano y SIEMPRE parametrizado ($1, $2…).
 */
export interface Sql {
  /** Filas del resultado (en UPDATE/DELETE … RETURNING, las devueltas). */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Primera fila o null. */
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  /** Alias de `query` (nombre usado en migracion/server). */
  many<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Ejecuta sin devolver filas; devuelve la cantidad de filas afectadas. */
  exec(sql: string, params?: unknown[]): Promise<number>;
}

type Consultable = Pick<Pool | PoolClient, 'query'>;

class SqlSobre implements Sql {
  constructor(private readonly c: Consultable) {}
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.c.query(sql, params as unknown[]);
    return r.rows as T[];
  }
  async one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    return (await this.query<T>(sql, params))[0] ?? null;
  }
  many<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.query<T>(sql, params);
  }
  async exec(sql: string, params: unknown[] = []): Promise<number> {
    const r = await this.c.query(sql, params as unknown[]);
    return r.rowCount ?? 0;
  }
}

/**
 * SSL de la conexión: DB_SSL manda si está definida; si no, se activa cuando la URL es de Neon
 * o pide `sslmode=require` (igual que server/src/db/pool.ts). En local (Docker) no hay TLS.
 */
export function sslPara(url: string, dbSsl?: string): PoolConfig['ssl'] {
  const v = dbSsl?.trim();
  const activo = v ? v === 'true' : /neon\.tech/.test(url) || /[?&]sslmode=require/.test(url);
  return activo ? { rejectUnauthorized: false } : false;
}

/**
 * Quita `sslmode` de la URL: pg da prioridad a los parámetros de la URL sobre `ssl`, y con
 * `sslmode=require` ignoraría la configuración de `sslPara` (y avisa por consola).
 */
export function urlSinSslmode(url: string): string {
  return url.replace(/([?&])sslmode=[^&]*(&?)/, (_m, sep: string, amp: string) => (amp ? sep : '')).replace(/[?&]$/, '');
}

/** Acceso a PostgreSQL con un pg.Pool (sin ORM). Provider global de CommonModule. */
@Injectable()
export class DbService implements Sql, OnModuleDestroy {
  private readonly logger = new Logger('Db');
  readonly pool: Pool;
  private readonly base: SqlSobre;

  constructor(config: ConfigService) {
    const url = config.get<string>('DATABASE_URL') ?? '';
    const prod = config.get<string>('NODE_ENV') === 'production';
    // Render es un servidor persistente (10); en Vercel/serverless 1; en desarrollo 5.
    const max = Number(config.get<string>('DB_POOL_MAX') ?? (process.env.VERCEL ? '1' : prod ? '10' : '5'));
    this.pool = new Pool({
      connectionString: urlSinSslmode(url),
      ssl: sslPara(url, config.get<string>('DB_SSL')),
      max,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    });
    // Neon cierra conexiones inactivas: un error en un cliente ocioso no debe tumbar el proceso
    this.pool.on('error', (e) => this.logger.warn(`Conexión inactiva cerrada por la base: ${e.message}`));
    this.base = new SqlSobre(this.pool);
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.base.query<T>(sql, params);
  }

  one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
    return this.base.one<T>(sql, params);
  }

  many<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.base.many<T>(sql, params);
  }

  exec(sql: string, params: unknown[] = []): Promise<number> {
    return this.base.exec(sql, params);
  }

  /**
   * Transacción todo-o-nada: lo que haga `fn` con `tx` se confirma o se revierte junto.
   * Dentro de `fn` usa SIEMPRE `tx` (no `this.db`), o la consulta irá por otra conexión.
   */
  async tx<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let roto = false;
    try {
      await client.query('BEGIN');
      const r = await fn(new SqlSobre(client));
      await client.query('COMMIT');
      return r;
    } catch (e) {
      try {
        await client.query('ROLLBACK');
      } catch {
        roto = true; // la conexión quedó inutilizable: se descarta en vez de devolverla al pool
      }
      throw e;
    } finally {
      client.release(roto);
    }
  }

  /** Ping para /health: latencia en milisegundos (lanza si la base no responde). */
  async ping(): Promise<number> {
    const t0 = Date.now();
    await this.pool.query('SELECT 1');
    return Date.now() - t0;
  }

  async onModuleDestroy() {
    await this.pool.end().catch(() => undefined);
  }
}

/** Constructor de parámetros para WHERE/SET dinámicos: `col = ${p.add(v)}` → `col = $3`. */
export class Params {
  readonly values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

/** Fecha de hoy en Ecuador, para usar DENTRO del SQL (D10: nunca CURRENT_DATE). */
export const HOY_EC = `(now() AT TIME ZONE 'America/Guayaquil')::date`;

/** Redondeo monetario a 2 decimales (acepta los numeric que llegan como string). */
export const num = (v: unknown): number => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * ID con prefijo generado por la función SQL existente (03 §3): `gen_prefijo('seq_ped','ped')`
 * → 'ped000000123'. NUNCA generar ni truncar IDs en JS (incidente lpad 2026-09-03).
 */
export async function genId(sql: Sql, secuencia: string, prefijo: string): Promise<string> {
  const r = await sql.one<{ id: string }>('SELECT gen_prefijo($1, $2) AS id', [secuencia, prefijo]);
  if (!r?.id) throw new Error(`gen_prefijo(${secuencia}) no devolvió un id.`);
  return r.id;
}

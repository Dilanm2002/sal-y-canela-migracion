import pg from 'pg';

// Las columnas `date` (sin hora) deben llegar como texto plano 'YYYY-MM-DD',
// NO como Date de JS — si no, JSON.stringify las convierte a medianoche UTC
// y, con esta app en America/Guayaquil (UTC-5), terminan mostrando el día
// ANTERIOR. Mismo tipo de bug de fechas que ya mordió a este proyecto antes
// (ver incidente del lpad — las fechas con zona horaria son una fuente
// recurrente de errores acá). OID 1082 = tipo `date` de Postgres.
pg.types.setTypeParser(1082, (v) => v);

/**
 * Conexión directa a Postgres (sin PostgREST/RLS de por medio — a diferencia
 * del sistema actual, este backend corre con sus propias credenciales de
 * confianza, igual que Proyecto Ecommerce/DescubreEC). El control de acceso
 * vive en el código (guards + scopes), no en políticas RLS por fila.
 */
const connectionString =
  process.env.DATABASE_URL ?? 'postgres://postgres:salycanela_dev@localhost:5555/salycanela';

// Neon exige TLS; en local (Docker) no hay certificado que validar.
const ssl = connectionString.includes('neon.tech') ? { rejectUnauthorized: false } : undefined;

export const pool = new pg.Pool({ connectionString, ssl });

export async function one<T = any>(sql: string, params: any[] = []): Promise<T | null> {
  const { rows } = await pool.query(sql, params);
  return (rows[0] as T) ?? null;
}

export async function many<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const { rows } = await pool.query(sql, params);
  return rows as T[];
}

export async function exec(sql: string, params: any[] = []): Promise<void> {
  await pool.query(sql, params);
}

/** Transacción: todo o nada, como cobrar_pedido en el sistema actual. */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

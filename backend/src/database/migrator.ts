import { createHash } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Migraciones SQL-first (patrón DescubreEC) con modo BASELINE para Sal y Canela.
 *
 * - `src/database/sql/NNN_nombre.sql` (3 dígitos + guion bajo). Cada archivo se aplica una sola
 *   vez, en orden y en su propia transacción. Nunca se edita una migración aplicada: si cambia
 *   el checksum solo se avisa en el log. Se registran en `ops.migracion` (schema de control
 *   FUERA de `public`; no toca el modelo de negocio).
 * - `001_modelo_salycanela.sql` es copia EXACTA de `sql/BASE-DATOS-COMPLETA.sql` (lo verifica
 *   migrator.spec.ts). Trae su propio BEGIN/COMMIT: en una base vacía se ejecuta igual.
 * - BASELINE: la base de producción (y la de staging) YA tienen el esquema. Si `ops.migracion`
 *   está vacía y `public.usuarios` existe, `001` se marca como aplicada SIN ejecutarse.
 *
 * Por defecto NO corre al arrancar (DB_MIGRATIONS_RUN=false). Solo para la base local de Docker
 * y CI. NUNCA lo ejecutes contra Neon ni contra producción.
 */
export const SQL_DIR = join(__dirname, 'sql');

export interface Migracion {
  nombre: string;
  sql: string;
  checksum: string;
}

/** Cliente mínimo (pg.Client / pg.PoolClient). */
export interface ClienteSql {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/** Conexión dedicada para una migración (se libera al terminar). */
export interface Conector {
  connect(): Promise<ClienteSql & { release(): void }>;
}

export function leerMigraciones(dir = SQL_DIR): Migracion[] {
  return readdirSync(dir)
    .filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f))
    .sort()
    .map((nombre) => {
      const sql = readFileSync(join(dir, nombre), 'utf8');
      return { nombre, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

const CREAR_CONTROL = [
  'CREATE SCHEMA IF NOT EXISTS ops',
  `CREATE TABLE IF NOT EXISTS ops.migracion (
     mig_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     mig_nombre VARCHAR(120) NOT NULL UNIQUE,
     mig_checksum CHAR(64) NOT NULL,
     mig_aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

export async function migrar(pool: Conector, log: (m: string) => void = () => undefined, dir = SQL_DIR): Promise<string[]> {
  const migraciones = leerMigraciones(dir);
  const control = await pool.connect();
  try {
    for (const s of CREAR_CONTROL) await control.query(s);
    // Baseline: el esquema ya existía antes de usar el migrador → 001 se marca aplicada sin ejecutarse
    const { rows: cuenta } = await control.query('SELECT count(*)::int AS n FROM ops.migracion');
    const { rows: existe } = await control.query(`SELECT to_regclass('public.usuarios') IS NOT NULL AS hay`);
    const primera = migraciones[0];
    if (primera && Number(cuenta[0]?.n) === 0 && existe[0]?.hay === true) {
      await control.query('INSERT INTO ops.migracion (mig_nombre, mig_checksum) VALUES ($1, $2) ON CONFLICT (mig_nombre) DO NOTHING', [
        primera.nombre,
        primera.checksum,
      ]);
      log(`Baseline: el esquema ya existía; ${primera.nombre} marcada como aplicada.`);
    }
  } finally {
    control.release();
  }

  const aplicadas: string[] = [];
  for (const m of migraciones) {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT pg_advisory_xact_lock(hashtext('ops.migracion'))`);
      const { rows: previa } = await c.query('SELECT mig_checksum FROM ops.migracion WHERE mig_nombre = $1', [m.nombre]);
      if (previa.length) {
        if (previa[0].mig_checksum !== m.checksum) {
          log(`AVISO: ${m.nombre} cambió después de aplicarse. Crea una migración nueva en lugar de editarla.`);
        }
        await c.query('COMMIT');
        continue;
      }
      await c.query(m.sql);
      await c.query('INSERT INTO ops.migracion (mig_nombre, mig_checksum) VALUES ($1, $2)', [m.nombre, m.checksum]);
      await c.query('COMMIT');
      aplicadas.push(m.nombre);
      log(`Migración aplicada: ${m.nombre}`);
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Falló la migración ${m.nombre}: ${(e as Error).message}`);
    } finally {
      c.release();
    }
  }
  return aplicadas;
}

import 'dotenv/config';
import { Pool } from 'pg';
import { sslPara, urlSinSslmode } from '../common/db/db.service';
import { migrar } from './migrator';

/**
 * `npm run migration:run`: aplica las migraciones SQL pendientes y termina.
 * Pensado para la base local (Docker, puerto 5555) y CI. Con una base que ya tiene el esquema
 * (producción/staging) solo registraría el baseline en ops.migracion: aun así, NO lo ejecutes
 * contra Neon ni producción sin una decisión explícita.
 */
async function main() {
  const entorno = process.env.VERCEL_ENV;
  if (entorno && entorno !== 'production') {
    console.warn(`Build de ${entorno}: no se aplican migraciones.`);
    return;
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL.');
  const pool = new Pool({ connectionString: urlSinSslmode(url), ssl: sslPara(url, process.env.DB_SSL), max: 1 });
  try {
    const aplicadas = await migrar(pool, (m) => console.warn(m));
    console.warn(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'La base ya está al día (sin migraciones pendientes).');
  } finally {
    await pool.end();
  }
}

main().catch((e: Error) => {
  console.error('Error al aplicar migraciones:', e.message);
  process.exit(1);
});

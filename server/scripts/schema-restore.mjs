// Restaura BASE-DATOS-COMPLETA.sql contra el DATABASE_URL que venga en el
// entorno (local Docker por defecto, o Neon/producción si se pasa distinto).
import fs from 'fs';
import pg from 'pg';

const DB_URL = process.env.DATABASE_URL ?? 'postgres://postgres:salycanela_dev@localhost:5555/salycanela';
const SQL_PATH = process.argv[2] ?? '../../sql/BASE-DATOS-COMPLETA.sql';

const sql = fs.readFileSync(new URL(SQL_PATH, import.meta.url), 'utf8');
const client = new pg.Client({ connectionString: DB_URL, ssl: DB_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });

await client.connect();
console.log('Conectado a', new URL(DB_URL).host);
try {
  await client.query(sql); // protocolo simple: Postgres ejecuta todo el script en orden, igual que psql -f
  console.log('Esquema restaurado OK.');
} catch (e) {
  console.error('ERROR restaurando esquema:', e.message);
  process.exitCode = 1;
}
await client.end();

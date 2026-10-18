// Exporta TODOS los datos de la base de producción actual (Supabase) a JSON, en UNA transacción
// READ ONLY con REPEATABLE READ: es imposible escribir en producción y todas las tablas salen de la
// misma foto (consistente aunque alguien estuviera usando el sistema).
//
// Uso:  node export-produccion.mjs <archivo-con-SUPABASE_DB_URL> <carpeta-destino>
// El archivo de credenciales es local (nunca en el repo): una línea SUPABASE_DB_URL=postgres://...
import fs from 'fs';
import path from 'path';
import pg from 'pg';

const [credFile, outDir] = process.argv.slice(2);
if (!credFile || !outDir) { console.error('Uso: node export-produccion.mjs <credenciales.env> <carpeta>'); process.exit(1); }
const env = Object.fromEntries(fs.readFileSync(credFile, 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const URL_SB = env.SUPABASE_DB_URL;
if (!URL_SB) { console.error('Falta SUPABASE_DB_URL en', credFile); process.exit(1); }

fs.mkdirSync(outDir, { recursive: true });
const client = new pg.Client({ connectionString: URL_SB, ssl: /localhost|127.0.0.1/.test(URL_SB) ? false : { rejectUnauthorized: false } });
await client.connect();
console.log('Conectado a', new URL(URL_SB).host, '(solo lectura)');

await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
try {
  const { rows: tablas } = await client.query(`
    SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`);
  const manifest = { fecha_respaldo: new Date().toISOString(), origen: new URL(URL_SB).host, tablas: {} };
  for (const { table_name: t } of tablas) {
    const { rows } = await client.query(`SELECT * FROM public.${pg.escapeIdentifier(t)}`);
    fs.writeFileSync(path.join(outDir, `${t}.json`), JSON.stringify(rows, null, 1));
    manifest.tablas[t] = { filas: rows.length };
    console.log(`${t}: ${rows.length}`);
  }
  const { rows: [dinero] } = await client.query(`
    SELECT (SELECT round(sum(fact_total),2) FROM facturas) AS facturas_total,
           (SELECT round(sum(pago_monto - pago_cambio),2) FROM pagos) AS pagos_netos,
           (SELECT round(sum(gast_monto),2) FROM gastos) AS gastos_total,
           (SELECT round(sum(ped_total),2) FROM pedidos) AS pedidos_total,
           (SELECT max(ped_created_at) FROM pedidos) AS ultimo_pedido`);
  manifest.dinero = dinero;
  fs.writeFileSync(path.join(outDir, '_manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('\nTotales de dinero:', dinero);
} finally {
  await client.query('ROLLBACK'); // transacción de solo lectura: no hay nada que confirmar
  await client.end();
}

// Carga el respaldo de export-produccion.mjs en la base NUEVA de producción (vacía).
// 1) Crea el esquema con 001_modelo_salycanela.sql (solo si la base está vacía; si ya tiene datos, se detiene).
// 2) Vacía las tablas que vienen en el respaldo (quita los datos de ejemplo del esquema).
// 3) Inserta cada tabla con sus IDs exactos, en orden de dependencias, solo con columnas que existen en ambos lados.
// 4) Recalibra las secuencias y compara conteos y totales de dinero contra el manifest.
//
// Uso:  node import-produccion.mjs <archivo-con-PROD_DATABASE_URL> <carpeta-del-respaldo>
import fs from 'fs';
import path from 'path';
import pg from 'pg';

const [credFile, dir] = process.argv.slice(2);
if (!credFile || !dir) { console.error('Uso: node import-produccion.mjs <credenciales.env> <carpeta>'); process.exit(1); }
const env = Object.fromEntries(fs.readFileSync(credFile, 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const URL_PROD = env.PROD_DATABASE_URL;
if (!URL_PROD) { console.error('Falta PROD_DATABASE_URL en', credFile); process.exit(1); }
if (env.SUPABASE_DB_URL && new URL(env.SUPABASE_DB_URL).host === new URL(URL_PROD).host) { console.error('PROD_DATABASE_URL apunta a Supabase: abortado.'); process.exit(1); }

const manifest = JSON.parse(fs.readFileSync(path.join(dir, '_manifest.json'), 'utf8'));
const ESQUEMA = fs.readFileSync(new URL('../../backend/src/database/sql/001_modelo_salycanela.sql', import.meta.url), 'utf8');

const client = new pg.Client({ connectionString: URL_PROD, ssl: /localhost|127.0.0.1/.test(URL_PROD) ? false : { rejectUnauthorized: false } });
await client.connect();
console.log('Conectado a', new URL(URL_PROD).host);

// 1) Esquema (solo en una base vacía)
const { rows: [{ existe }] } = await client.query(`SELECT to_regclass('public.usuarios') IS NOT NULL AS existe`);
if (existe) {
  const { rows: [{ n }] } = await client.query('SELECT count(*)::int AS n FROM pedidos');
  if (n > 0 && !process.argv.includes('--reemplazar')) { console.error(`La base ya tiene ${n} pedidos: abortado (usa --reemplazar si es intencional).`); process.exit(1); }
} else {
  await client.query(ESQUEMA);
  console.log('Esquema creado (001_modelo_salycanela.sql).');
}

// Tablas del respaldo que existen en la base nueva, en orden de dependencias (padres primero)
const { rows: destino } = await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`);
const enDestino = new Set(destino.map((r) => r.table_name));
// Sesiones del sistema viejo: no se traspasan (el nuevo usa sesion_jwt; el personal vuelve a iniciar sesión)
const EXCLUIR = new Set(['sesiones_staff']);
const tablas = Object.keys(manifest.tablas).filter((t) => enDestino.has(t) && !EXCLUIR.has(t));
const omitidas = Object.keys(manifest.tablas).filter((t) => !enDestino.has(t));
const { rows: fks } = await client.query(`
  SELECT tc.table_name AS hijo, ccu.table_name AS padre
    FROM information_schema.table_constraints tc
    JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
   WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`);
const orden = [];
const pendientes = new Set(tablas);
while (pendientes.size) {
  const listas = [...pendientes].filter((t) => !fks.some((f) => f.hijo === t && f.padre !== t && pendientes.has(f.padre)));
  if (!listas.length) { orden.push(...pendientes); break; } // ciclo: el resto al final (con FKs diferibles)
  listas.sort().forEach((t) => { orden.push(t); pendientes.delete(t); });
}

await client.query('BEGIN');
try {
  // 2) Vacía las tablas que se van a cargar (los datos de ejemplo del esquema)
  await client.query(`TRUNCATE ${orden.map((t) => pg.escapeIdentifier(t)).join(', ')} RESTART IDENTITY CASCADE`);

  // Triggers propios (auditoría, stock, etc.) apagados durante la carga: los datos ya vienen
  // procesados de producción; si se disparan, duplicarían auditoría o volverían a descontar stock.
  for (const t of destino.map((r) => r.table_name)) await client.query(`ALTER TABLE ${pg.escapeIdentifier(t)} DISABLE TRIGGER USER`);

  // 3) Carga
  const resumen = [];
  for (const t of orden) {
    const filas = JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), 'utf8'));
    if (!filas.length) { resumen.push([t, 0, 0]); continue; }
    const { rows: cols } = await client.query(
      `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`, [t]);
    const tipos = Object.fromEntries(cols.map((c) => [c.column_name, c.data_type]));
    const usar = Object.keys(filas[0]).filter((c) => c in tipos);
    const sinUsar = Object.keys(filas[0]).filter((c) => !(c in tipos));
    if (sinUsar.length) console.log(`  ${t}: columnas sin destino (se omiten): ${sinUsar.join(', ')}`);
    const valor = (v, c) => (v != null && typeof v === 'object' && /json/.test(tipos[c]) ? JSON.stringify(v) : v);
    for (let i = 0; i < filas.length; i += 200) {
      const lote = filas.slice(i, i + 200);
      const params = [];
      const tuplas = lote.map((f) => `(${usar.map((c) => { params.push(valor(f[c], c)); return `$${params.length}`; }).join(', ')})`);
      await client.query(`INSERT INTO ${pg.escapeIdentifier(t)} (${usar.map((c) => pg.escapeIdentifier(c)).join(', ')}) OVERRIDING SYSTEM VALUE VALUES ${tuplas.join(', ')}`, params);
    }
    resumen.push([t, filas.length, filas.length]);
  }

  for (const t of destino.map((r) => r.table_name)) await client.query(`ALTER TABLE ${pg.escapeIdentifier(t)} ENABLE TRIGGER USER`);

  // 4) Secuencias: las propias del modelo (prefijo + número) y las de columnas serial/identity
  await client.query(`
    DO $$
    DECLARE r record; v_max bigint;
    BEGIN
      FOR r IN SELECT * FROM (VALUES
        ('pedidos','ped_id','seq_ped','ped'), ('detalle_pedidos','detped_id','seq_detped','detped'),
        ('historial_pedido','hist_id','seq_hist','hist'), ('facturas','fact_id','seq_fact','fact'),
        ('detalle_facturas','detfact_id','seq_detfact','detfact'), ('pagos','pago_id','seq_pago','pago'),
        ('usuarios','usu_id','seq_usu','usu'), ('roles','rol_id','seq_rol','rol'),
        ('categorias','cat_id','seq_cat','cat'), ('ingredientes','ing_id','seq_ing','ing'),
        ('platos','plat_id','seq_plat','plat'), ('plato_ingredientes','pling_id','seq_pling','pling'),
        ('mesas','mes_id','seq_mes','mes'), ('gastos','gast_id','seq_gast','gast'),
        ('empleados','emp_id','seq_emp','emp'), ('metodos_pago','metodo_id','seq_met','met'),
        ('productos','prod_id','seq_prod','prod'), ('det_exclusiones','excl_id','seq_excl','excl'),
        ('mensajes','mens_id','seq_mens','mens')
      ) AS t(tab, col, seq, pref) LOOP
        BEGIN
          EXECUTE format('SELECT max(substring(%I from %L)::bigint) FROM %I WHERE %I ~ %L',
            r.col, '[0-9]+$', r.tab, r.col, '^' || r.pref || '[0-9]+$') INTO v_max;
          IF v_max IS NOT NULL THEN PERFORM setval(r.seq, v_max, true); END IF;
        EXCEPTION WHEN others THEN NULL;
        END;
      END LOOP;
      SELECT max(NULLIF(regexp_replace(fact_numero, '[^0-9]', '', 'g'), ''))::bigint INTO v_max FROM facturas;
      IF v_max IS NOT NULL THEN PERFORM setval('seq_fact_numero', v_max, true); END IF;
      FOR r IN
        SELECT c.table_name, c.column_name, pg_get_serial_sequence(format('public.%I', c.table_name), c.column_name) AS seq
          FROM information_schema.columns c
         WHERE c.table_schema = 'public' AND pg_get_serial_sequence(format('public.%I', c.table_name), c.column_name) IS NOT NULL
      LOOP
        EXECUTE format('SELECT max(%I)::bigint FROM %I', r.column_name, r.table_name) INTO v_max;
        IF v_max IS NOT NULL THEN PERFORM setval(r.seq, v_max, true); END IF;
      END LOOP;
    END $$;`);

  // Verificación antes de confirmar: conteos y dinero idénticos al respaldo
  let mal = 0;
  for (const t of orden) {
    const { rows: [{ n }] } = await client.query(`SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(t)}`);
    const esperado = manifest.tablas[t].filas;
    if (n !== esperado) { mal++; console.log(`FALTA ${t}: ${n}/${esperado}`); }
  }
  const { rows: [dinero] } = await client.query(`
    SELECT (SELECT round(sum(fact_total),2) FROM facturas) AS facturas_total,
           (SELECT round(sum(pago_monto - pago_cambio),2) FROM pagos) AS pagos_netos,
           (SELECT round(sum(gast_monto),2) FROM gastos) AS gastos_total,
           (SELECT round(sum(ped_total),2) FROM pedidos) AS pedidos_total`);
  for (const k of ['facturas_total', 'pagos_netos', 'gastos_total', 'pedidos_total']) {
    if (String(dinero[k] ?? '') !== String(manifest.dinero[k] ?? '')) { mal++; console.log(`DINERO distinto en ${k}: ${dinero[k]} vs ${manifest.dinero[k]}`); }
  }
  if (mal) throw new Error(`${mal} diferencias: no se confirma nada (ROLLBACK)`);
  await client.query('COMMIT');
  console.log(`\nOK: ${orden.length} tablas cargadas, conteos y dinero idénticos al respaldo.`, dinero);
  if (omitidas.length) console.log('Tablas del respaldo que no existen en el modelo nuevo (no se cargan):', omitidas.join(', '));
} catch (e) {
  await client.query('ROLLBACK');
  console.error('ERROR, nada se guardó:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}

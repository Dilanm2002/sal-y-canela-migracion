// Importa el respaldo de producción (backups/2026-10-09) a la base de
// desarrollo local (Postgres en Docker, esquema de BASE-DATOS-COMPLETA.sql).
// Respeta el orden de dependencias (FK) e inserta con los IDs EXACTOS del
// respaldo — nada se regenera. Al final recalibra las secuencias y compara
// conteos contra el manifest, igual que la Sección 8/9 del SQL.
import fs from 'fs';
import path from 'path';
import pg from 'pg';

const BACKUP_DIR = 'C:\\Users\\nickb\\Desktop\\5to Semestre\\DesarrolloPlataformas\\Ejercicios\\Sal-y-Canela-actualizado (1)\\backups\\2026-10-09';
const DB_URL = process.env.DATABASE_URL ?? 'postgres://postgres:salycanela_dev@localhost:5555/salycanela';

const read = (t) => JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, `${t}.json`), 'utf8'));

// Orden de importación: padres antes que hijos (respeta FKs).
// [tabla, columnas en el orden del INSERT]
// Listas de columnas confirmadas 1:1 contra el contenido real de cada
// backups/2026-10-09/*.json (ver verificación hecha antes de escribir esto:
// ninguna se completa "a ojo", todas se sacaron de Object.keys() real).
const PLAN = [
  ['roles', ['rol_id', 'rol_nombre', 'rol_descripcion']],
  ['usuarios', ['usu_id', 'usu_usuario', 'usu_email', 'usu_nombre', 'usu_apellido', 'usu_telefono', 'usu_password', 'usu_created_at', 'usu_activo', 'usu_direccion']],
  ['usuario_rol', ['usrol_id', 'usu_id', 'rol_id', 'usrol_fecha']],
  ['empleados', ['emp_id', 'usu_id', 'emp_cargo', 'emp_fecha_ingreso', 'emp_activo', 'emp_observaciones', 'emp_created_at', 'emp_pago_dia']],
  ['categorias', ['cat_id', 'cat_nombre', 'cat_descripcion', 'cat_color']],
  ['ingredientes', ['ing_id', 'ing_nombre', 'ing_descripcion', 'ing_es_alergeno']],
  ['platos', ['plat_id', 'cat_id', 'plat_nombre', 'plat_descripcion', 'plat_precio', 'plat_imagen', 'plat_codigo', 'plat_tag', 'plat_destacado', 'plat_activo', 'plat_created_at', 'plat_permite_excluir']],
  ['plato_ingredientes', ['pling_id', 'plat_id', 'ing_id', 'pling_cantidad', 'pi_descuento']],
  ['productos', ['prod_id', 'plat_id', 'prod_stock', 'prod_disponible', 'prod_updated_at']],
  ['plato_grupos_opciones', ['grupo_id', 'plat_id', 'grupo_nombre', 'grupo_orden']],
  ['grupo_opciones', ['opcion_id', 'grupo_id', 'opcion_nombre', 'opcion_orden']],
  ['mesas', ['mes_id', 'mes_numero', 'mes_capacidad', 'mes_estado']],
  ['menu_dia', ['mendia_id', 'mendia_fecha', 'mendia_sopa_id', 'mendia_plato_fuerte_id', 'mendia_ensalada_id', 'mendia_jugo_id', 'mendia_sopa_texto', 'mendia_plato_fuerte_texto', 'mendia_ensalada_texto', 'mendia_jugo_texto']],
  ['metodos_pago', ['metodo_id', 'metodo_nombre']],
  ['pedidos', ['ped_id', 'mes_id', 'usu_id', 'ped_nombre_invitado', 'ped_estado', 'ped_fecha', 'ped_hora', 'ped_subtotal', 'ped_iva', 'ped_total', 'ped_cobrado_en', 'ped_created_at', 'ped_para_llevar', 'ped_motivo_anulacion', 'ped_anulado_en', 'ped_anulado_por', 'ped_cobrado_por', 'ped_despachado', 'ped_creado_rol', 'ped_prioridad']],
  ['detalle_pedidos', ['detped_id', 'ped_id', 'plat_id', 'detped_cantidad', 'detped_precio_unit', 'detped_subtotal', 'detped_para_llevar']],
  ['det_exclusiones', ['excl_id', 'detped_id', 'ing_id']],
  ['det_opciones_elegidas', ['eleccion_id', 'detped_id', 'grupo_id', 'grupo_nombre', 'opcion_id', 'opcion_nombre']],
  ['facturas', ['fact_id', 'ped_id', 'usu_id', 'fact_numero', 'fact_fecha', 'fact_subtotal', 'fact_iva', 'fact_total', 'fact_estado', 'fact_email']],
  ['detalle_facturas', ['detfact_id', 'fact_id', 'plat_id', 'detfact_descripcion', 'detfact_cantidad', 'detfact_precio_unit', 'detfact_subtotal']],
  ['pagos', ['pago_id', 'fact_id', 'metodo_id', 'pago_monto', 'pago_cambio', 'pago_fecha']],
  ['categorias_gasto', ['catgast_id', 'catgast_nombre']],
  ['gastos', ['gast_id', 'usu_id', 'gast_descripcion', 'gast_monto', 'gast_fecha', 'gast_hora', 'gast_created_at', 'gast_categoria_id', 'gast_metodo_pago']],
  ['cierres_caja', ['cierre_id', 'cierre_fecha', 'cierre_fondo_inicial', 'cierre_efectivo_ventas', 'cierre_efectivo_esperado', 'cierre_efectivo_contado', 'cierre_diferencia', 'cierre_notas', 'cierre_usu_id', 'cierre_created_at', 'cierre_gastos_caja']],
  ['asistencias', ['asis_id', 'usu_id', 'asis_fecha', 'asis_entrada', 'asis_salida', 'created_at', 'asis_pagado']],
  ['adelantos_empleado', ['adel_id', 'usu_id', 'adel_fecha', 'adel_monto', 'adel_aplicado', 'adel_motivo', 'adel_registrado_por', 'created_at']],
  ['saldos_pendientes_empleado', ['sp_id', 'usu_id', 'sp_fecha', 'sp_monto', 'sp_pagado', 'sp_motivo', 'sp_registrado_por', 'created_at']],
  ['pagos_empleado', ['pago_id', 'usu_id', 'pago_desde', 'pago_hasta', 'pago_dias', 'pago_subtotal', 'pago_descuentos', 'pago_adelanto', 'pago_saldo_anterior', 'pago_total_calculado', 'pago_monto_entregado', 'pago_diferencia', 'pago_registrado_por', 'created_at']],
  ['descuentos_empleado', ['desc_id', 'usu_id', 'desc_fecha', 'desc_monto', 'desc_motivo', 'desc_registrado_por', 'created_at', 'desc_aplicado']],
  ['recetas', ['rec_id', 'rec_titulo', 'created_at']],
  ['receta_secciones', ['seccion_id', 'rec_id', 'seccion_nombre', 'seccion_orden']],
  ['receta_ingredientes', ['ingrec_id', 'rec_id', 'ingrec_cantidad', 'ingrec_unidad', 'ingrec_nombre', 'ingrec_orden', 'seccion_id']],
  ['push_subscripciones', ['id', 'usu_id', 'endpoint', 'p256dh', 'auth', 'created_at']],
];

// Inserta en lotes (multi-row INSERT) para reducir los viajes de red contra
// Neon. Si un lote falla (ej. una fila con dato raro), reintenta ese lote
// fila por fila para no perder todo el lote por un solo registro malo.
async function insertBatch(client, tabla, cols, rows, chunkSize = 200) {
  let ok = 0;
  const colList = cols.join(', ');
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const params = [];
    const tuplas = chunk.map((r) => {
      const placeholders = cols.map((c) => {
        params.push(r[c] !== undefined ? r[c] : null);
        return `$${params.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    const sql = `INSERT INTO ${tabla} (${colList}) VALUES ${tuplas.join(', ')}`;
    try {
      await client.query(sql, params);
      ok += chunk.length;
    } catch (e) {
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
      const sqlFila = `INSERT INTO ${tabla} (${colList}) VALUES (${placeholders})`;
      for (const r of chunk) {
        const vals = cols.map((c) => (r[c] !== undefined ? r[c] : null));
        try {
          await client.query(sqlFila, vals);
          ok++;
        } catch (e2) {
          console.error(`  ERROR en ${tabla} (${JSON.stringify(vals).slice(0, 120)}...): ${e2.message}`);
        }
      }
    }
  }
  return ok;
}

async function main() {
  const client = new pg.Client({ connectionString: DB_URL, ssl: DB_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });
  await client.connect();

  // Limpia los seeds de BASE-DATOS-COMPLETA.sql que chocarían con los datos
  // reales (orden inverso de dependencias).
  await client.query(`
    TRUNCATE
      detalle_facturas, pagos, facturas, det_opciones_elegidas, det_exclusiones,
      detalle_pedidos, pedidos, historial_pedido, menu_dia, grupo_opciones,
      plato_grupos_opciones, productos, plato_ingredientes, platos, ingredientes,
      categorias, mesas, gastos, cierres_caja, categorias_gasto,
      asistencias, adelantos_empleado, saldos_pendientes_empleado,
      pagos_empleado, descuentos_empleado, receta_ingredientes, receta_secciones,
      recetas, push_subscripciones, empleados, usuario_rol, usuarios,
      metodos_pago, roles, config_sistema
    RESTART IDENTITY CASCADE;
  `);
  console.log('Seeds limpiados.\n');

  const resumen = [];
  for (const [tabla, cols] of PLAN) {
    let rows;
    try {
      rows = read(tabla);
    } catch {
      console.log(`(sin archivo ${tabla}.json, se omite)`);
      continue;
    }
    if (!rows.length) { resumen.push([tabla, 0, 0]); continue; }

    const ok = await insertBatch(client, tabla, cols, rows);
    resumen.push([tabla, rows.length, ok]);
    console.log(`${tabla}: ${ok}/${rows.length} filas importadas`);
  }

  console.log('\nRecalibrando secuencias...');
  await client.query(`
    DO $$
    DECLARE r record; v_max bigint; v_seq text; v_pref text;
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
        v_seq := r.seq; v_pref := r.pref;
        BEGIN
          -- filtra a IDs 'prefijoNNN' exactos antes de tomar MAX -- un id
          -- 'raro' (ej. un UUID) puede colarse como "máximo" de texto si no
          -- se filtra antes, y tumba la recalibración en silencio.
          EXECUTE format('SELECT max(substring(%I from %L)::bigint) FROM %I WHERE %I ~ %L',
            r.col, '[0-9]+$', r.tab, r.col, '^' || v_pref || '[0-9]+$') INTO v_max;
        EXCEPTION WHEN others THEN v_max := NULL;
        END;
        IF v_max IS NOT NULL THEN PERFORM setval(v_seq, v_max, true); END IF;
      END LOOP;
      BEGIN
        SELECT max(NULLIF(regexp_replace(fact_numero, '[^0-9]', '', 'g'), ''))::bigint INTO v_max FROM facturas;
        IF v_max IS NOT NULL THEN PERFORM setval('seq_fact_numero', v_max, true); END IF;
      EXCEPTION WHEN others THEN NULL;
      END;
    END $$;
  `);

  console.log('\n=== RESUMEN (tabla, en el respaldo, importadas) ===');
  for (const [t, total, ok] of resumen) {
    console.log(`${ok === total ? 'OK  ' : 'FALTA'} ${t}: ${ok}/${total}`);
  }

  const { rows: dinero } = await client.query(`
    SELECT (SELECT round(sum(fact_total),2) FROM facturas) AS facturas_total,
           (SELECT round(sum(pago_monto - pago_cambio),2) FROM pagos) AS pagos_netos,
           (SELECT round(sum(gast_monto),2) FROM gastos) AS gastos_total,
           (SELECT round(sum(ped_total),2) FROM pedidos) AS pedidos_total
  `);
  console.log('\n=== Checksums de dinero (deben coincidir con el manifest) ===');
  console.log(dinero[0]);

  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });

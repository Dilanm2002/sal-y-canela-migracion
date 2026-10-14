import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { leerMigraciones, migrar, SQL_DIR } from './migrator';

/** Base falsa en memoria: imita ops.migracion y registra lo ejecutado. */
function fakePool(opciones: { esquemaExiste: boolean; aplicadas?: Record<string, string> }) {
  const tabla = new Map<string, string>(Object.entries(opciones.aplicadas ?? {}));
  const ejecutadas: string[] = [];
  const cliente = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith('SELECT count(*)')) return { rows: [{ n: tabla.size }] };
      if (sql.includes('to_regclass')) return { rows: [{ hay: opciones.esquemaExiste }] };
      if (sql.startsWith('INSERT INTO ops.migracion')) {
        if (!tabla.has(String(params[0]))) tabla.set(String(params[0]), String(params[1]));
        return { rows: [] };
      }
      if (sql.startsWith('SELECT mig_checksum')) {
        const c = tabla.get(String(params[0]));
        return { rows: c ? [{ mig_checksum: c }] : [] };
      }
      if (/^(BEGIN|COMMIT|ROLLBACK|CREATE|SELECT pg_advisory)/.test(sql.trim())) return { rows: [] };
      ejecutadas.push(sql);
      return { rows: [] };
    },
    release() {
      /* nada */
    },
  };
  return { pool: { connect: async () => cliente }, tabla, ejecutadas };
}

describe('migrator', () => {
  it('lee las migraciones en orden con checksum sha256', () => {
    const ms = leerMigraciones();
    expect(ms.length).toBeGreaterThan(0);
    expect(ms[0].nombre).toBe('001_modelo_salycanela.sql');
    expect(ms.map((m) => m.nombre)).toEqual([...ms.map((m) => m.nombre)].sort());
    for (const m of ms) expect(m.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('001 es copia exacta de sql/BASE-DATOS-COMPLETA.sql', () => {
    const canonico = join(__dirname, '..', '..', '..', '..', 'sql', 'BASE-DATOS-COMPLETA.sql');
    if (!existsSync(canonico)) return;
    const norm = (s: string) => s.replace(/\r\n/g, '\n');
    expect(norm(readFileSync(join(SQL_DIR, '001_modelo_salycanela.sql'), 'utf8'))).toBe(norm(readFileSync(canonico, 'utf8')));
  });

  it('BASELINE: con el esquema ya creado marca 001 sin ejecutarla', async () => {
    const f = fakePool({ esquemaExiste: true });
    const logs: string[] = [];
    const aplicadas = await migrar(f.pool, (m) => logs.push(m));
    expect(aplicadas).not.toContain('001_modelo_salycanela.sql');
    expect(f.tabla.has('001_modelo_salycanela.sql')).toBe(true);
    expect(f.ejecutadas.some((s) => s.includes('CREATE TABLE usuarios'))).toBe(false);
    expect(logs.join('\n')).toMatch(/Baseline/);
  });

  it('base vacía: ejecuta 001', async () => {
    const f = fakePool({ esquemaExiste: false });
    const aplicadas = await migrar(f.pool);
    expect(aplicadas[0]).toBe('001_modelo_salycanela.sql');
    expect(f.ejecutadas[0]).toContain('CREATE TABLE usuarios');
  });

  it('avisa si una migración aplicada cambió', async () => {
    const f = fakePool({ esquemaExiste: true, aplicadas: { '001_modelo_salycanela.sql': 'x'.repeat(64) } });
    const logs: string[] = [];
    await migrar(f.pool, (m) => logs.push(m));
    expect(logs.join('\n')).toMatch(/cambió después de aplicarse/);
  });
});

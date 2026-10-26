// Crea una cuenta de prueba por cada rol (administrador, cajero, mesero,
// cocinero) directo en el DATABASE_URL que venga en el entorno — para poder
// probar el staging por interfaz sin conocer las contraseñas reales de las
// cuentas migradas de producción.
import pg from 'pg';
import bcrypt from 'bcryptjs';

const DB_URL = process.env.DATABASE_URL ?? 'postgres://postgres:salycanela_dev@localhost:5555/salycanela';
// La contraseña de las cuentas QA no va en el código: se pasa por variable de entorno
const PASSWORD = process.env.QA_PASSWORD;
if (!PASSWORD || PASSWORD.length < 10) { console.error('Define QA_PASSWORD (mínimo 10 caracteres)'); process.exit(1); }

const CUENTAS = [
  { usuario: 'qa_admin', nombre: 'QA Admin', roles: ['administrador'] },
  { usuario: 'qa_cajero', nombre: 'QA Cajero', roles: ['cajero'] },
  { usuario: 'qa_mesero', nombre: 'QA Mesero', roles: ['mesero'] },
  { usuario: 'qa_cocinero', nombre: 'QA Cocinero', roles: ['cocinero'] },
];

async function main() {
  const client = new pg.Client({ connectionString: DB_URL, ssl: DB_URL.includes('neon.tech') ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  console.log('Conectado a', new URL(DB_URL).host);

  const hash = await bcrypt.hash(PASSWORD, 10);

  for (const c of CUENTAS) {
    const existente = await client.query('SELECT usu_id FROM usuarios WHERE usu_usuario = $1', [c.usuario]);
    let usuId;
    if (existente.rows.length) {
      usuId = existente.rows[0].usu_id;
      await client.query('UPDATE usuarios SET usu_password = $1, usu_activo = true WHERE usu_id = $2', [hash, usuId]);
      await client.query('DELETE FROM usuario_rol WHERE usu_id = $1', [usuId]);
    } else {
      const r = await client.query(
        `INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,$2,$3) RETURNING usu_id`,
        [c.usuario, c.nombre, hash],
      );
      usuId = r.rows[0].usu_id;
    }
    for (const rol of c.roles) {
      await client.query(
        `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text||$1||$2),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`,
        [usuId, rol],
      );
    }
    console.log(`OK  ${c.usuario.padEnd(14)} (${c.roles.join(',')})  usu_id=${usuId}`);
  }

  console.log('\nContraseña para todas:', PASSWORD);
  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });

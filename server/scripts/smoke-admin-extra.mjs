import { buildApp } from '../src/app.ts';
import { one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const app = buildApp();
await app.ready();
const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.statusCode < 400 ? (Array.isArray(j(r)) ? `[${j(r).length} filas] ${JSON.stringify(j(r).slice(0,1))}` : JSON.stringify(j(r))) : r.payload);

async function crearUsuario(roles) {
  const usuario = 'qa3_' + randomUUID().slice(0, 8);
  const hash = await bcrypt.hash('abcd1234', 10);
  const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA3',$2) RETURNING usu_id`, [usuario, hash]);
  for (const rol of roles) {
    await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [u.usu_id, rol]);
  }
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'abcd1234' } });
  return j(r).token;
}

const admin = await crearUsuario(['administrador']);
const H = { authorization: `Bearer ${admin}` };

show('GET /customers', await app.inject({ method: 'GET', url: '/api/v1/customers', headers: H }));
show('GET /gastos/categorias', await app.inject({ method: 'GET', url: '/api/v1/gastos/categorias', headers: H }));

await app.close();
process.exit(0);

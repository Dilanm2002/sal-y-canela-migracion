import { buildApp } from '../src/app.ts';
import { many, one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const app = buildApp();
await app.ready();
const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.statusCode < 400 ? (Array.isArray(j(r)) ? `[${j(r).length} filas]` : j(r)) : r.payload);

async function crearUsuario(roles) {
  const usuario = 'qa2_' + randomUUID().slice(0, 8);
  const hash = await bcrypt.hash('abcd1234', 10);
  const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA2',$2) RETURNING usu_id`, [usuario, hash]);
  for (const rol of roles) {
    await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [u.usu_id, rol]);
  }
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'abcd1234' } });
  return j(r).token;
}

const admin = await crearUsuario(['administrador']);
const cajero = await crearUsuario(['cajero']);

console.log('--- CATÁLOGO (público, sin token) ---');
show('GET /categorias', await app.inject({ method: 'GET', url: '/api/v1/categorias' }));
show('GET /platos', await app.inject({ method: 'GET', url: '/api/v1/platos' }));
show('GET /mesas', await app.inject({ method: 'GET', url: '/api/v1/mesas' }));
show('GET /ingredientes', await app.inject({ method: 'GET', url: '/api/v1/ingredientes' }));

console.log('\n--- CATÁLOGO escritura (admin) ---');
let r = await app.inject({ method: 'POST', url: '/api/v1/categorias', headers: { authorization: `Bearer ${admin}` }, payload: { nombre: 'Categoría QA', color: '#123456' } });
show('POST /categorias', r);
r = await app.inject({ method: 'POST', url: '/api/v1/platos', headers: { authorization: `Bearer ${admin}` }, payload: { nombre: 'Plato QA', precio: 3.5, stockInicial: 10 } });
show('POST /platos', r);
const platId = j(r).plat_id;
r = await app.inject({ method: 'PATCH', url: `/api/v1/platos/${platId}/stock`, headers: { authorization: `Bearer ${admin}` }, payload: { stock: 25 } });
show('PATCH stock', r);
r = await app.inject({ method: 'POST', url: '/api/v1/platos', headers: { authorization: `Bearer ${cajero}` }, payload: { nombre: 'No debería crear', precio: 1 } });
show('POST /platos sin permiso (debe ser 403)', r);

console.log('\n--- GASTOS / CAJA ---');
r = await app.inject({ method: 'POST', url: '/api/v1/gastos', headers: { authorization: `Bearer ${cajero}` }, payload: { descripcion: 'Compra QA', monto: 12.5, metodoPago: 'efectivo' } });
show('POST /gastos', r);
r = await app.inject({ method: 'GET', url: '/api/v1/cash/summary', headers: { authorization: `Bearer ${cajero}` } });
show('GET /cash/summary', r);
r = await app.inject({ method: 'POST', url: '/api/v1/cash/close', headers: { authorization: `Bearer ${cajero}` }, payload: { fecha: new Date().toISOString().slice(0,10), fondoInicial: 20, efectivoContado: 15 } });
show('POST /cash/close', r);

console.log('\n--- MENSAJES ---');
r = await app.inject({ method: 'POST', url: '/api/v1/messages', payload: { nombre: 'Prueba QA', email: 'qa@test.com', mensaje: 'Este es un mensaje de prueba de más de diez caracteres.' } });
show('POST /messages (público)', r);
r = await app.inject({ method: 'GET', url: '/api/v1/messages', headers: { authorization: `Bearer ${cajero}` } });
show('GET /messages (admin/cajero)', r);
r = await app.inject({ method: 'GET', url: '/api/v1/messages/unread-count', headers: { authorization: `Bearer ${cajero}` } });
show('GET /messages/unread-count', r);

console.log('\n--- EMPLEADOS ---');
r = await app.inject({ method: 'GET', url: '/api/v1/employees', headers: { authorization: `Bearer ${cajero}` } });
show('GET /employees (10 reales, sin admins)', r);
r = await app.inject({ method: 'POST', url: '/api/v1/employees', headers: { authorization: `Bearer ${admin}` }, payload: { usuario: 'qa_emp_' + randomUUID().slice(0,6), password: 'abcd1234', nombre: 'Empleado QA', roles: ['mesero'], cargo: 'Mesero' } });
show('POST /employees', r);

console.log('\n--- REPORTES ---');
r = await app.inject({ method: 'GET', url: '/api/v1/reports/sales', headers: { authorization: `Bearer ${cajero}` } });
show('GET /reports/sales', r);
r = await app.inject({ method: 'GET', url: '/api/v1/reports/top-products', headers: { authorization: `Bearer ${cajero}` } });
show('GET /reports/top-products', r);
r = await app.inject({ method: 'GET', url: '/api/v1/reports/export.xlsx', headers: { authorization: `Bearer ${cajero}` } });
console.log('GET /reports/export.xlsx:', r.statusCode, r.headers['content-type'], `${r.rawPayload?.length ?? 0} bytes`);

await app.close();
console.log('\nOK — smoke test de todos los módulos terminado.');

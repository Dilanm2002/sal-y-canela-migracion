import { buildApp } from '../src/app.ts';
import { many, one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const app = buildApp();
await app.ready();
const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.statusCode < 400 ? j(r) : r.payload);

async function crearUsuario(roles) {
  const usuario = 'qa4_' + randomUUID().slice(0, 8);
  const hash = await bcrypt.hash('abcd1234', 10);
  const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA4',$2) RETURNING usu_id`, [usuario, hash]);
  for (const rol of roles) await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [u.usu_id, rol]);
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'abcd1234' } });
  return j(r).token;
}

const admin = await crearUsuario(['administrador']);
const cajero = await crearUsuario(['cajero']);

console.log('--- RECETAS ---');
let r = await app.inject({
  method: 'POST', url: '/api/v1/recipes', headers: { authorization: `Bearer ${admin}` },
  payload: { titulo: 'Receta QA', secciones: [{ nombre: 'Base', ingredientes: [{ nombre: 'Arroz', cantidad: '200g' }, { nombre: 'Sal', cantidad: '1 pizca' }] }] },
});
show('POST /recipes', r);
const recId = j(r).rec_id;
r = await app.inject({ method: 'GET', url: `/api/v1/recipes/${recId}`, headers: { authorization: `Bearer ${cajero}` } });
show('GET /recipes/:id', r);
r = await app.inject({ method: 'GET', url: '/api/v1/recipes', headers: { authorization: `Bearer ${cajero}` } });
console.log('GET /recipes:', r.statusCode, `[${j(r).length} recetas]`);

console.log('\n--- DIVIDIR PEDIDO ---');
const [plato] = await many("SELECT plat_id, plat_precio FROM platos WHERE plat_activo LIMIT 1");
r = await app.inject({ method: 'POST', url: '/api/v1/pedidos', headers: { authorization: `Bearer ${cajero}` }, payload: { items: [{ plat_id: plato.plat_id, cantidad: 5 }] } });
const pedId = j(r).pedId;
console.log('pedido original (5 unidades):', pedId, j(r).ped_total);

const [linea] = await many('SELECT detped_id FROM detalle_pedidos WHERE ped_id = $1', [pedId]);
r = await app.inject({ method: 'POST', url: `/api/v1/pedidos/${pedId}/dividir`, headers: { authorization: `Bearer ${cajero}` }, payload: { items: [{ detpedId: linea.detped_id, cantidad: 2 }] } });
show('POST /pedidos/:id/dividir (2 de las 5 unidades)', r);
const { pedIdNuevo } = j(r);

const original = await many('SELECT ped_total, (SELECT sum(detped_cantidad) FROM detalle_pedidos WHERE ped_id = pedidos.ped_id) AS unidades FROM pedidos WHERE ped_id = $1', [pedId]);
const nuevo = await many('SELECT ped_total, (SELECT sum(detped_cantidad) FROM detalle_pedidos WHERE ped_id = pedidos.ped_id) AS unidades FROM pedidos WHERE ped_id = $1', [pedIdNuevo]);
console.log('original después de dividir (debería quedar con 3):', original[0]);
console.log('nuevo pedido (debería tener 2):', nuevo[0]);
const esperadoOriginal = Math.round(Number(plato.plat_precio) * 3 * 100) / 100;
const esperadoNuevo = Math.round(Number(plato.plat_precio) * 2 * 100) / 100;
console.log('totales correctos?', Number(original[0].ped_total) === esperadoOriginal && Number(nuevo[0].ped_total) === esperadoNuevo);

await app.close();
console.log('\nOK — smoke test de recetas y dividir pedido terminado.');

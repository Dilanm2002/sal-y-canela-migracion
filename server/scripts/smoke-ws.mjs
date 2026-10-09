import { buildApp } from '../src/app.ts';
import { one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import WebSocket from 'ws';

const app = buildApp();
await app.listen({ port: 3099, host: '127.0.0.1' });
console.log('servidor real escuchando en :3099');

const j = (r) => JSON.parse(r.body);

async function crearUsuario(roles) {
  const usuario = 'qaws_' + randomUUID().slice(0, 8);
  const hash = await bcrypt.hash('abcd1234', 10);
  const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QAWS',$2) RETURNING usu_id`, [usuario, hash]);
  for (const rol of roles) await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`, [u.usu_id, rol]);
  const r = await fetch('http://127.0.0.1:3099/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, password: 'abcd1234' }) });
  return { usuId: u.usu_id, token: (await r.json()).token };
}

const mesero = await crearUsuario(['mesero']);
const cajero = await crearUsuario(['cajero']);

const ws = new WebSocket(`ws://127.0.0.1:3099/api/v1/ws?token=${mesero.token}`);
const eventos = [];
ws.on('message', (data) => eventos.push(JSON.parse(data.toString())));

await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
console.log('WS conectado.');
await new Promise((r) => setTimeout(r, 200));
console.log('mensaje de bienvenida:', eventos[0]);

// el cajero crea un pedido -> el mesero conectado debe recibir orders:changed
const [plato] = await (async () => { const r = await (await import('../src/db/pool.ts')).many("SELECT plat_id FROM platos WHERE plat_activo LIMIT 1"); return r; })();
const r = await fetch('http://127.0.0.1:3099/api/v1/pedidos', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cajero.token}` }, body: JSON.stringify({ items: [{ plat_id: plato.plat_id, cantidad: 1 }] }) });
console.log('pedido creado:', r.status);
await new Promise((res) => setTimeout(res, 300));

console.log('eventos recibidos por el mesero:', eventos.map((e) => e.canal));
console.log(eventos.find((e) => e.canal === 'orders:changed') ? '✅ orders:changed llegó por WS' : '❌ NO llegó orders:changed');

// llamado dirigido solo a este mesero
const r2 = await fetch('http://127.0.0.1:3099/api/v1/tables/call-waiter', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cajero.token}` }, body: JSON.stringify({ meseroId: mesero.usuId }) });
console.log('call-waiter:', r2.status, await r2.json());
await new Promise((res) => setTimeout(res, 300));
console.log(eventos.find((e) => e.canal === 'waiter:called') ? '✅ waiter:called llegó por WS' : '❌ NO llegó waiter:called');

ws.close();
await app.close();
console.log('\nOK — smoke test de WebSocket terminado.');

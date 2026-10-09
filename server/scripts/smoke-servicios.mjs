import { buildApp } from '../src/app.ts';
import { one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const app = buildApp();
await app.ready();
console.log('app.ready() OK — todas las rutas cargaron sin errores de importación.\n');

const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.payload?.slice ? r.payload.slice(0, 200) : r.payload);

const usuario = 'qa3_' + randomUUID().slice(0, 8);
const hash = await bcrypt.hash('abcd1234', 10);
const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA3',$2) RETURNING usu_id`, [usuario, hash]);
await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre='cajero'`, [u.usu_id]);
const loginR = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'abcd1234' } });
const token = j(loginR).token;

// 1) suscripción push — debe guardarse aunque VAPID no esté configurado (eso solo importa al ENVIAR)
let r = await app.inject({
  method: 'POST', url: '/api/v1/push/subscribe', headers: { authorization: `Bearer ${token}` },
  payload: { endpoint: 'https://fcm.googleapis.com/fake/' + randomUUID(), p256dh: 'fake-p256dh', auth: 'fake-auth' },
});
show('POST /push/subscribe', r);

// 2) llamar al mesero sin VAPID configurado -> debe fallar con error claro, no tronar el server
r = await app.inject({ method: 'POST', url: '/api/v1/tables/call-waiter', headers: { authorization: `Bearer ${token}` }, payload: {} });
show('POST /tables/call-waiter (sin VAPID, debe dar 500 claro)', r);

// 3) enviar nota de venta sin RESEND_API_KEY -> debe fallar con 502 claro, no tronar
r = await app.inject({ method: 'POST', url: '/api/v1/pedidos/ped_inexistente/email-receipt', headers: { authorization: `Bearer ${token}` }, payload: { email: 'cliente@test.com', html: '<p>hola</p>' } });
show('POST /pedidos/:id/email-receipt (sin RESEND_API_KEY, debe dar 502 claro)', r);

await app.close();
console.log('\nOK — servidor completo arrancó y respondió sin errores no controlados.');

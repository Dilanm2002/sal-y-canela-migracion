// Crea un cajero de prueba + un pedido pendiente real, para poder ver/probar
// la interfaz de Caja con datos reales. Imprime el token como JSON.
import { one, exec, many } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const usuario = 'qacajero_' + randomUUID().slice(0, 8);
const hash = await bcrypt.hash('abcd1234', 10);
const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'Cajero QA',$2) RETURNING usu_id`, [usuario, hash]);
await exec(`INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre='cajero'`, [u.usu_id]);

const r = await fetch('http://localhost:3001/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario, password: 'abcd1234' }) });
const { token } = await r.json();

// un pedido pendiente real para que la pantalla de caja tenga algo que mostrar
const [plato] = await many("SELECT plat_id, plat_precio FROM platos WHERE plat_activo LIMIT 1");
const r2 = await fetch('http://localhost:3001/api/v1/pedidos', {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ paraLlevar: true, nombreInvitado: 'PL:Mesa de Prueba', items: [{ plat_id: plato.plat_id, cantidad: 2 }] }),
});
await r2.json();

console.log(JSON.stringify({ token, usuario }));
process.exit(0);

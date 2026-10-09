// Prueba de punta a punta del módulo de pedidos/cobro contra la base con
// datos reales importados: crea un pedido con un plato REAL del catálogo,
// lo cobra, verifica factura+pagos, y prueba anular + permisos por scope.
import { buildApp } from '../src/app.ts';
import { many, one, exec } from '../src/db/pool.ts';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const app = buildApp();
await app.ready();
const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.statusCode < 400 ? j(r) : r.payload);

async function crearUsuario(roles, password = 'abcd1234') {
  const usuario = 'qa_' + randomUUID().slice(0, 8);
  const hash = await bcrypt.hash(password, 10);
  const u = await one(`INSERT INTO usuarios (usu_usuario, usu_nombre, usu_password) VALUES ($1,'QA',$2) RETURNING usu_id`, [usuario, hash]);
  for (const rol of roles) {
    await exec(
      `INSERT INTO usuario_rol (usrol_id, usu_id, rol_id) SELECT 'usrol'||substr(md5(random()::text),1,12), $1, rol_id FROM roles WHERE rol_nombre=$2`,
      [u.usu_id, rol],
    );
  }
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password } });
  return { usuId: u.usu_id, token: j(r).token };
}

const cajero = await crearUsuario(['cajero']);
const cliente = await crearUsuario(['usuario']);
console.log('cajero:', cajero.usuId, '| cliente:', cliente.usuId);

// un plato real del catálogo importado
const [plato] = await many('SELECT plat_id, plat_precio FROM platos WHERE plat_activo LIMIT 1');
console.log('plato de prueba:', plato);

// 1) crear pedido (como cajero, para llevar, 2x del plato)
let r = await app.inject({
  method: 'POST', url: '/api/v1/pedidos',
  headers: { authorization: `Bearer ${cajero.token}` },
  payload: { paraLlevar: true, nombreInvitado: 'PL:QA Smoke', items: [{ plat_id: plato.plat_id, cantidad: 2 }] },
});
show('crear pedido', r);
const { pedId } = j(r);
const totalEsperado = Math.round(Number(plato.plat_precio) * 2 * 100) / 100;
console.log('total esperado:', totalEsperado, 'vs devuelto:', j(r).ped_total);

// 2) un usuario SIN scope pedidos:cobrar no puede cobrar -> 403
r = await app.inject({ method: 'POST', url: `/api/v1/pedidos/${pedId}/cobrar`, headers: { authorization: `Bearer ${cliente.token}` }, payload: {} });
show('cobrar sin permiso (debe ser 403)', r);

// 3) el cajero SÍ puede cobrar
r = await app.inject({ method: 'POST', url: `/api/v1/pedidos/${pedId}/cobrar`, headers: { authorization: `Bearer ${cajero.token}` }, payload: { metodoId: 'met001', monto: totalEsperado, cambio: 0 } });
show('cobrar', r);
const { factId, factNumero } = j(r);

// 4) verificar en la base que quedó todo encadenado
const [fact] = await many('SELECT fact_total FROM facturas WHERE fact_id=$1', [factId]);
const detalles = await many('SELECT detfact_descripcion, detfact_subtotal FROM detalle_facturas WHERE fact_id=$1', [factId]);
const pagos = await many('SELECT metodo_id, pago_monto FROM pagos WHERE fact_id=$1', [factId]);
console.log('factura en BD:', fact, '\ndetalle:', detalles, '\npagos:', pagos);

// 5) cobrar de nuevo el mismo pedido -> debe fallar (ya cobrado)
r = await app.inject({ method: 'POST', url: `/api/v1/pedidos/${pedId}/cobrar`, headers: { authorization: `Bearer ${cajero.token}` }, payload: {} });
show('doble cobro (debe fallar)', r);

// 6) pedido nuevo + anular + confirmar reposición de stock
const [prodAntes] = await many('SELECT prod_stock FROM productos WHERE plat_id=$1', [plato.plat_id]);
r = await app.inject({ method: 'POST', url: '/api/v1/pedidos', headers: { authorization: `Bearer ${cajero.token}` }, payload: { items: [{ plat_id: plato.plat_id, cantidad: 1 }] } });
const ped2 = j(r).pedId;
r = await app.inject({ method: 'POST', url: `/api/v1/pedidos/${ped2}/anular`, headers: { authorization: `Bearer ${cajero.token}` }, payload: { motivo: 'prueba QA' } });
show('anular', r);
const [prodDespues] = await many('SELECT prod_stock FROM productos WHERE plat_id=$1', [plato.plat_id]);
console.log('stock antes de anular (no debería cambiar con anular, solo repone si se había descontado):', prodAntes, '-> después:', prodDespues);

// 7) listar activos — el pedido anulado y el cobrado NO deben aparecer
r = await app.inject({ method: 'GET', url: '/api/v1/pedidos/activos', headers: { authorization: `Bearer ${cajero.token}` } });
const activos = j(r);
console.log('activos contiene pedido cobrado?', activos.some((p) => p.ped_id === pedId), '| contiene el anulado?', activos.some((p) => p.ped_id === ped2));

await app.close();
console.log('\nOK — smoke test de pedidos terminado.');

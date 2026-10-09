import { buildApp } from '../src/app.ts';

const app = buildApp();
await app.ready();

const j = (r) => JSON.parse(r.payload);
const show = (label, r) => console.log(`${label}: ${r.statusCode}`, r.statusCode < 400 ? j(r) : r.payload);

// 1) Registro de un cliente nuevo
const usuario = 'smoketest_' + Date.now();
let r = await app.inject({ method: 'POST', url: '/api/v1/auth/register', payload: { usuario, nombre: 'Prueba', password: 'abcd1234' } });
show('register', r);
const { token } = j(r);

// 2) /me con el token recién emitido
r = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });
show('me', r);

// 3) login con la misma cuenta
r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'abcd1234' } });
show('login', r);

// 4) login con contraseña incorrecta -> debe dar 401 con mensaje genérico
r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario, password: 'mala' } });
show('login (mal)', r);

// 5) login con usuario que no existe -> MISMO mensaje (sin enumerar cuentas)
r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario: 'no_existe_xyz', password: 'mala' } });
show('login (no existe)', r);

// 6) switch-role a un rol que NO tiene -> 400
r = await app.inject({ method: 'POST', url: '/api/v1/auth/switch-role', headers: { authorization: `Bearer ${token}` }, payload: { rol: 'administrador' } });
show('switch-role (sin permiso)', r);

// 7) logout
r = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { authorization: `Bearer ${token}` } });
console.log('logout:', r.statusCode);

// 8) el MISMO token ya no debe servir (sesión revocada)
r = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { authorization: `Bearer ${token}` } });
show('me tras logout (debe ser 401)', r);

// 9) login real contra un usuario YA EXISTENTE importado del respaldo (usu030,
//    AndresQ) con contraseña incorrecta -> confirma que el hash bcrypt real
//    de producción se puede leer y comparar sin romper (aunque no sepamos la
//    contraseña real, debe dar 401 limpio, no un error de formato de hash).
r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { usuario: 'AndresQ', password: 'lo-que-sea' } });
show('login usuario real importado (password incorrecta, no debe tronar)', r);

await app.close();
console.log('\nOK — smoke test de auth terminado.');

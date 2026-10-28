import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Admin › Empleados › Editar: se edita todo lo que se ingresó al crearlo (correo, teléfono, usuario…)
 * y, si el empleado olvidó su contraseña, el administrador le genera una nueva con la que entra.
 */
test('editar todos los datos y restablecer la contraseña de un empleado', async ({ page, request }) => {
  test.setTimeout(150_000); // flujo largo: admin + el empleado en otra ventana
  const adm = await tokenDe(request, 'e2e_administrador');
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const nombre = `Lucia${suf}`;
  const r = await request.post(`${API}/employees`, {
    headers: { Authorization: `Bearer ${adm}` },
    data: { usuario: `lucia_${suf}`, password: 'Quinoa7mesa', nombre, apellido: 'Prueba', roles: ['mesero'] },
  });
  expect(r.status(), await r.text()).toBe(201);

  await entrarComo(page, request, 'e2e_administrador');
  await page.goto('/admin/empleados');
  await page.getByRole('button', { name: new RegExp(`^Editar a ${nombre}`, 'i') }).click();
  const modal = page.getByRole('dialog', { name: 'Editar empleado' });

  // Datos que antes solo se ingresaban al crear
  await modal.getByRole('textbox', { name: 'Usuario' }).fill(`lucia_nueva_${suf}`);
  await modal.getByRole('textbox', { name: 'Correo' }).fill(`lucia.${suf}@prueba.salycanela.lat`);
  await modal.getByRole('textbox', { name: 'Teléfono' }).fill('0991234567');
  await modal.getByRole('button', { name: 'Guardar empleado' }).click();
  await expect(modal).toBeHidden();

  // Contraseña olvidada: generar una genérica y aplicarla
  await page.getByRole('button', { name: new RegExp(`^Editar a ${nombre}`, 'i') }).click();
  await expect(modal.getByRole('textbox', { name: 'Usuario' })).toHaveValue(`lucia_nueva_${suf}`);
  await expect(modal.getByRole('textbox', { name: 'Teléfono' })).toHaveValue('0991234567');
  await modal.getByRole('button', { name: 'Generar' }).click();
  const nueva = await modal.getByLabel('Nueva contraseña del empleado').inputValue();
  expect(nueva).toMatch(/^[A-Za-z]+\d{4}$/);
  await modal.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await page.getByRole('dialog', { name: '¿Cambiar la contraseña?' }).getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(modal.locator('.emp-reset__lista code')).toHaveText(nueva);

  // La anterior ya no sirve; con la temporal entra, pero la API solo le deja cambiarla
  const login = (usuario, password) =>
    request.post(`${API}/auth/login`, { headers: { 'X-Forwarded-For': `10.88.${Math.floor(Math.random() * 250)}.9` }, data: { usuario, password } });
  expect((await login(`lucia_nueva_${suf}`, 'Quinoa7mesa')).status()).toBe(401);
  const temporal = await login(`lucia_nueva_${suf}`, nueva);
  expect(temporal.status()).toBe(200);
  const { token, usuario } = await temporal.json();
  expect(usuario.debeCambiarPassword).toBe(true);
  const bloqueada = await request.get(`${API}/pedidos/activos`, { headers: { Authorization: `Bearer ${token}` } });
  expect(bloqueada.status()).toBe(403);
  expect((await bloqueada.json()).code).toBe('CAMBIO_PASSWORD_REQUERIDO');

  // El empleado entra por el formulario: ventana obligatoria (no se cierra) hasta crear la suya
  const emp = await page.context().browser().newContext({ baseURL: page.url().split('/admin')[0] });
  const p2 = await emp.newPage();
  await p2.goto('/login');
  await p2.getByRole('textbox', { name: 'Correo o usuario' }).fill(`lucia_nueva_${suf}`);
  await p2.getByRole('textbox', { name: 'Contraseña', exact: true }).fill(nueva);
  await p2.getByRole('button', { name: 'Ingresar' }).click();
  const obligatoria = p2.getByRole('dialog', { name: 'Crea tu contraseña nueva' });
  await expect(obligatoria).toBeVisible();
  await p2.keyboard.press('Escape');
  await expect(obligatoria).toBeVisible();
  await obligatoria.getByRole('textbox', { name: 'Contraseña temporal', exact: true }).fill(nueva);
  await obligatoria.getByRole('textbox', { name: 'Contraseña nueva', exact: true }).fill(`Mortino${suf}82`);
  await obligatoria.getByRole('textbox', { name: 'Repite la contraseña nueva', exact: true }).fill(`Mortino${suf}82`);
  await obligatoria.getByRole('button', { name: 'Guardar y continuar' }).click();
  await expect(obligatoria).toBeHidden();
  await emp.close();

  // Ya no le pide nada: entra con su contraseña y puede usar el sistema
  const propia = await login(`lucia_nueva_${suf}`, `Mortino${suf}82`);
  expect((await propia.json()).usuario.debeCambiarPassword).toBe(false);
  expect((await request.get(`${API}/pedidos/activos`, { headers: { Authorization: `Bearer ${(await propia.json()).token}` } })).status()).toBe(200);
});

test('a los demás usuarios no se les pide cambiar la contraseña', async ({ request }) => {
  const token = await tokenDe(request, 'e2e_mesero');
  const yo = await (await request.get(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(yo.debeCambiarPassword).toBe(false);
  expect((await request.get(`${API}/pedidos/activos`, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(200);
});

import { expect, test } from '@playwright/test';
import { API, tokenDe } from './ayuda';

/** «Quitaste … de tu orden · Deshacer» se cierra solo (antes quedaba fijo, sobre todo en el celular). */
test('el aviso de quitar un plato desaparece solo, también tocándolo', async ({ page, request }, info) => {
  const token = await tokenDe(request, 'e2e_administrador');
  const nombre = `Aviso E2E ${Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5)}`;
  const r = await request.post(`${API}/platos`, { headers: { Authorization: `Bearer ${token}` }, data: { nombre, precio: 2, categoria: 'Bebidas', stockInicial: 5 } });
  expect(r.status(), await r.text()).toBe(201);

  await page.goto('/menu');
  await page.getByRole('button', { name: new RegExp(`^Ordenar ${nombre}`, 'i') }).click();
  const detalle = page.getByRole('dialog').getByRole('button', { name: /Ordenar$/ });
  const enOrden = page.getByRole('button', { name: /^Mi Orden 1/ });
  await expect(enOrden.or(detalle)).toBeVisible();
  if (await detalle.isVisible()) await detalle.click();
  await enOrden.click();
  // En el celular se toca con el dedo (con clic quedaría un puntero de mouse quieto encima del aviso)
  const quitar = page.locator('.cart-item__quitar').first();
  if (info.project.name === 'celular') await quitar.tap();
  else await quitar.click();

  const aviso = page.getByRole('status').filter({ hasText: 'de tu orden' });
  await expect(aviso).toBeVisible();
  // En el celular, tocar el aviso no lo deja fijo; en la compu, el mouse encima lo pausa y al salir sigue
  if (info.project.name === 'celular') await aviso.tap({ position: { x: 20, y: 10 } });
  else {
    await aviso.hover();
    await page.mouse.move(5, 5);
  }
  await expect(aviso).toBeHidden({ timeout: 6000 });
});

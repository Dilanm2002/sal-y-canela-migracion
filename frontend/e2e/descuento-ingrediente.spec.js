import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Descuento al quitar un ingrediente: Desayuno Continental sin jugo cuesta $0.50 menos.
 * El administrador lo fija en el plato; el cliente lo ve al quitar el jugo.
 */
test('desayuno sin jugo: el admin fija −$0.50 y el cliente ve el precio rebajado', async ({ page, request, browser }, info) => {
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const h = { Authorization: `Bearer ${adm}` };
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const nombre = `Desayuno Qa ${suf}`;
  const r = await request.post(`${API}/platos`, {
    headers: h,
    data: { nombre, precio: 3.5, categoria: 'Desayunos', stockInicial: 10, permiteExcluir: true, ingredientes: ['Jugo', 'Pan'], descuentosIngredientes: [{ nombre: 'Jugo', monto: 0.5 }] },
  });
  expect(r.status()).toBe(201);
  const platoCreado = await r.json();

  // Cliente: al quitar el jugo el precio baja a $3.00
  await page.goto(`/menu?q=${encodeURIComponent(nombre)}`);
  await page.getByRole('button', { name: `Ordenar ${platoCreado.plat_nombre}` }).click();
  const modal = page.getByRole('dialog', { name: platoCreado.plat_nombre });
  await expect(modal).toContainText('−$0.50');
  await modal.locator('.ing-chip').filter({ hasText: 'Jugo' }).click();
  await expect(modal).toContainText('Pagas $0.50 menos');
  await expect(modal).toContainText('$3.00');
  await page.waitForTimeout(300);
  await modal.screenshot({ path: `test-results/desayuno-sin-jugo-${info.project.name}.png` });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).include('.plato-modal').analyze()).violations.map((v) => v.id)).toEqual([]);

  // Admin: el descuento aparece en el formulario del plato
  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1280, height: 900 } });
  const adminP = await ctx.newPage();
  await entrarComo(adminP, request, 'e2e_administrador');
  await adminP.goto('/admin/productos');
  // Las palabras en otro orden y sin mayúsculas también lo encuentran
  await adminP.getByRole('searchbox', { name: 'Buscar platos' }).fill(`${suf} desayuno qa`);
  const tarjeta = adminP.getByRole('article', { name: platoCreado.plat_nombre });
  await tarjeta.hover();
  await tarjeta.click({ position: { x: 8, y: 8 } }); // tocarla (en la esquina) muestra sus acciones
  await tarjeta.getByRole('button', { name: 'Editar' }).click();
  const form = adminP.getByRole('dialog');
  await expect(form.getByLabel('Jugo', { exact: true })).toHaveValue('0.50');
  await form.getByLabel('Jugo', { exact: true }).scrollIntoViewIfNeeded();
  await adminP.screenshot({ path: `test-results/desayuno-admin-${info.project.name}.png` });
  await ctx.close();
  await request.delete(`${API}/platos/${platoCreado.plat_id}`, { headers: h });
});

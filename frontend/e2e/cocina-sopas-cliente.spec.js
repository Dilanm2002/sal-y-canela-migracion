import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Un cliente pide desde la carta un almuerzo completo y uno individual (sin sopa): la comanda de
 * cocina debe contar 1 sopa, no 2.
 */
test('cliente: almuerzo completo + individual → cocina ve 1 sopa', async ({ page, request, browser }, info) => {
  test.skip(info.project.name !== 'escritorio', 'un solo pedido por ejecución');
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const plato = await (await request.post(`${API}/platos`, {
    headers: { Authorization: `Bearer ${adm}` },
    data: { nombre: `Almuerzo Cliente ${suf}`, precio: 3.5, categoria: 'Almuerzos', stockInicial: 20, permiteExcluir: true, ingredientes: ['Sopa del día', 'Arroz', 'Jugo del día'] },
  })).json();
  await entrarComo(page, request, 'e2e_usuario');
  await page.goto(`/menu?q=${encodeURIComponent(plato.plat_nombre)}`);
  // Completo
  await page.getByRole('button', { name: `Ordenar ${plato.plat_nombre}` }).click();
  let modal = page.getByRole('dialog', { name: plato.plat_nombre });
  await modal.getByRole('button', { name: /Ordenar/ }).click();
  // Individual (sin sopa)
  await page.getByRole('button', { name: `Ordenar ${plato.plat_nombre}` }).click();
  modal = page.getByRole('dialog', { name: plato.plat_nombre });
  await modal.locator('.ing-chip').filter({ hasText: 'Sopa' }).click();
  await modal.getByRole('button', { name: /Ordenar/ }).click();
  await page.getByRole('button', { name: /^Mi Orden/ }).click();
  await page.getByRole('button', { name: 'Enviar a Caja' }).click();
  const conf = page.getByRole('dialog', { name: 'Confirmar Pedido' });
  await conf.getByRole('button', { name: 'Para llevar' }).click();
  const nombre = conf.getByRole('textbox').first();
  if (await nombre.isVisible()) await nombre.fill('Rosa Cliente');
  await conf.getByRole('button', { name: 'Enviar a Caja' }).click();
  await expect(conf).toBeHidden({ timeout: 20_000 });

  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const coc = await ctx.newPage();
  await entrarComo(coc, request, 'e2e_cocinero');
  await coc.goto('/cocina');
  const comanda = coc.locator('article.comanda').filter({ hasText: plato.plat_nombre });
  await expect(comanda).toBeVisible();
  await expect(comanda).toContainText('Individual');
  await expect(comanda.locator('.comanda__sopas')).toContainText('1 sopa');
  await expect(comanda.locator('.comanda__sopas')).not.toContainText('sopas');
  await comanda.screenshot({ path: 'test-results/sopas-cliente-individual.png' });
  await ctx.close();
});

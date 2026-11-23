import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/** El mesero toma 1 almuerzo y 1 individual (sin sopa): la comanda de cocina cuenta 1 sopa, no 2. */
test('mesero: almuerzo completo + individual → cocina ve 1 sopa', async ({ page, request, browser }, info) => {
  test.skip(info.project.name !== 'escritorio', 'un pedido por ejecución (mesas libres)');
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const h = { Authorization: `Bearer ${adm}` };
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const plato = await (await request.post(`${API}/platos`, {
    headers: h, data: { nombre: `Almuerzo Mesero ${suf}`, precio: 3.5, categoria: 'Almuerzos', stockInicial: 20, permiteExcluir: true, ingredientes: ['Sopa del día', 'Arroz', 'Jugo del día'] },
  })).json();
  const ocupadas = (await (await request.get(`${API}/mesas/ocupadas`, { headers: h })).json()).map(Number);
  const mesa = Array.from({ length: 12 }, (_, i) => i + 1).find((n) => !ocupadas.includes(n));

  await entrarComo(page, request, 'e2e_mesero');
  await page.goto('/mesero');
  await page.locator('#mesero-buscar').fill(plato.plat_nombre);
  const agregar = page.getByRole('button', { name: new RegExp(`^Agregar ${plato.plat_nombre}`, 'i') });
  // Completo
  await agregar.click();
  let modal = page.getByRole('dialog', { name: plato.plat_nombre });
  await modal.getByRole('button', { name: /^Agregar/ }).click();
  // Individual
  await agregar.click();
  modal = page.getByRole('dialog', { name: plato.plat_nombre });
  await modal.locator('.opc-ing').filter({ hasText: 'Sopa' }).click();
  await modal.getByRole('button', { name: /^Agregar/ }).click();
  await page.getByRole('button', { name: /^Mi Orden/ }).click();
  await page.getByRole('button', { name: 'Enviar a Caja' }).click();
  await page.getByRole('button', { name: `Mesa ${mesa}`, exact: true }).click();
  const conf = page.getByRole('dialog', { name: 'Confirmar Pedido' });
  await conf.getByRole('textbox', { name: 'Nombre del cliente' }).fill('María José');
  await conf.getByRole('button', { name: 'Enviar a Caja' }).click();
  await expect(conf).toBeHidden({ timeout: 20_000 });

  const coc = await tokenDe(request, 'e2e_cocinero');
  const act = await (await request.get(`${API}/pedidos/activos`, { headers: { Authorization: `Bearer ${coc}` } })).json();
  const ped = act.find((p) => (p.items ?? []).some((i) => i.plat_id === plato.plat_id));
  // El individual llega con la sopa quitada
  expect(ped.items.map((i) => i.exclusiones.map((e) => e.nombre))).toEqual([[], ['Sopa del día']]);
  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const cp = await ctx.newPage();
  await entrarComo(cp, request, 'e2e_cocinero');
  await cp.goto('/cocina');
  const comanda = cp.locator('article.comanda').filter({ hasText: plato.plat_nombre });
  await expect(comanda).toContainText('Individual');
  await expect(comanda.locator('.comanda__sopas')).toContainText('1 sopa');
  await expect(comanda.locator('.comanda__sopas')).not.toContainText('sopas');
  await ctx.close();
});

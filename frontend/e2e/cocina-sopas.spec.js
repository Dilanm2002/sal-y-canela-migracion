import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/** Cocina: la comanda muestra cuántas sopas lleva y con un toque (sin pregunta) se marcan como despachadas. */
test('el cocinero confirma que salieron las sopas de un pedido', async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const mes = await tokenDe(request, 'e2e_mesero');
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const plato = await (await request.post(`${API}/platos`, {
    headers: { Authorization: `Bearer ${adm}` },
    data: { nombre: `Almuerzo Sopas ${suf}`, precio: 3.5, categoria: 'Almuerzos', stockInicial: 20, ingredientes: ['Sopa del día', 'Arroz'] },
  })).json();
  const sopa = plato.ingredientes.find((i) => /sopa/i.test(i.ing_nombre)).ing_id;
  const cliente = `Rosa ${suf[0].toUpperCase()}${suf.slice(1)}`;
  // 2 almuerzos completos + 1 sin sopa = 2 sopas
  const r = await request.post(`${API}/pedidos`, {
    headers: { Authorization: `Bearer ${mes}` },
    data: { paraLlevar: true, nombre: cliente, items: [{ plat_id: plato.plat_id, cantidad: 2 }, { plat_id: plato.plat_id, cantidad: 1, exclusiones: [sopa] }] },
  });
  expect(r.status()).toBe(201);

  await entrarComo(page, request, 'e2e_cocinero');
  await page.goto('/cocina');
  const comanda = page.locator('article.comanda').filter({ hasText: cliente });
  await expect(comanda).toContainText('2 sopas');
  // Un toque y listo: sin pregunta ni ventana de carga
  await comanda.getByRole('button', { name: 'Salieron' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(comanda).toContainText('2 sopas despachadas');
  await expect(comanda.getByRole('button', { name: 'Salieron' })).toHaveCount(0);
  await page.waitForTimeout(400);
  await comanda.screenshot({ path: `test-results/sopas-listas-${info.project.name}.png` });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
});

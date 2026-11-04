import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Multa por seudónimo: el mesero escribe «Señora lentes» en vez del nombre del cliente → unos segundos
 * después le aparece el aviso, y el administrador ve el descuento en RRHH y puede quitarlo si fue un error.
 */
test('el mesero recibe el aviso de la multa y el administrador la ve y la puede quitar', async ({ page, request, browser }, info) => {
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const mes = await tokenDe(request, 'e2e_mesero');
  const h = (t) => ({ Authorization: `Bearer ${t}` });
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const plato = await (await request.post(`${API}/platos`, { headers: h(adm), data: { nombre: `Multa Jugo ${suf}`, precio: 1, categoria: 'Bebidas', stockInicial: 20 } })).json();

  await entrarComo(page, request, 'e2e_mesero');
  await page.goto('/mesero');
  await page.waitForLoadState('networkidle');

  const seudonimo = `Señora lentes de gorra ${info.project.name === 'celular' ? 'azul' : 'verde'}`;
  const r = await request.post(`${API}/pedidos`, { headers: h(mes), data: { paraLlevar: true, nombre: seudonimo, comoRol: 'mesero', items: [{ plat_id: plato.plat_id, cantidad: 1 }] } });
  expect(r.status(), await r.text()).toBe(201);

  const aviso = page.getByRole('dialog', { name: /Multa de \$0\.25/ });
  await expect(aviso).toBeVisible({ timeout: 20_000 });
  await expect(aviso).toContainText(seudonimo);
  await page.waitForTimeout(500);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  await aviso.getByRole('button', { name: 'Entendido' }).click();
  await expect(aviso).toBeHidden();

  // Confirmado: al volver a entrar ya no aparece
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(aviso).toBeHidden();

  // El administrador la ve en RRHH › Descuentos y la quita
  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const p2 = await ctx.newPage();
  await entrarComo(p2, request, 'e2e_administrador');
  await p2.goto('/admin/rrhh');
  await p2.getByRole('button', { name: /Descuentos/ }).click();
  await p2.getByRole('button', { name: /Buscar/ }).click().catch(() => {});
  const fila = p2.getByRole('row').filter({ hasText: seudonimo });
  await expect(fila).toBeVisible();
  await expect(fila).toContainText('$0.25');
  await fila.getByRole('button', { name: /^Quitar descuento/ }).click();
  await p2.getByRole('dialog', { name: '¿Quitar este descuento?' }).getByRole('button', { name: 'Quitar' }).click();
  await expect(fila).toHaveCount(0);
  await ctx.close();
});

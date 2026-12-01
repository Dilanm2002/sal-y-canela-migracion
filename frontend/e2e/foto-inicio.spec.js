import { expect, test } from '@playwright/test';

/**
 * La foto del inicio («Sabor que enamora el alma») sale del propio sitio, no de un banco de fotos
 * externo: algunas redes de trabajo bloquean esos sitios y el inicio quedaba sin foto.
 */
test('la foto del inicio carga aunque la red bloquee sitios de fotos externos', async ({ page }, info) => {
  await page.route(/images\.unsplash\.com/, (r) => r.abort('blockedbyclient')); // red de trabajo con filtro
  const foto = page.waitForResponse((r) => /\/media\/hero\/especias-\d+\.webp$/.test(r.url()));
  await page.goto('/');
  expect((await foto).status()).toBe(200);
  const fondo = await page.locator('.hero').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(fondo).toContain('/media/hero/especias-');
  await page.waitForTimeout(500);
  await page.locator('.hero').screenshot({ path: `test-results/foto-inicio-${info.project.name}.png` });
});

import { expect, test } from '@playwright/test';

/**
 * Tras publicar una versión nueva, la página vieja (guardada unos minutos en la red) pide archivos
 * de /assets que ya no existen. La página debe recuperarse sola, sin quedar en blanco ni pedir F5.
 */
test('si falta un archivo de la versión anterior, la página se recupera sola', async ({ page }) => {
  let fallos = 0;
  // La primera vez, el JavaScript principal «ya no existe» (404), como con la página vieja
  await page.route(/\/assets\/index-[^/]+\.js$/, (route) => {
    if (fallos === 0) {
      fallos += 1;
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not Found' });
    }
    return route.continue();
  });
  await page.goto('/menu');
  await expect(page.getByRole('link', { name: /Sal y Canela/ }).first()).toBeVisible({ timeout: 20_000 });
  expect(fallos).toBe(1);
  // Se recargó con ?v=… para saltar la caché, y el parámetro se quita de la dirección
  await expect(page).toHaveURL(/\/menu$/);
});

import { expect, test } from '@playwright/test';

/**
 * Los buscadores escriben ?q= al teclear: no deben perder el foco en cada letra. En la computadora se
 * usa el del encabezado; en el celular ese se oculta y se usa el de la carta.
 */
test('los buscadores aceptan texto seguido', async ({ page }) => {
  for (const ruta of ['/', '/menu', '/contacto']) {
    await page.goto(ruta);
    const cabecera = page.locator('#sb-q');
    const input = (await cabecera.isVisible()) ? cabecera : page.getByRole('searchbox', { name: 'Buscar en la carta' });
    if (!(await input.isVisible())) continue; // Contacto en el celular: no hay buscador a la vista
    await input.click();
    await page.keyboard.type('desay', { delay: 40 });
    await expect(input).toHaveValue('desay');
    await expect(input).toBeFocused();
  }
});

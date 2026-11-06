import { expect, test } from '@playwright/test';
import { entrarComo } from './ayuda';

/** Si falta el menú del día hábil anterior se avisa (multa de $0.50) y todavía se puede registrar. */
test('aviso del menú de ayer y registro dentro del plazo', async ({ page, request }) => {
  await entrarComo(page, request, 'e2e_administrador');
  await page.goto('/admin/menu-dia');
  const aviso = page.getByRole('alert').filter({ hasText: 'Falta el menú del' });
  await page.waitForLoadState('networkidle');
  test.skip(!(await aviso.isVisible()), 'El menú del día hábil anterior ya está registrado en esta base');
  await expect(aviso).toContainText('$0.50');
  await aviso.getByRole('button', { name: 'Registrarlo ahora' }).click();
  await page.getByRole('combobox', { name: 'Sopa' }).fill('Sopa de quinua');
  await page.getByRole('button', { name: /Guardar/ }).click();
  await expect(aviso).toBeHidden();
});

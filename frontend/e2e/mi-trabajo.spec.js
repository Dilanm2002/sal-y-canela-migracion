import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Perfil del empleado › Mi trabajo: ve sus días con entrada y salida, sus multas con motivo y fecha y
 * sus montos a favor; nunca su pago por día ni cuánto gana.
 */
test('el empleado ve su asistencia, multas y montos a favor, sin su pago', async ({ page, request }, info) => {
  const adm = await tokenDe(request, 'e2e_administrador');
  const caj = await tokenDe(request, 'e2e_cajero');
  const H = (t) => ({ Authorization: `Bearer ${t}` });
  const yo = await (await request.get(`${API}/auth/me`, { headers: H(caj) })).json();
  await request.post(`${API}/attendance`, { headers: H(caj) }); // marca entrada de hoy
  const suf = info.project.name;
  expect((await request.post(`${API}/employees/${yo.id}/discounts`, { headers: H(adm), data: { monto: 0.5, motivo: `Multa de prueba ${suf}` } })).ok()).toBeTruthy();
  expect((await request.post(`${API}/employees/${yo.id}/pending-balances`, { headers: H(adm), data: { monto: 3, motivo: `Horas extra ${suf}` } })).ok()).toBeTruthy();

  await entrarComo(page, request, 'e2e_cajero');
  await page.goto('/mi-cuenta');
  const seccion = page.getByRole('region', { name: 'Mi trabajo' }).or(page.locator('section.mt'));
  await expect(seccion.getByRole('heading', { name: 'Mi trabajo' })).toBeVisible();
  await expect(seccion.getByRole('group', { name: /^Días de / })).toBeVisible(); // tarjeta de asistencia
  await expect(seccion.getByRole('table', { name: /Entradas y salidas/ })).toBeVisible();
  await expect(seccion.locator('.mt-cuenta')).toContainText(`Multa de prueba ${suf}`);
  await expect(seccion.locator('.mt-cuenta')).toContainText(`Horas extra ${suf}`);
  // Al tocar el día trabajado se resalta su fila
  await seccion.locator('.mt-tarjeta__dia.trabajado').first().click();
  await expect(seccion.locator('.mt-tabla tr.marcado')).toHaveCount(1);
  // Cambiar contraseña ya no está en el perfil: vive en el menú de la cuenta
  await expect(page.getByRole('button', { name: /Cambiar contraseña/ })).toHaveCount(0);
  // Campanita de notificaciones
  await page.getByRole('button', { name: /^Notificaciones/ }).click();
  await expect(page.getByRole('region', { name: 'Tus notificaciones' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(seccion).not.toContainText(/pago por d[ií]a|sueldo|ganas|total a pagar/i);
  await page.waitForTimeout(400);
  await seccion.screenshot({ path: `test-results/mi-trabajo-${suf}.png` });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  // Sin desplazamiento horizontal en el celular
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // La API tampoco le entrega su pago
  const datos = await (await request.get(`${API}/attendance/mine?desde=2026-01-01&hasta=2030-12-31`, { headers: H(caj) })).json();
  expect(JSON.stringify(datos)).not.toMatch(/pago_dia|emp_pago_dia|subtotal/);
});

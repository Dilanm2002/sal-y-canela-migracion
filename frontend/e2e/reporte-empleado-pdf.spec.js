import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/** Reportes › Empleados › «Descargar PDF»: página con el logo, días, horas y multas del período. */
test('el reporte de un empleado se descarga como PDF con logo, días y multas', async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const mes = await tokenDe(request, 'e2e_mesero');
  const yo = await (await request.get(`${API}/auth/me`, { headers: { Authorization: `Bearer ${mes}` } })).json();
  await request.post(`${API}/attendance`, { headers: { Authorization: `Bearer ${mes}` } }); // entrada de hoy
  const motivo = `Multa reporte PDF ${info.project.name}`;
  await request.post(`${API}/employees/${yo.id}/discounts`, { headers: { Authorization: `Bearer ${adm}` }, data: { monto: 0.5, motivo } });

  await entrarComo(page, request, 'e2e_administrador');
  await page.goto('/admin/reportes?modulo=empleados');
  await page.locator('[aria-haspopup="listbox"]').first().click();
  // Exactamente la cuenta de prueba del mesero (otras pruebas crean más empleados con rol mesero)
  await page.getByRole('option', { name: /Mesero E2E/ }).click();
  await page.getByRole('button', { name: /^Buscar/ }).click();
  await expect(page.getByRole('cell', { name: motivo })).toBeVisible();

  const [pdf] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Descargar PDF' }).click()]);
  await pdf.waitForLoadState();
  await expect(pdf.locator('.marca')).toContainText('Sal y Canela');
  await expect(pdf.locator('h1')).toContainText('Reporte de empleado');
  await expect(pdf.locator('body')).toContainText('Días trabajados');
  await expect(pdf.locator('body')).toContainText(motivo);
  await pdf.setViewportSize({ width: 900, height: 1200 });
  await pdf.screenshot({ path: `test-results/reporte-pdf-${info.project.name}.png`, fullPage: true });
});

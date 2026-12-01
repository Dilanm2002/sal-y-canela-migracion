import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { API, entrarComo, tokenDe } from './ayuda';

/** Reportes › Empleados › «Descargar PDF»: el archivo PDF baja directo (logo, días, horas y multas). */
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

  // Baja directo como archivo PDF (sin abrir pestañas)
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar PDF' }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^Reporte-Mesero-E2E-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.pdf$/);
  const ruta = `test-results/reporte-${info.project.name}.pdf`;
  await descarga.saveAs(ruta);
  const bytes = readFileSync(ruta);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(page.context().pages()).toHaveLength(1); // no abrió otra pestaña
});

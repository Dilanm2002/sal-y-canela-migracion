import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import XLSX from 'xlsx-js-style';
import { API, entrarComo, tokenDe } from './ayuda';

/**
 * Multa por seudónimo, como lo usa el restaurante: el mesero toma el pedido en su pantalla y escribe
 * un seudónimo → notificación en su campanita que lo lleva al detalle en Mi trabajo → el administrador ve el motivo en Reportes y en la nómina,
 * y puede quitar la multa si fue un error.
 */
test('multa: notificación al mesero en la campanita, motivo en reportes y nómina, y se puede quitar', async ({ page, request, browser }, info) => {
  test.setTimeout(150_000);
  const adm = await tokenDe(request, 'e2e_administrador');
  const h = { Authorization: `Bearer ${adm}` };
  const suf = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
  const nombrePlato = `Multa Jugo ${suf}`;
  expect((await request.post(`${API}/platos`, { headers: h, data: { nombre: nombrePlato, precio: 1, categoria: 'Bebidas', stockInicial: 20 } })).status()).toBe(201);
  const ocupadas = (await (await request.get(`${API}/mesas/ocupadas`, { headers: h })).json()).map(Number);
  const mesa = Array.from({ length: 12 }, (_, i) => i + 1).find((n) => !ocupadas.includes(n));
  const seudonimo = info.project.name === 'celular' ? 'Señora de lentes' : 'Señora';

  // El mesero toma el pedido en su pantalla
  await entrarComo(page, request, 'e2e_mesero');
  await page.goto('/mesero');
  await page.locator('#mesero-buscar').fill(nombrePlato);
  await page.getByRole('button', { name: new RegExp(`^Agregar ${nombrePlato}`, 'i') }).click();
  await page.getByRole('button', { name: /^Mi Orden/ }).click();
  await page.getByRole('button', { name: 'Enviar a Caja' }).click();
  await page.getByRole('button', { name: `Mesa ${mesa}`, exact: true }).click();
  const confirmar = page.getByRole('dialog', { name: 'Confirmar Pedido' });
  await confirmar.getByRole('textbox', { name: 'Nombre del cliente' }).fill(seudonimo);
  await confirmar.getByRole('button', { name: 'Enviar a Caja' }).click();

  const motivo = `Seudónimo en pedido: «${seudonimo}» (Mesa ${mesa})`;

  // Sin pop-up: la campanita marca una notificación nueva
  await expect(page.getByRole('dialog', { name: /Has sido multado/ })).toHaveCount(0);
  const campana = page.getByRole('button', { name: /^Notificaciones, \d+ sin leer/ });
  await expect(campana).toBeVisible({ timeout: 20_000 });
  await campana.click();
  const panel = page.getByRole('region', { name: 'Tus notificaciones' });
  const nueva = panel.getByRole('listitem').filter({ hasText: 'Has sido multado con $0.25' }).first();
  await expect(nueva).toContainText(`Motivo: en el pedido de Mesa ${mesa} escribiste «${seudonimo}»`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/multa-campana-${info.project.name}.png` });
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
  // El enlace lleva al perfil, donde está el detalle
  await nueva.getByRole('link', { name: /Ver detalle/ }).click();
  await expect(page).toHaveURL(/\/mi-cuenta/);
  await expect(page.locator('.mt-cuenta')).toContainText(motivo);
  // Ya leída: el número desaparece
  await expect(page.getByRole('button', { name: 'Notificaciones', exact: true })).toBeVisible();

  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1280, height: 900 } });
  const adminP = await ctx.newPage();
  await entrarComo(adminP, request, 'e2e_administrador');

  // Reportes › Empleados: el porqué de la multa
  await adminP.goto('/admin/reportes?modulo=empleados');
  const enReporte = adminP.getByRole('row').filter({ hasText: motivo });
  await expect(enReporte).toBeVisible();
  await expect(enReporte).toContainText('$0.25');
  await expect(enReporte).toContainText('Por descontar');
  await adminP.getByRole('heading', { name: 'Multas y descuentos' }).scrollIntoViewIfNeeded();
  await adminP.screenshot({ path: `test-results/multa-reporte-${info.project.name}.png` });

  // El Excel lleva la multa con su motivo en la primera hoja (se lee el archivo descargado)
  const espera = adminP.waitForEvent('download');
  await adminP.getByRole('button', { name: 'Exportar Excel' }).click();
  const descarga = await espera;
  const libro = XLSX.read(readFileSync(await descarga.path()));
  const filasExcel = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1 }).map((r) => r.join(' | '));
  const enExcel = filasExcel.find((t) => t.includes(motivo));
  expect(enExcel, filasExcel.join('\n')).toContain('Por descontar');
  expect(enExcel).toContain('-0.25');
  expect(filasExcel.some((t) => t.startsWith('Multas y descuentos'))).toBe(true);

  // Nómina: el mismo motivo junto al descuento
  await adminP.goto('/admin/rrhh?tab=nomina');
  const enNomina = adminP.getByLabel('Detalle de los descuentos').filter({ hasText: motivo });
  await expect(enNomina).toBeVisible();
  await enNomina.scrollIntoViewIfNeeded();
  await adminP.screenshot({ path: `test-results/multa-nomina-${info.project.name}.png` });

  // Si fue un error, se quita en RRHH › Descuentos
  await adminP.goto('/admin/rrhh?tab=descuentos');
  const fila = adminP.getByRole('row').filter({ hasText: motivo });
  await fila.getByRole('button', { name: /^Quitar descuento/ }).click();
  await adminP.getByRole('dialog', { name: '¿Quitar este descuento?' }).getByRole('button', { name: 'Quitar' }).click();
  await expect(fila).toHaveCount(0);
  await ctx.close();
});

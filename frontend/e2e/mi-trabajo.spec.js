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
  await expect(seccion.getByRole('status').filter({ hasText: /Semana (en curso|pagada)/ })).toBeVisible();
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

/** Al pagar la nómina el empleado ve «Semana pagada», le llega a la campanita y su contador vuelve a cero. */
test('semana pagada: aparece en Mi trabajo y en la campanita, sin montos', async ({ page, request }, info) => {
  const adm = await tokenDe(request, 'e2e_administrador');
  const coc = await tokenDe(request, 'e2e_cocinero');
  const H = (t) => ({ Authorization: `Bearer ${t}` });
  const yo = await (await request.get(`${API}/auth/me`, { headers: H(coc) })).json();
  await request.post(`${API}/attendance`, { headers: H(coc) }); // marca entrada de hoy
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
  const desde = '2020-01-01';
  const p = await (await request.get(`${API}/employees/${yo.id}/payroll-preview?desde=${desde}&hasta=${hoy}`, { headers: H(adm) })).json();
  if (p.dias > 0) {
    const r = await request.post(`${API}/employees/${yo.id}/payroll`, {
      headers: { ...H(adm), 'Idempotency-Key': crypto.randomUUID() },
      data: { desde, hasta: hoy, dias: p.dias, subtotal: p.subtotal, descuentos: p.descuentos, adelanto: p.adelanto, saldoAnterior: p.saldoAnterior, montoEntregado: Math.max(0, p.total), metodoPago: 'transferencia' },
    });
    expect([201, 409]).toContain(r.status()); // el otro proyecto (celular/escritorio) pudo pagarla primero
  }

  await entrarComo(page, request, 'e2e_cocinero');
  await page.goto('/mi-cuenta');
  const semana = page.locator('section.mt').getByRole('status').filter({ hasText: 'Semana pagada' });
  await expect(semana).toBeVisible();
  await expect(semana).toContainText('La nueva semana empieza con tu próxima entrada');
  await expect(semana).not.toContainText('$');
  await expect(page.locator('.mt-tarjeta__dia.pagado').first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.locator('section.mt').screenshot({ path: `test-results/semana-pagada-${info.project.name}.png` });

  await page.getByRole('button', { name: /^Notificaciones/ }).click();
  await expect(page.getByRole('region', { name: 'Tus notificaciones' }).getByRole('listitem').filter({ hasText: 'Semana pagada' }).first()).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map((v) => v.id)).toEqual([]);
});

/** Marcar la salida desde el menú actualiza «Mi trabajo» sin recargar la página. */
test('la salida aparece en Mi trabajo al instante', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'escritorio', 'una sola salida por día y usuario');
  const mes = await tokenDe(request, 'e2e_mesero');
  const H = { Authorization: `Bearer ${mes}` };
  const hoyAsis = await (await request.get(`${API}/attendance/today`, { headers: H })).json();
  if (!hoyAsis?.entrada) await request.post(`${API}/attendance`, { headers: H }); // entrada por la API
  test.skip(!!hoyAsis?.salida, 'ya tenía la salida de hoy');

  await entrarComo(page, request, 'e2e_mesero');
  await page.goto('/mi-cuenta');
  const fila = page.getByRole('table', { name: /Entradas y salidas/ }).getByRole('row').nth(1);
  await expect(fila).toContainText('Sin marcar');
  await page.getByRole('button', { name: /^Cuenta de/ }).click();
  await page.getByRole('button', { name: 'Marcar salida' }).click();
  await page.getByRole('button', { name: 'Sí, registrar' }).click();
  await expect(fila).not.toContainText('Sin marcar'); // sin recargar
});

/** El administrador no tiene perfil: entra directo a su panel (ni «Mi trabajo» ni «Mi cuenta» en el menú). */
test('el administrador va directo a su panel, sin perfil', async ({ page, request }) => {
  await entrarComo(page, request, 'e2e_administrador');
  await page.goto('/mi-cuenta');
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByText('No pudimos cargar esta información')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^(Mi trabajo|Mi cuenta)$/ })).toHaveCount(0);
});

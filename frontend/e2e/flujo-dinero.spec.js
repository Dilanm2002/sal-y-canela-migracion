import { expect, test } from '@playwright/test';
import { API, entrar, entrarComo, tokenDe } from './ayuda';

/**
 * El flujo del dinero de punta a punta, como lo usa el restaurante:
 * el cliente pide en la carta → cocina ve la comanda → caja cobra en efectivo con cambio →
 * el pedido aparece en Cobrados → caja cierra el día. Cada proyecto (escritorio / celular) usa su
 * propio plato y su propia mesa, así las dos pasadas no se pisan.
 */
test.describe.serial('pedir → cocina → cobrar → cerrar caja', () => {
  let plato;
  let mesa;

  test.beforeAll(async ({ request }, info) => {
    // Nombre único por pasada (letras: la carta los guarda en «Title Case») y una mesa libre
    const sufijo = Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 5);
    plato = `Seco E2E ${info.project.name === 'celular' ? 'Celular' : 'Escritorio'} ${sufijo[0].toUpperCase()}${sufijo.slice(1)}`;
    const token = await tokenDe(request, 'e2e_administrador');
    const ocupadas = await (await request.get(`${API}/mesas/ocupadas`, { headers: { Authorization: `Bearer ${token}` } })).json();
    mesa = Array.from({ length: 12 }, (_, i) => i + 1).find((n) => !ocupadas.map(Number).includes(n));
    const r = await request.post(`${API}/platos`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { nombre: plato, precio: 3.5, categoria: 'Almuerzos', ingredientes: ['Arroz', 'Sopa del día'], stockInicial: 20 },
    });
    expect(r.status(), await r.text()).toBe(201);
  });

  test('el cliente pide desde la carta', async ({ page }) => {
    await entrar(page, 'e2e_usuario');
    await page.goto('/menu');
    await page.getByRole('button', { name: `Ordenar ${plato}` }).click();
    // Se suma directo a Mi Orden o, si el plato tiene opciones, primero se abre su detalle
    const enOrden = page.getByRole('button', { name: /^Mi Orden 1/ });
    const detalle = page.getByRole('dialog').getByRole('button', { name: /Ordenar$/ });
    await expect(enOrden.or(detalle)).toBeVisible();
    if (await detalle.isVisible()) await detalle.click();
    await enOrden.click();
    await expect(page.locator('.cart-item__name', { hasText: plato })).toBeVisible();
    await page.getByRole('button', { name: 'Enviar a Caja' }).click();
    await page.getByRole('button', { name: `Mesa ${mesa}`, exact: true }).click();
    await expect(page.getByLabel('Resumen del pedido')).toContainText(plato);
    await page.getByRole('button', { name: 'Enviar a Caja' }).click();
    await expect(page.getByText('¡Pedido enviado!')).toBeVisible();
  });

  test('cocina ve la comanda de la mesa', async ({ page, request }) => {
    await entrarComo(page, request, 'e2e_cocinero');
    await page.goto('/cocina');
    const comanda = page.getByRole('article', { name: `Mesa ${mesa}` });
    await expect(comanda).toBeVisible();
    await expect(comanda).toContainText(plato);
  });

  test('caja cobra en efectivo y calcula el cambio', async ({ page, request }) => {
    await entrarComo(page, request, 'e2e_cajero');
    await page.goto('/caja');
    const tarjeta = page.getByRole('article', { name: new RegExp(`Mesa ${mesa}, \\$3\\.50`) });
    await expect(tarjeta).toBeVisible();
    await tarjeta.getByRole('button', { name: 'Cobrar' }).click();
    const modal = page.getByRole('dialog', { name: 'Cobrar Pedido' });
    await modal.getByLabel('Monto recibido').fill('5');
    await modal.getByRole('button', { name: 'Cobrar $3.50' }).click();
    const listo = page.getByRole('dialog', { name: '¡Pedido cobrado!' });
    await expect(listo).toBeVisible();
    await expect(listo).toContainText('1.50'); // cambio a entregar
    await listo.getByRole('button', { name: 'Listo' }).click();
    // Ya no está por cobrar; sí en Cobrados
    await expect(tarjeta).toHaveCount(0);
    await page.getByRole('button', { name: 'Cobrados' }).click();
    await expect(page.getByText(`Mesa ${mesa}`, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });

  test('caja cierra el día (a ciegas: el cajero no ve lo esperado)', async ({ page, request }) => {
    await entrarComo(page, request, 'e2e_cajero');
    await page.goto('/caja?tab=cierre');
    // Si otra pasada ya cerró hoy, se corrige el cierre (mismo formulario)
    const fondo = page.getByRole('textbox', { name: 'Fondo inicial', exact: true });
    const editar = page.getByRole('button', { name: /Editar cierre/ });
    await expect(fondo.or(editar)).toBeVisible();
    if (await editar.isVisible()) await editar.click();
    await page.getByRole('textbox', { name: 'Fondo inicial', exact: true }).fill('20');
    await page.getByRole('textbox', { name: 'Efectivo contado', exact: true }).fill('23.50');
    await page.getByRole('button', { name: /Cerrar caja|Guardar cierre/ }).last().click();
    // Confirmación
    await page.getByRole('dialog', { name: /cierre|caja/i }).getByRole('button', { name: /^(Cerrar caja|Actualizar cierre)$/ }).click();
    await expect(page.getByRole('heading', { name: 'Caja cerrada' })).toBeVisible();
    await expect(page.getByText(/Efectivo esperado/i)).toHaveCount(0);
  });
});

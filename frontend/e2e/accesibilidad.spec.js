import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { entrarComo } from './ayuda';

/**
 * Accesibilidad (WCAG 2.1 AA, con axe-core) de cada pantalla de cada rol, en escritorio y celular.
 * Falla si hay problemas graves o críticos. Deja una captura de página completa de cada pantalla
 * en test-results/capturas/ para la revisión visual.
 */
const PANTALLAS = [
  { rol: null, rutas: ['/', '/menu', '/contacto', '/login', '/registro', '/privacidad', '/ponche-suizo'] },
  { rol: 'e2e_usuario', rutas: ['/mi-cuenta'] },
  { rol: 'e2e_mesero', rutas: ['/mesero'] },
  { rol: 'e2e_cocinero', rutas: ['/cocina'] },
  {
    rol: 'e2e_cajero',
    rutas: ['/caja', '/caja?tab=cobrados', '/caja?tab=gastos', '/caja?tab=productos', '/caja?tab=stock', '/caja?tab=menu', '/caja?tab=cierre'],
  },
  {
    rol: 'e2e_administrador',
    rutas: [
      '/admin', '/admin/productos', '/admin/pedidos', '/admin/stock', '/admin/menu-dia', '/admin/recetas', '/admin/empleados',
      '/admin/clientes', '/admin/rrhh', '/admin/reportes', '/admin/consultas', '/admin/gastos', '/admin/mensajes',
    ],
  },
];

for (const { rol, rutas } of PANTALLAS) {
  for (const ruta of rutas) {
    test(`${rol ?? 'visitante'} ${ruta}`, async ({ page, request }, info) => {
      if (rol) await entrarComo(page, request, rol);
      await page.goto(ruta);
      await expect(page.locator('h1, h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600); // animaciones de entrada
      const nombre = `${info.project.name}-${rol ?? 'visitante'}${ruta.replace(/[/?=]+/g, '-')}`.replace(/-+$/, '');
      await page.screenshot({ path: `test-results/capturas/${nombre}.png`, fullPage: true });

      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      // Los moderados y menores quedan anotados en el informe (no detienen el pipeline)
      for (const v of r.violations.filter((x) => x.impact !== 'serious' && x.impact !== 'critical')) {
        test.info().annotations.push({ type: `a11y ${v.impact}`, description: `${v.id}: ${v.help} (${v.nodes.length})` });
        if (process.env.A11Y_DETALLE) console.warn(`[a11y] ${ruta} ${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
      }
      const graves = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      const detalle = graves.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 4).map((n) => `   ${n.target.join(' ')} → ${n.failureSummary?.split('\n')[1] ?? ''}`).join('\n')}`);
      expect(detalle, `Problemas de accesibilidad en ${ruta}`).toEqual([]);
    });
  }
}

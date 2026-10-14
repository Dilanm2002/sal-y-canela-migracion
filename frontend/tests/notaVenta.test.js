import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construirNotaVentaHtml, numeroNota } from '../src/utils/notaVenta.js';

const pedido = {
  ped_total: '5.50',
  mes_numero: 3,
  cliente_nombre: '<b>Ana</b>',
  items: [{ plat_nombre: 'Seco <x>', cantidad: 2, precio_unit: '2.75', exclusiones: [] }],
  pagos: [{ metodo_id: 'met001', pago_monto: '5.50' }],
};

test('numeroNota: NV- con 6 dígitos', () => {
  assert.equal(numeroNota('FACT-000123'), 'NV-000123');
  assert.equal(numeroNota('FACT-42'), 'NV-000042');
  assert.equal(numeroNota(null), 'NV-000000');
});

test('la nota escapa el texto de la BD y muestra mesa, total y hora de Ecuador', () => {
  const { numNota, html } = construirNotaVentaHtml(pedido, 'FACT-000123', undefined, '2026-10-13T17:05:00Z');
  assert.equal(numNota, 'NV-000123');
  assert.ok(html.includes('&lt;b&gt;Ana&lt;/b&gt;'));
  assert.ok(!html.includes('<b>Ana</b>'));
  assert.ok(html.includes('Seco &lt;x&gt;'));
  assert.ok(html.includes('Mesa 3'));
  assert.ok(html.includes('$5.50'));
  assert.ok(html.includes('12:05'));
});

test('sin nombre de cliente la nota sale a Consumidor Final', () => {
  const { html } = construirNotaVentaHtml({ ...pedido, cliente_nombre: null }, 'FACT-1');
  assert.ok(html.includes('Consumidor Final'));
});

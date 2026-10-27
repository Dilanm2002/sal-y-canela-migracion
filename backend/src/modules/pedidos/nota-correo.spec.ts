import { readFileSync } from 'fs';
import { join } from 'path';
import { htmlNotaSegura, numeroNota } from './pedido.calculos';

describe('Nota de Venta por correo (auditoría B3)', () => {
  it('acepta la nota real que genera el frontend (utils/notaVenta.js)', () => {
    const html = readFileSync(join(__dirname, '__fixtures__', 'nota-venta.html'), 'utf8');
    expect(htmlNotaSegura(html)).toBe(true);
  });

  it.each([
    '<a href="https://phishing.example">Paga aquí</a>',
    '<img src="https://tracker.example/x.gif">',
    '<script>alert(1)</script>',
    '<div onclick="x()">x</div>',
    '<p onmouseover = "x()">x</p>',
    '<style>body{background:url(https://x.example)}</style>',
    '<meta http-equiv="refresh" content="0;url=https://x.example">',
    '<form action="https://x.example"><input name="pin"></form>',
    '<style>@import "https://x.example/a.css";</style>',
    '<svg><use></use></svg>',
    '<div/onclick="x()">x</div>',
    '<p>Pague aquí: https://phishing.example</p>',
    '<p>Visita www.phishing.example</p>',
  ])('rechaza contenido activo o con enlaces: %s', (html) => {
    expect(htmlNotaSegura(html)).toBe(false);
  });

  it('el número de nota sale de la factura', () => {
    expect(numeroNota('FACT-000123')).toBe('NV-000123');
    expect(numeroNota('FACT-45')).toBe('NV-000045');
  });
});

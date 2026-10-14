import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, dinero, fmtHora, horaEc, nombrePedido, num, round2, sinAcentos, sinPL, textoMesa, textoMetodoPago, todayEc,
} from '../src/utils/format.js';

test('num y round2 aceptan strings de Postgres y valores inválidos', () => {
  assert.equal(num('12.50'), 12.5);
  assert.equal(num(null), 0);
  assert.equal(num('abc'), 0);
  assert.equal(round2(0.1 + 0.2), 0.3);
  assert.equal(round2('12.345'), 12.35);
});

test('dinero usa el formato literal del estático', () => {
  assert.equal(dinero(5), '$5.00');
  assert.equal(dinero('3.5'), '$3.50');
  assert.equal(dinero(undefined), '$0.00');
});

test('fechas y horas en America/Guayaquil', () => {
  assert.match(todayEc(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(horaEc(), /^\d{2}:\d{2}$/);
  assert.equal(fmtHora('14:05:33'), '14:05');
  // 17:05 UTC = 12:05 en Ecuador (UTC−5, sin horario de verano)
  assert.equal(fmtHora('2026-10-13T17:05:00Z'), '12:05');
  assert.equal(fmtHora(null), '');
});

test('addDays cruza meses y años', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('textoMesa y nombrePedido', () => {
  assert.equal(textoMesa({ es_para_llevar: true, mes_numero: 3 }), 'Para llevar');
  assert.equal(textoMesa({ mes_numero: 7 }), 'Mesa 7');
  assert.equal(textoMesa({}), 'Mesa —');
  assert.equal(sinPL('PL:Ana'), 'Ana');
  assert.equal(nombrePedido({ cliente_nombre: 'PL:Ana' }), 'Ana');
  assert.equal(nombrePedido({ nombre_usuario: 'pedro' }), 'pedro');
  assert.equal(nombrePedido({}), 'Invitado');
});

test('textoMetodoPago: simple y mixto con cambio', () => {
  assert.equal(textoMetodoPago([]), '—');
  assert.equal(textoMetodoPago([{ metodo_id: 'met004' }]), 'Transferencia');
  assert.equal(
    textoMetodoPago([{ metodo_id: 'met001', pago_monto: '10', pago_cambio: '2' }, { metodo_id: 'met004', pago_monto: '4.5' }]),
    'Mixto (Efectivo $8.00 + Transferencia $4.50)',
  );
});

test('sinAcentos normaliza búsquedas', () => {
  assert.equal(sinAcentos('  Jugo de Maracuyá '), 'jugo de maracuya');
  assert.equal(sinAcentos(null), '');
});

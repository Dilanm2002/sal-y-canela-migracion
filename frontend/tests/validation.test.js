import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  correo, documento, esCedulaEc, fecha, mascaraNumero, nombrePersona, numero, password, telefono, texto, usuario,
} from '../src/utils/validation.js';

test('cédula ecuatoriana: dígito verificador y provincia', () => {
  assert.equal(esCedulaEc('1710034065'), true);
  assert.equal(esCedulaEc('1710034066'), false);
  assert.equal(esCedulaEc('2510034065'), false);
  assert.equal(documento(''), null);
  assert.match(documento('12345'), /10 dígitos/);
});

test('teléfono: celular 09 + 8 y fijo 0[2-7] + 7', () => {
  assert.equal(telefono('0991234567'), null);
  assert.equal(telefono('022345678'), null);
  assert.match(telefono('099123'), /10 dígitos/);
  assert.match(telefono('991234567'), /empieza con 0/);
  assert.equal(telefono(''), null);
  assert.match(telefono('', { requerido: true }), /obligatorio/);
});

test('texto libre legible', () => {
  assert.equal(texto('Compra de gas', { min: 2 }), null);
  assert.match(texto('12345678'), /no solo números/);
  assert.match(texto('aaaaaaaa'), /repetido/);
  assert.match(texto('', { que: 'La descripción' }), /La descripción es obligatorio/);
});

test('nombres, usuario, contraseña y correo', () => {
  assert.equal(nombrePersona('María José'), null);
  assert.match(nombrePersona('Ana3'), /solo puede tener letras/);
  assert.equal(usuario('omar.v_1981'), null);
  assert.match(usuario('ab'), /al menos 3/);
  assert.match(usuario('con espacio'), /sin espacios/);
  assert.equal(password('Quinoa7mesa'), null);
  assert.match(password('clave20'), /al menos 8/);
  assert.match(password('soloLetras'), /letras y números/);
  assert.match(password('12345678'), /letras y números/);
  assert.match(password('clave2026'), /fácil de adivinar/);
  assert.match(password('SalyCanela2026'), /fácil de adivinar/);
  assert.match(password('Contraseña1'), /fácil de adivinar/);
  assert.equal(correo('ana@correo.com'), null);
  assert.ok(correo('ana@correo'));
});

test('numero: rango y decimales', () => {
  assert.equal(numero('12.5', { min: 0, max: 999.99 }), null);
  assert.match(numero('12.555'), /hasta 2 decimales/);
  assert.match(numero('-1', { min: 0 }), /como mínimo 0/);
  assert.match(numero('1000', { max: 999.99 }), /no puede superar/);
  assert.equal(numero('', { requerido: false }), null);
});

test('mascaraNumero limita enteros y decimales', () => {
  assert.equal(mascaraNumero('1231231313131313', { enteros: 3 }), '123');
  assert.equal(mascaraNumero('12,345'), '12.34');
  assert.equal(mascaraNumero('-5', { negativo: true }), '-5');
  assert.equal(mascaraNumero('-5'), '5');
});

test('fecha dentro de rango', () => {
  assert.equal(fecha('2026-10-13', { max: '2026-10-14' }), null);
  assert.match(fecha('2026-10-15', { max: '2026-10-14' }), /posterior al 14\/10\/2026/);
  assert.match(fecha('13/10/2026'), /no es válida/);
});

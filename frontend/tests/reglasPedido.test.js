import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularPrecioConExclusiones, esSegundo, formatoExclusiones, lineIdDe, lineKey, precioLinea, tipoLinea } from '../src/utils/reglas-pedido.js';
import { esTextoRepetitivo, validarContacto } from '../src/utils/validation.js';

test('almuerzo sin sopa = −$0.50 (regla del segundo)', () => {
  assert.equal(calcularPrecioConExclusiones({ precio: 3, categoria: 'Almuerzos' }, [{ id: 'ing1', nombre: 'Sopa del día' }]), 2.5);
  assert.equal(calcularPrecioConExclusiones({ precio: 3, categoria: 'Almuerzos' }, ['SÓPA de quinua']), 2.5);
  assert.equal(calcularPrecioConExclusiones({ precio: 3, categoria: 'Desayunos' }, ['Sopa']), 3);
  assert.equal(calcularPrecioConExclusiones({ precio: 3, categoria: 'Almuerzos' }, ['Arroz']), 3);
  assert.equal(calcularPrecioConExclusiones({ precio: 3, categoria: 'Almuerzos' }, ['Sopa del día', 'Sopa de quinua']), 2.5); // una sola vez
});

test('Individual / Segundo / Almuerzo', () => {
  assert.deepEqual(formatoExclusiones(['Sopa', 'Arroz']), { individual: true, resto: ['Arroz'] });
  assert.equal(esSegundo('Almuerzos', ['Sopa']), true);
  assert.equal(tipoLinea('Almuerzos', []), 'Almuerzo');
  assert.equal(tipoLinea('Almuerzos', ['Sopa']), 'Segundo');
  assert.equal(tipoLinea('Bebidas', []), null);
});

test('lineKey separa exclusiones, para llevar y opciones', () => {
  assert.equal(lineKey([], false, []), '');
  assert.equal(lineKey([{ id: 'b' }, { id: 'a' }], true, [{ opcionId: 'o1' }]), 'a|b::llevar::op:o1');
  assert.equal(lineIdDe('plat001', [], false, []), 'plat001');
  assert.equal(lineIdDe('plat001', [], true, []), 'plat001::::llevar');
});

test('contacto: texto repetitivo y correo restringido', () => {
  assert.equal(esTextoRepetitivo('jajajaja'), true);
  assert.equal(esTextoRepetitivo('María José'), false);
  assert.deepEqual(validarContacto({ nombre: 'Ana Pérez', email: 'ana@gmail.com', mensaje: 'Quisiera reservar una mesa.' }), {});
  assert.ok(validarContacto({ nombre: 'Ana', email: 'ana@empresa.com', mensaje: 'Hola, buenas tardes.' }).email);
});

test('almuerzo para llevar = +$0.25 de envase (solo Almuerzos, igual que el servidor)', () => {
  const almuerzo = { precio: 3.5, categoria: 'Almuerzos' };
  assert.equal(precioLinea(almuerzo, [], true), 3.75);
  assert.equal(precioLinea(almuerzo, [], false), 3.5);
  assert.equal(precioLinea(almuerzo, ['Sopa del día'], true), 3.25);
  assert.equal(precioLinea({ precio: 1.5, categoria: 'Bebidas' }, [], true), 1.5);
});

test('descuento por ingrediente: Desayuno Continental sin jugo −$0.50 (igual que el backend)', async () => {
  const { calcularPrecioConExclusiones, precioLinea } = await import('../src/utils/reglas-pedido.js');
  const desayuno = { precio: 3.5, categoria: 'Desayunos', ingredientes: [{ id: 'j', nombre: 'Jugo', descuento: 0.5 }, { id: 'p', nombre: 'Pan', descuento: 0 }] };
  assert.equal(calcularPrecioConExclusiones(desayuno, [{ id: 'j', nombre: 'Jugo' }]), 3);
  assert.equal(calcularPrecioConExclusiones(desayuno, ['jugo']), 3);
  assert.equal(calcularPrecioConExclusiones(desayuno, [{ id: 'p', nombre: 'Pan' }]), 3.5);
  // Forma de la API (mesero): pi_descuento como texto
  assert.equal(precioLinea({ precio: 3.5, categoria: 'Desayunos', ingredientes: [{ ing_id: 'j', ing_nombre: 'Jugo', pi_descuento: '0.50' }] }, [{ id: 'j', nombre: 'Jugo' }]), 3);
  // La sopa del almuerzo no se descuenta dos veces
  const almuerzo = { precio: 3.5, categoria: 'Almuerzos', ingredientes: [{ id: 's', nombre: 'Sopa', descuento: 0.5 }] };
  assert.equal(calcularPrecioConExclusiones(almuerzo, [{ id: 's', nombre: 'Sopa' }]), 3);
});

test('sopas de la comanda: almuerzos completos y Sopas (igual que el backend)', async () => {
  const { sopasDeLineas } = await import('../src/utils/reglas-pedido.js');
  assert.equal(sopasDeLineas([
    { cat_nombre: 'Almuerzos', cantidad: 2, exclusiones: [] },
    { cat_nombre: 'Almuerzos', cantidad: 1, exclusiones: [{ id: 's', nombre: 'Sopa' }] },
    { cat_nombre: 'Sopas', cantidad: 1 },
    { cat_nombre: 'Desayunos', cantidad: 4 },
  ]), 3);
});

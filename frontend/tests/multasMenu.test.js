import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anteriorHabil, evitaMulta, menuEditable } from '../src/utils/multasMenu.js';

// Noviembre 2026: lunes 2 … viernes 6, lunes 9 (igual que el backend)
test('gracia hasta el siguiente día hábil: solo cuentan lunes a viernes', () => {
  assert.equal(anteriorHabil('2026-11-06'), '2026-11-05');
  assert.equal(anteriorHabil('2026-11-09'), '2026-11-06'); // lunes → viernes
  assert.equal(menuEditable('2026-11-05', '2026-11-06'), true);
  assert.equal(menuEditable('2026-11-04', '2026-11-06'), false);
  assert.equal(menuEditable('2026-11-06', '2026-11-09'), true); // el del viernes, el lunes
  assert.equal(menuEditable('2026-11-10', '2026-11-09'), true); // el futuro
});

test('el aviso «regístralo hoy» solo sale si todavía evita la multa', () => {
  assert.equal(evitaMulta('2026-11-05', '2026-11-06'), false); // jueves 5: ya se multó (semana sin gracia)
  assert.equal(evitaMulta('2026-11-06', '2026-11-09'), true); // viernes 6: el lunes todavía se evita
  assert.equal(evitaMulta('2026-11-06', '2026-11-10'), false); // el martes ya venció
});

test('feriado (viernes 20/11/2026): el lunes siguiente el día hábil anterior es el jueves', async () => {
  assert.equal(anteriorHabil('2026-11-23'), '2026-11-19');
});

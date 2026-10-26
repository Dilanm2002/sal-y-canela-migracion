import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estaAbierto } from '../src/utils/horario.js';

// Ecuador es UTC-5 todo el año: 12:00 UTC = 07:00 en Quito
test('horario de atención: lunes a viernes de 7:00 a 18:00 (hora de Ecuador)', () => {
  assert.equal(estaAbierto(new Date('2026-10-26T11:59:00Z')), false); // lunes 06:59
  assert.equal(estaAbierto(new Date('2026-10-26T12:00:00Z')), true); // lunes 07:00
  assert.equal(estaAbierto(new Date('2026-10-26T22:59:00Z')), true); // lunes 17:59
  assert.equal(estaAbierto(new Date('2026-10-26T23:00:00Z')), false); // lunes 18:00
  assert.equal(estaAbierto(new Date('2026-10-31T04:30:00Z')), false); // viernes 23:30 (sábado en UTC)
  assert.equal(estaAbierto(new Date('2026-10-31T15:00:00Z')), false); // sábado 10:00
  assert.equal(estaAbierto(new Date('2026-11-01T15:00:00Z')), false); // domingo 10:00
});

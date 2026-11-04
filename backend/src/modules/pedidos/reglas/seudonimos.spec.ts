import { esSeudonimo } from './seudonimos';

describe('esSeudonimo (multa al mesero)', () => {
  it.each([
    'Señora', 'señora', 'SEÑORA', 'Senora', 'Señora lentes', 'Señora de lentes', 'Señora de la gorra', 'Señor', 'Sr.', 'Sra.', 'Joven',
    'Joven de camisa azul', 'Caballero', 'Don', 'Doña', 'Mami', 'Cliente', 'Señor de la mesa', 'Lentes', 'Niña',
  ])('«%s» es seudónimo', (nombre) => {
    expect(esSeudonimo(nombre)).toBe(true);
  });

  it.each([
    'María', 'Neri abaldo', 'David castillo', 'Señora María', 'Don Luis', 'Doña Rosa', 'Doctor Pérez', 'Señora Moreno', 'Señor Blanco',
    'Señora Clara', 'Nina', 'Señora de Pérez', 'Andrés',
  ])('«%s» lleva un nombre: no se multa', (nombre) => {
    expect(esSeudonimo(nombre)).toBe(false);
  });

  it('sin nombre no hay seudónimo', () => {
    expect(esSeudonimo('')).toBe(false);
    expect(esSeudonimo('   ')).toBe(false);
    expect(esSeudonimo(null)).toBe(false);
    expect(esSeudonimo(undefined)).toBe(false);
  });
});

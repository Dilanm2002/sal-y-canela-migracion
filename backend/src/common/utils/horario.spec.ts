import { estaAbierto, pedidosSinHorario } from './horario';

// Ecuador es UTC-5 todo el año: 12:00 UTC = 07:00 en Quito
describe('estaAbierto (horario de atención, hora de Ecuador)', () => {
  it('abre a las 7:00 y cierra a las 18:00 de lunes a viernes', () => {
    expect(estaAbierto(new Date('2026-10-26T11:59:00Z'))).toBe(false); // lunes 06:59
    expect(estaAbierto(new Date('2026-10-26T12:00:00Z'))).toBe(true); // lunes 07:00
    expect(estaAbierto(new Date('2026-10-26T22:59:00Z'))).toBe(true); // lunes 17:59
    expect(estaAbierto(new Date('2026-10-26T23:00:00Z'))).toBe(false); // lunes 18:00
  });
  it('usa el día de Ecuador, no el de UTC', () => {
    // Viernes 23:30 en Quito ya es sábado en UTC: cerrado igual; viernes 10:00 abierto
    expect(estaAbierto(new Date('2026-10-31T04:30:00Z'))).toBe(false);
    expect(estaAbierto(new Date('2026-10-30T15:00:00Z'))).toBe(true);
  });
  it('sábado y domingo, cerrado', () => {
    expect(estaAbierto(new Date('2026-10-31T15:00:00Z'))).toBe(false); // sábado 10:00
    expect(estaAbierto(new Date('2026-11-01T15:00:00Z'))).toBe(false); // domingo 10:00
  });
  it('PEDIDOS_SIN_HORARIO=true desactiva la regla', () => {
    const antes = process.env.PEDIDOS_SIN_HORARIO;
    process.env.PEDIDOS_SIN_HORARIO = 'true';
    expect(pedidosSinHorario()).toBe(true);
    if (antes === undefined) delete process.env.PEDIDOS_SIN_HORARIO;
    else process.env.PEDIDOS_SIN_HORARIO = antes;
  });
});

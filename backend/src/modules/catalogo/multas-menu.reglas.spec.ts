import { anteriorHabil, diasVencidos, esHabil, menuEditable, siguienteHabil, textoDia } from './multas-menu.reglas';

// Noviembre 2026: lunes 2 … viernes 6, sábado 7, domingo 8, lunes 9
describe('multas por menú del día sin registrar', () => {
  it('solo cuentan los días de lunes a viernes', () => {
    expect(['2026-11-02', '2026-11-06'].every(esHabil)).toBe(true);
    expect(['2026-11-07', '2026-11-08'].some(esHabil)).toBe(false);
    expect(siguienteHabil('2026-11-06')).toBe('2026-11-09'); // viernes → lunes
    expect(anteriorHabil('2026-11-09')).toBe('2026-11-06'); // lunes → viernes
  });

  it('esta semana (antes del viernes 6) no hay gracia: el viernes se multan lunes a jueves', () => {
    expect(diasVencidos('2026-11-06')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);
  });

  it('desde el viernes 6 sí hay gracia hasta el siguiente día hábil', () => {
    expect(diasVencidos('2026-11-09')).not.toContain('2026-11-06'); // el lunes todavía se registra
    expect(diasVencidos('2026-11-10')).toContain('2026-11-06');
  });

  it('con gracia (fechas de prueba): el jueves todavía se puede registrar el viernes', () => {
    expect(diasVencidos('2020-03-06', '2020-03-02', '2020-03-02')).toEqual(['2020-03-02', '2020-03-03', '2020-03-04']);
    expect(menuEditable('2026-11-05', '2026-11-06')).toBe(true);
    expect(menuEditable('2026-11-04', '2026-11-06')).toBe(false);
  });

  it('el menú del viernes se registra hasta el lunes; el martes ya está vencido', () => {
    expect(menuEditable('2026-11-06', '2026-11-09')).toBe(true);
    expect(diasVencidos('2026-11-09')).not.toContain('2026-11-06');
    expect(diasVencidos('2026-11-10')).toContain('2026-11-06');
    expect(diasVencidos('2026-11-10')).not.toContain('2026-11-07'); // sábado nunca
  });

  it('antes de la fecha de inicio no se multa', () => {
    expect(diasVencidos('2026-11-02')).toEqual([]);
    expect(diasVencidos('2026-11-03')).toEqual(['2026-11-02']);
  });

  it('feriado (viernes 20/11/2026): no se multa y no cuenta para el plazo', () => {
    expect(esHabil('2026-11-20')).toBe(false);
    expect(diasVencidos('2026-11-30')).not.toContain('2026-11-20');
    expect(siguienteHabil('2026-11-19')).toBe('2026-11-23'); // el menú del jueves se registra hasta el lunes
    expect(diasVencidos('2026-11-23')).not.toContain('2026-11-19');
    expect(diasVencidos('2026-11-24')).toContain('2026-11-19');
  });

  it('texto del día para el motivo', () => {
    expect(textoDia('2026-11-02')).toBe('lunes 02/11/2026');
  });
});

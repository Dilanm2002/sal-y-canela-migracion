import { BadRequestException } from '@nestjs/common';
import { calcularCierre, esGastoDeHoy, fechaHoraGasto, normalizarHora, rangoGastos } from './caja.reglas';

describe('calcularCierre', () => {
  it('esperado = fondo + ventas en efectivo − gastos en efectivo; diferencia = contado − esperado', () => {
    expect(calcularCierre({ fondoInicial: 50, efectivoVentas: '120.35', gastosCaja: '10.10', efectivoContado: 160 })).toEqual({
      efectivoVentas: 120.35,
      gastosCaja: 10.1,
      esperado: 160.25,
      diferencia: -0.25,
    });
  });

  it('redondea a centavos sin errores de coma flotante', () => {
    const c = calcularCierre({ fondoInicial: 0.1, efectivoVentas: '0.2', gastosCaja: '0', efectivoContado: 0.3 });
    expect(c.esperado).toBe(0.3);
    expect(c.diferencia).toBe(0);
  });

  it('día sin ventas ni gastos: esperado = fondo', () => {
    expect(calcularCierre({ fondoInicial: 40, efectivoVentas: null, gastosCaja: undefined, efectivoContado: 45 })).toMatchObject({
      esperado: 40,
      diferencia: 5,
    });
  });
});

describe('rangoGastos', () => {
  const hoy = '2026-10-13';
  it('por defecto: últimos 30 días hasta hoy', () => {
    expect(rangoGastos(hoy)).toEqual({ desde: '2026-09-13', hasta: hoy });
  });
  it('solo hasta: 30 días antes de hasta', () => {
    expect(rangoGastos(hoy, undefined, '2026-03-01')).toEqual({ desde: '2026-01-30', hasta: '2026-03-01' });
  });
  it('solo desde: hasta hoy', () => {
    expect(rangoGastos(hoy, '2026-10-01')).toEqual({ desde: '2026-10-01', hasta: hoy });
  });
  it('desde > hasta → 400', () => {
    expect(() => rangoGastos(hoy, '2026-10-10', '2026-10-01')).toThrow(BadRequestException);
  });
  it('fecha inválida → 400', () => {
    expect(() => rangoGastos(hoy, '2026-02-30')).toThrow(BadRequestException);
    expect(() => rangoGastos(hoy, undefined, '13/10/2026')).toThrow(BadRequestException);
  });
});

describe('fechaHoraGasto', () => {
  const hoy = '2026-10-13';
  it('sin fecha ni hora usa hoy y la hora actual de Ecuador', () => {
    expect(fechaHoraGasto(hoy, '20:15:00')).toEqual({ fecha: hoy, hora: '20:15:00' });
  });
  it('acepta fecha pasada y hora HH:MM', () => {
    expect(fechaHoraGasto(hoy, '20:15:00', '2026-10-12', '09:30')).toEqual({ fecha: '2026-10-12', hora: '09:30:00' });
  });
  it('fecha futura → 400', () => {
    expect(() => fechaHoraGasto(hoy, '20:15:00', '2026-10-14')).toThrow(BadRequestException);
  });
});

describe('normalizarHora / esGastoDeHoy', () => {
  it('normaliza HH:MM a HH:MM:SS', () => {
    expect(normalizarHora('07:05')).toBe('07:05:00');
    expect(normalizarHora('07:05:09')).toBe('07:05:09');
    expect(normalizarHora(undefined)).toBeUndefined();
  });
  it('solo el gasto con fecha de hoy se puede borrar', () => {
    expect(esGastoDeHoy('2026-10-13', '2026-10-13')).toBe(true);
    expect(esGastoDeHoy('2026-10-12', '2026-10-13')).toBe(false);
  });
});

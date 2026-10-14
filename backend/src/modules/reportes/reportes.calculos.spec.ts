import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ExportQueryDto, FechaQueryDto, RangoQueryDto } from './dto/reportes.dto';
import {
  PagoFila,
  PedidoCobrado,
  clienteTexto,
  desgloseOrdenado,
  desglosePorMetodo,
  fechaHoraEc,
  kpisPeriodo,
  mesaTexto,
  metodoPagoTexto,
  nombreArchivoReporte,
  productosVendidos,
  rangoHoy,
  rangoMesActual,
  rangoUltimos30,
  resolverRango,
  resumenCuadre,
  ventasPorCategoria,
} from './reportes.calculos';

const pago = (metodo_nombre: string, pago_monto: string, pago_cambio = '0.00'): PagoFila => ({ metodo_id: 'met', metodo_nombre, pago_monto, pago_cambio });

const cobrado = (over: Partial<PedidoCobrado>): PedidoCobrado => ({
  ped_id: 'ped1',
  ped_total: '0.00',
  ped_fecha: '2026-10-13',
  ped_cobrado_en: null,
  ped_nombre_invitado: null,
  usu_id: null,
  ped_creado_rol: null,
  mes_numero: null,
  items: [],
  fact_numero: null,
  pagos: [],
  ...over,
});

describe('rangos', () => {
  it('por defecto usa la fecha de Ecuador que se le pase', () => {
    expect(rangoUltimos30('2026-10-13')).toEqual({ desde: '2026-09-13', hasta: '2026-10-13' });
    expect(rangoMesActual('2026-10-13')).toEqual({ desde: '2026-10-01', hasta: '2026-10-13' });
    expect(rangoHoy('2026-03-01')).toEqual({ desde: '2026-03-01', hasta: '2026-03-01' });
  });

  it('resolverRango completa lo que falta y respeta lo que llega', () => {
    const def = { desde: '2026-10-01', hasta: '2026-10-13' };
    expect(resolverRango({}, def)).toEqual(def);
    expect(resolverRango({ desde: '2026-10-05' }, def)).toEqual({ desde: '2026-10-05', hasta: '2026-10-13' });
  });

  it('desde > hasta → 400 con el texto del estático', () => {
    expect(() => resolverRango({ desde: '2026-10-14', hasta: '2026-10-13' }, rangoHoy('2026-10-13'))).toThrow(BadRequestException);
    expect(() => resolverRango({ desde: '2026-10-14', hasta: '2026-10-13' }, rangoHoy())).toThrow('"Desde" no puede ser posterior a "Hasta".');
  });
});

describe('textos de presentación (05 §0)', () => {
  it('mesa o para llevar', () => {
    expect(mesaTexto({ mes_numero: 4, ped_nombre_invitado: null })).toBe('Mesa 4');
    expect(mesaTexto({ mes_numero: null, ped_nombre_invitado: null })).toBe('Para llevar');
    expect(mesaTexto({ mes_numero: 4, ped_nombre_invitado: 'PL:Ana' })).toBe('Para llevar');
  });

  it('cliente según para llevar / invitado / cuenta', () => {
    expect(clienteTexto({ ped_nombre_invitado: 'PL:Ana', usu_id: null })).toBe('Ana');
    expect(clienteTexto({ ped_nombre_invitado: 'Para llevar', usu_id: 'usu1', nombre_usuario: 'Luis' })).toBe('Luis');
    expect(clienteTexto({ ped_nombre_invitado: 'Carla', usu_id: null })).toBe('Carla');
    expect(clienteTexto({ ped_nombre_invitado: null, usu_id: null })).toBe('Invitado');
    expect(clienteTexto({ ped_nombre_invitado: null, usu_id: 'usu1', nombre_usuario: 'Luis Pérez' })).toBe('Luis Pérez');
    expect(clienteTexto({ ped_nombre_invitado: 'Mesa familia', usu_id: 'usu1', nombre_usuario: 'Luis' })).toBe('Mesa familia');
  });

  it('método de pago simple, mixto y sin registrar', () => {
    expect(metodoPagoTexto([])).toBe('Sin registrar');
    expect(metodoPagoTexto([pago('Efectivo', '10.00', '2.00')])).toBe('Efectivo');
    expect(metodoPagoTexto([pago('Efectivo', '5.00', '1.00'), pago('Transferencia', '6.00')])).toBe('Mixto (Efectivo $4.00 + Transferencia $6.00)');
  });

  it('fecha y hora en Ecuador (UTC-5)', () => {
    expect(fechaHoraEc(new Date('2026-10-14T01:30:00Z'))).toBe('13/10/2026 20:30');
    expect(fechaHoraEc(null)).toBe('');
  });
});

describe('desglosePorMetodo (05 §8.8)', () => {
  it('un mixto reparte el dinero neto sin sumar cantidad y se informa aparte', () => {
    const d = desglosePorMetodo([
      { ped_total: '10.00', pagos: [pago('Efectivo', '20.00', '10.00')] },
      { ped_total: '8.50', pagos: [pago('Transferencia', '8.50')] },
      { ped_total: '12.00', pagos: [pago('Efectivo', '6.00', '1.00'), pago('Transferencia', '7.00')] },
      { ped_total: '3.00', pagos: [] },
    ]);
    expect(d).toEqual({
      Efectivo: { total: 15, cantidad: 1 },
      Transferencia: { total: 15.5, cantidad: 1 },
      Mixto: { total: 12, cantidad: 1 },
      'Sin registrar': { total: 3, cantidad: 1 },
    });
    expect(desgloseOrdenado(d).map((m) => m.metodo)).toEqual(['Transferencia', 'Efectivo', 'Mixto', 'Sin registrar']);
  });
});

describe('agregados del período', () => {
  const cobrados = [
    cobrado({
      ped_total: '7.00',
      items: [
        { cantidad: 2, subtotal: '5.00', plat_nombre: 'Almuerzo Pollo', cat_nombre: 'Almuerzos' },
        { cantidad: 1, subtotal: '2.00', plat_nombre: 'Jugo', cat_nombre: null },
      ],
    }),
    cobrado({ ped_total: '3.00', items: [{ cantidad: 1, subtotal: '3.00', plat_nombre: 'Almuerzo Pollo', cat_nombre: 'Almuerzos' }] }),
  ];

  it('productos vendidos y por categoría, por ingresos desc', () => {
    expect(productosVendidos(cobrados)).toEqual([
      { producto: 'Almuerzo Pollo', unidades: 3, ingresos: 8 },
      { producto: 'Jugo', unidades: 1, ingresos: 2 },
    ]);
    expect(ventasPorCategoria(cobrados)).toEqual([
      { categoria: 'Almuerzos', unidades: 3, ingresos: 8 },
      { categoria: 'Sin categoría', unidades: 1, ingresos: 2 },
    ]);
  });

  it('KPIs: los gastos externos no restan', () => {
    const k = kpisPeriodo({
      cobrados,
      anulados: [{ ped_total: '4.25' } as never],
      gastos: { negocio: 2.5, externos: 100 },
    });
    expect(k).toEqual({
      ingresos: 10,
      pedidos_cobrados: 2,
      promedio_por_pedido: 5,
      gastos: 2.5,
      gastos_externos: 100,
      ganancia_neta: 7.5,
      pedidos_anulados: 1,
      valor_anulado: 4.25,
    });
  });
});

describe('resumenCuadre (05 §8.9)', () => {
  it('cuenta estados, diferencia y efectivo recibido sin restar cambio', () => {
    const r = resumenCuadre(
      [
        { ped_id: 'a', ped_estado: 'cobrado', ped_total: '10.00', pagos: [pago('Efectivo', '20.00', '10.00')] },
        { ped_id: 'b', ped_estado: 'cobrado', ped_total: '5.00', pagos: [pago('Transferencia', '5.00')] },
        { ped_id: 'c', ped_estado: 'anulado', ped_total: '3.00', pagos: [] },
        { ped_id: 'd', ped_estado: 'pendiente', ped_total: '4.00', pagos: [] },
        { ped_id: 'e', ped_estado: 'en_proceso', ped_total: '4.00', pagos: [] },
      ],
      [
        { gast_monto: '1.50', gast_metodo_pago: 'efectivo' },
        { gast_monto: '2.00', gast_metodo_pago: 'efectivo' },
        { gast_monto: '9.00', gast_metodo_pago: 'externo' },
      ],
    );
    expect(r).toMatchObject({
      creados: 5,
      cobrados: 2,
      pendientes: 2,
      anulados: 1,
      diferencia: 2,
      total_cobrado: 15,
      recibido_efectivo: 20,
      gastos: { efectivo: 3.5, transferencia: 0, externo: 9 },
    });
    expect(r.por_metodo).toEqual([
      { metodo: 'Efectivo', cantidad: 1, total: 10 },
      { metodo: 'Transferencia', cantidad: 1, total: 5 },
    ]);
  });
});

describe('nombre del archivo Excel', () => {
  it('heredado sin periodo y 05 §8.10 con periodo', () => {
    expect(nombreArchivoReporte(undefined, '2026-10-01', '2026-10-13')).toBe('reporte_2026-10-01_2026-10-13.xlsx');
    expect(nombreArchivoReporte('hoy', '2026-10-13', '2026-10-13')).toBe('sal-y-canela-reporte-hoy-2026-10-13.xlsx');
    expect(nombreArchivoReporte('mes', '2026-10-01', '2026-10-13')).toBe('sal-y-canela-reporte-mes-2026-10-01_a_2026-10-13.xlsx');
  });
});

describe('DTOs de query', () => {
  const errores = <T extends object>(cls: new () => T, plano: object) =>
    validateSync(plainToInstance(cls, plano) as object).map((e) => Object.values(e.constraints ?? {})[0]);

  it('acepta fechas válidas y vacías', () => {
    expect(errores(RangoQueryDto, { desde: '2026-10-01', hasta: '2026-10-13' })).toEqual([]);
    expect(errores(RangoQueryDto, { desde: '' })).toEqual([]);
    expect(errores(FechaQueryDto, {})).toEqual([]);
  });

  it('rechaza fechas imposibles con el nombre del campo al inicio', () => {
    expect(errores(RangoQueryDto, { desde: '2026-02-30' })[0]).toMatch(/^desde /);
    expect(errores(FechaQueryDto, { fecha: 'hoy' })[0]).toMatch(/^fecha /);
  });

  it('periodo del export solo hoy/semana/mes/rango', () => {
    expect(errores(ExportQueryDto, { periodo: 'semana' })).toEqual([]);
    expect(errores(ExportQueryDto, { periodo: 'anio' })[0]).toBe('periodo debe ser hoy, semana, mes o rango');
  });
});

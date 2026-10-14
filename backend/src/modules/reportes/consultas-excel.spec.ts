import * as XLSX from 'xlsx-js-style';
import { clasificarConsultas, LineaConsulta } from './consultas.service';
import { construirLibroReporte, libroABuffer, MONEY_FMT, PALETA } from './excel.service';
import { DatosPeriodo } from './reportes.calculos';

const linea = (over: Partial<LineaConsulta>): LineaConsulta => ({
  detped_id: 'detped1',
  cantidad: 1,
  valor: '3.50',
  precio_linea: '3.50',
  producto: 'Almuerzo Pollo',
  precio_catalogo: '3.50',
  categoria: 'Almuerzos',
  exclusiones: [],
  ...over,
});

describe('clasificarConsultas (05 §9.3–§9.4)', () => {
  it('almuerzo completo: precio de catálogo', () => {
    expect(clasificarConsultas([linea({ cantidad: 2, valor: '7.00' })])).toEqual([
      { producto: 'Almuerzo Pollo', categoria: 'Almuerzos', tipo: 'Almuerzo', precio: 3.5, cantidad: 2, valor: 7 },
    ]);
  });

  it('segundo (sin sopa): catálogo − 0.50, aunque se haya cobrado otro precio', () => {
    const [f] = clasificarConsultas([linea({ exclusiones: ['Sopa del Día'], precio_linea: '2.80', valor: '2.80', precio_catalogo: '3.75' })]);
    expect(f).toMatchObject({ tipo: 'Segundo', precio: 3.25, valor: 2.8 });
  });

  it('nunca promedia: cada línea conserva su valor cobrado y el precio de catálogo', () => {
    const filas = clasificarConsultas([linea({ valor: '3.00' }), linea({ detped_id: 'detped2', valor: '4.00' })]);
    expect(filas.map((f) => f.precio)).toEqual([3.5, 3.5]);
    expect(filas.map((f) => f.valor)).toEqual([3, 4]);
  });

  it('otras categorías: tipo null; excluir sopa no descuenta', () => {
    const [f] = clasificarConsultas([linea({ producto: 'Seco de Chivo', categoria: 'Platos Fuertes', precio_catalogo: '6.00', exclusiones: ['Sopa'] })]);
    expect(f).toMatchObject({ categoria: 'Platos Fuertes', tipo: null, precio: 6 });
  });

  it('sin precio de catálogo usa el de la línea; omite líneas sin producto', () => {
    const filas = clasificarConsultas([linea({ precio_catalogo: null, precio_linea: '2.25' }), linea({ producto: '' })]);
    expect(filas).toHaveLength(1);
    expect(filas[0].precio).toBe(2.25);
  });
});

describe('Excel del Reporte de Ventas (05 §8.10)', () => {
  const datos: DatosPeriodo = {
    desde: '2026-10-13',
    hasta: '2026-10-13',
    cobrados: [
      {
        ped_id: 'ped1',
        ped_total: '12.00',
        ped_fecha: '2026-10-13',
        ped_cobrado_en: new Date('2026-10-13T17:05:00Z'),
        ped_nombre_invitado: 'PL:Ana',
        usu_id: null,
        ped_creado_rol: 'cajero',
        mes_numero: null,
        items: [{ cantidad: 2, subtotal: '12.00', plat_nombre: 'Almuerzo Pollo', cat_nombre: 'Almuerzos' }],
        fact_numero: 'FACT-000001',
        pagos: [
          { metodo_id: 'met001', metodo_nombre: 'Efectivo', pago_monto: '10.00', pago_cambio: '3.00' },
          { metodo_id: 'met004', metodo_nombre: 'Transferencia', pago_monto: '5.00', pago_cambio: '0.00' },
        ],
      },
    ],
    anulados: [],
    gastos: { negocio: 1, externos: 0 },
  };

  const wb = XLSX.read(libroABuffer(construirLibroReporte(datos, { periodo: 'hoy', generado: new Date('2026-10-13T20:00:00Z') })), {
    type: 'buffer',
    cellStyles: true,
  });

  it('tiene las 5 hojas en orden', () => {
    expect(wb.SheetNames).toEqual(['Resumen', 'Pedidos', 'Anulados', 'Top productos', 'Por categoría']);
  });

  it('Resumen: título de marca, total vendido como número con formato moneda y desglose', () => {
    const ws = wb.Sheets.Resumen;
    expect(ws.A1.v).toBe('Sal y Canela — Reporte de Ventas');
    expect(ws.B5.v).toBe('Hoy');
    expect(ws.A11.v).toBe('Total vendido');
    expect(ws.B11.v).toBe(12);
    expect(ws.B11.z).toBe(MONEY_FMT);
    expect(ws.A19.v).toBe('Mixto');
    expect(ws.A20.v).toBe('Efectivo');
    expect(ws.C20.v).toBe(7);
    expect(ws.A21.v).toBe('Transferencia');
  });

  it('Pedidos: cliente sin PL:, mesa, ítems y método mixto', () => {
    const ws = wb.Sheets.Pedidos;
    expect(ws.A1.v).toBe('Fecha / Hora');
    expect(ws.A2.v).toBe('13/10/2026 12:05');
    expect(ws.B2.v).toBe('Para llevar');
    expect(ws.C2.v).toBe('Ana');
    expect(ws.D2.v).toBe(2);
    expect(ws.E2.v).toBe('Mixto (Efectivo $7.00 + Transferencia $5.00)');
    expect(ws.F2.v).toBe(12);
  });

  it('Anulados vacío muestra el aviso', () => {
    expect(wb.Sheets.Anulados.A2.v).toBe('Sin pedidos anulados en este período');
  });

  it('encabezados con el café de la marca', () => {
    const libro = construirLibroReporte(datos);
    const s = libro.Sheets['Top productos'].A1.s as { fill: { fgColor: { rgb: string } } };
    expect(s.fill.fgColor.rgb).toMatch(new RegExp(`${PALETA.BROWN_DARK}$`)); // xlsx-js-style lo normaliza a ARGB al escribir
    expect(libro.Sheets['Top productos'].A2.v).toBe('Almuerzo Pollo');
    expect(libro.Sheets['Por categoría'].A2.v).toBe('Almuerzos');
  });
});

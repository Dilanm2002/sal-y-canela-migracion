import {
  calcularPrecioConExclusiones,
  clasificarLinea,
  esSegundo,
  esSopa,
  formatoExclusiones,
  lineKey,
  precioConExclusiones,
  subtotalLinea,
  tipoLinea,
} from './reglas-pedido';

describe('reglas-pedido (port de logica-carrito.js)', () => {
  it('esSopa ignora mayúsculas y acentos', () => {
    expect(esSopa('Sopa del día')).toBe(true);
    expect(esSopa('SÓPA')).toBe(true);
    expect(esSopa('Caldo')).toBe(false);
    expect(esSopa(null)).toBe(false);
  });

  it('descuenta $0.50 solo en Almuerzos y solo por la sopa', () => {
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'Almuerzos' }, ['Sopa del día'])).toBe(3);
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'Almuerzos' }, [{ id: 'ing1', nombre: 'Arroz' }])).toBe(3.5);
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'Desayunos' }, ['Sopa'])).toBe(3.5);
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'almuerzos' }, ['Sopa'])).toBe(3.5); // categoría exacta
  });

  it('nunca negativo y redondeado a 2 decimales', () => {
    expect(calcularPrecioConExclusiones({ precio: 0.3, categoria: 'Almuerzos' }, ['Sopa'])).toBe(0);
    expect(precioConExclusiones('2.75', 'Almuerzos', ['sopa de quinua'])).toBe(2.25);
  });

  it('formatoExclusiones separa la sopa (Individual) del resto', () => {
    expect(formatoExclusiones(['Sopa del día', { nombre: 'Ensalada' }])).toEqual({ individual: true, resto: ['Ensalada'] });
    expect(formatoExclusiones(['Arroz'])).toEqual({ individual: false, resto: ['Arroz'] });
    expect(formatoExclusiones()).toEqual({ individual: false, resto: [] });
  });

  it('esSegundo y tipoLinea', () => {
    expect(esSegundo('Almuerzos', ['Sopa'])).toBe(true);
    expect(esSegundo('Almuerzos', [])).toBe(false);
    expect(tipoLinea('Almuerzos', ['Sopa'])).toBe('Segundo');
    expect(tipoLinea('Almuerzos', ['Arroz'])).toBe('Almuerzo');
    expect(tipoLinea('Bebidas', ['Sopa'])).toBeNull();
  });

  it('clasificarLinea usa el precio de catálogo y cae al de la línea si no hay', () => {
    expect(
      clasificarLinea({ producto: 'Seco de pollo', categoria: 'Almuerzos', exclusiones: ['Sopa'], precio_catalogo: '3.50', precio_linea: '3.00', cantidad: 2, valor: '6.00' }),
    ).toEqual({ producto: 'Seco de pollo', categoria: 'Almuerzos', tipo: 'Segundo', precio: 3, cantidad: 2, valor: 6 });
    expect(clasificarLinea({ producto: 'X', categoria: 'Bebidas', precio_catalogo: null, precio_linea: '1.25', cantidad: '1', valor: '1.25' }).precio).toBe(1.25);
  });

  it('lineKey distingue exclusiones, para llevar y opciones', () => {
    expect(lineKey(['b', 'a'])).toBe('a|b');
    expect(lineKey([], true)).toBe('::llevar');
    expect(lineKey([], false, [{ opcionId: 'o2' }, { opcionId: 'o1' }])).toBe('::op:o1|o2');
  });

  it('subtotalLinea', () => {
    expect(subtotalLinea(3, 1.15)).toBe(3.45);
  });
});

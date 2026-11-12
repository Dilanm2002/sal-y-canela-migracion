import {
  calcularPrecioConExclusiones,
  precioLinea,
  sopasDeLineas,
  recargoParaLlevar,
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
    // Dos ingredientes con «sopa» no descuentan dos veces
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'Almuerzos' }, ['Sopa del día', 'Sopa de quinua'])).toBe(3);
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

describe('recargo por envase (almuerzo para llevar +$0.25)', () => {
  const almuerzo = { precio: 3.5, categoria: 'Almuerzos' };
  it('suma $0.25 solo a los almuerzos para llevar', () => {
    expect(precioLinea(almuerzo, [], true)).toBe(3.75);
    expect(precioLinea(almuerzo, [], false)).toBe(3.5);
    expect(precioLinea({ precio: 1.5, categoria: 'Bebidas' }, [], true)).toBe(1.5);
  });
  it('se combina con la regla de la sopa (segundo para llevar)', () => {
    expect(precioLinea(almuerzo, ['Sopa del día'], true)).toBe(3.25);
  });
  it('recargoParaLlevar', () => {
    expect(recargoParaLlevar('Almuerzos', true)).toBe(0.25);
    expect(recargoParaLlevar('Almuerzos', false)).toBe(0);
    expect(recargoParaLlevar(null, true)).toBe(0);
  });
});

describe('descuento por ingrediente quitado (plato_ingredientes.pi_descuento)', () => {
  const desayuno = {
    precio: 3.5,
    categoria: 'Desayunos',
    ingredientes: [
      { ing_id: 'ing1', ing_nombre: 'Jugo', pi_descuento: '0.50' },
      { ing_id: 'ing2', ing_nombre: 'Pan', pi_descuento: '0.00' },
    ],
  };

  it('Desayuno Continental sin jugo cuesta $0.50 menos (por id, nombre o el descuento que trae la exclusión)', () => {
    expect(calcularPrecioConExclusiones(desayuno, [{ id: 'ing1', nombre: 'Jugo' }])).toBe(3);
    expect(calcularPrecioConExclusiones(desayuno, ['jugo'])).toBe(3);
    expect(calcularPrecioConExclusiones({ precio: 3.5, categoria: 'Desayunos' }, [{ id: 'ing1', nombre: 'Jugo', descuento: 0.5 }])).toBe(3);
  });

  it('quitar un ingrediente sin descuento no cambia el precio; el mismo ingrediente no cuenta dos veces', () => {
    expect(calcularPrecioConExclusiones(desayuno, [{ id: 'ing2', nombre: 'Pan' }])).toBe(3.5);
    expect(calcularPrecioConExclusiones(desayuno, [{ id: 'ing1', nombre: 'Jugo' }, { id: 'ing1', nombre: 'Jugo' }])).toBe(3);
  });

  it('la sopa del almuerzo usa solo la regla fija (no se descuenta dos veces)', () => {
    const almuerzo = { precio: 3.5, categoria: 'Almuerzos', ingredientes: [{ ing_id: 's', ing_nombre: 'Sopa del día', pi_descuento: 0.5 }, { ing_id: 'j', ing_nombre: 'Jugo', pi_descuento: 0.25 }] };
    expect(calcularPrecioConExclusiones(almuerzo, [{ id: 's', nombre: 'Sopa del día' }])).toBe(3);
    expect(calcularPrecioConExclusiones(almuerzo, [{ id: 's', nombre: 'Sopa del día' }, { id: 'j', nombre: 'Jugo' }])).toBe(2.75);
  });

  it('nunca queda negativo y el envase se suma aparte', () => {
    expect(calcularPrecioConExclusiones({ precio: 0.3, ingredientes: [{ ing_id: 'x', ing_nombre: 'Jugo', pi_descuento: 0.5 }] }, ['Jugo'])).toBe(0);
    expect(precioLinea(desayuno, ['Jugo'], true)).toBe(3); // el envase solo aplica a almuerzos
  });
});

describe('sopas que salen de cocina en un pedido', () => {
  it('almuerzos completos y platos de Sopas cuentan; los Segundos (sin sopa) y otras categorías no', () => {
    expect(sopasDeLineas([
      { cat_nombre: 'Almuerzos', cantidad: 2, exclusiones: [] },
      { cat_nombre: 'Almuerzos', cantidad: 1, exclusiones: [{ nombre: 'Sopa del día' }] }, // Segundo
      { cat_nombre: 'Sopas', cantidad: 1 },
      { cat_nombre: 'Desayunos', cantidad: 3 },
      { cat_nombre: 'Bebidas Frías', cantidad: '2' },
    ])).toBe(3);
  });

  it('un pedido sin sopas da 0', () => {
    expect(sopasDeLineas([{ cat_nombre: 'Desayunos', cantidad: 1 }])).toBe(0);
    expect(sopasDeLineas([])).toBe(0);
  });
});

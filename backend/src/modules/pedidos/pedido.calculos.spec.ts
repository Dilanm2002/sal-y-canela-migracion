import {
  agruparDivision,
  cantidadesPorPlato,
  divisionEsTotal,
  faltanteDeStock,
  mensajeSinStock,
  nombreInvitadoPara,
  pagosCuadran,
  stockTrasDescontar,
  sumaNetaPagos,
} from './pedido.calculos';

describe('pedido.calculos', () => {
  describe('nombreInvitadoPara', () => {
    it('para llevar: PL:<nombre>, o el nombre de la cuenta si no se indicó', () => {
      expect(nombreInvitadoPara({ paraLlevar: true, nombre: 'Ana', hayUsuario: false })).toBe('PL:Ana');
      expect(nombreInvitadoPara({ paraLlevar: true, usuarioNombre: 'Luis', hayUsuario: true })).toBe('PL:Luis');
    });
    it('de mesa: clienteNombre manda; con cuenta y sin clienteNombre → null; invitado → su nombre', () => {
      expect(nombreInvitadoPara({ paraLlevar: false, clienteNombre: 'Sra. Gómez', nombre: 'x', hayUsuario: true })).toBe('Sra. Gómez');
      expect(nombreInvitadoPara({ paraLlevar: false, nombre: 'Ana', hayUsuario: true })).toBeNull();
      expect(nombreInvitadoPara({ paraLlevar: false, nombre: 'Ana', hayUsuario: false })).toBe('Ana');
    });
  });

  it('cantidadesPorPlato suma las líneas del mismo plato', () => {
    const m = cantidadesPorPlato([
      { plat_id: 'plat1', cantidad: 2 },
      { plat_id: 'plat2', cantidad: 1 },
      { plat_id: 'plat1', cantidad: 3 },
    ]);
    expect(m.get('plat1')).toBe(5);
    expect(m.get('plat2')).toBe(1);
  });

  describe('stock', () => {
    const nombres = new Map([
      ['plat1', 'Seco de Pollo'],
      ['plat2', 'Jugo'],
    ]);

    it('mensajes literales del estático', () => {
      expect(mensajeSinStock('Seco de Pollo', 0)).toBe('"Seco de Pollo" no se puede pedir: agotado');
      expect(mensajeSinStock('Seco de Pollo', 2)).toBe('"Seco de Pollo" no se puede pedir: solo hay 2 disponibles');
    });

    it('valida contra la suma por plato y respeta prod_disponible', () => {
      const cant = new Map([['plat1', 3]]);
      expect(faltanteDeStock(cant, [{ plat_id: 'plat1', prod_stock: 3, prod_disponible: true }], nombres)).toBeNull();
      expect(faltanteDeStock(cant, [{ plat_id: 'plat1', prod_stock: 2, prod_disponible: true }], nombres)).toBe(
        '"Seco de Pollo" no se puede pedir: solo hay 2 disponibles',
      );
      expect(faltanteDeStock(cant, [{ plat_id: 'plat1', prod_stock: 10, prod_disponible: false }], nombres)).toBe('"Seco de Pollo" no está disponible por ahora');
      expect(faltanteDeStock(cant, [{ plat_id: 'plat1', prod_stock: 0, prod_disponible: false }], nombres)).toMatch(/agotado$/);
    });

    it('platos sin fila en productos no se validan', () => {
      expect(faltanteDeStock(new Map([['plat2', 50]]), [], nombres)).toBeNull();
    });

    it('descontar nunca deja negativo y apaga la disponibilidad en 0', () => {
      expect(stockTrasDescontar(5, 2)).toEqual({ prod_stock: 3, prod_disponible: true });
      expect(stockTrasDescontar(2, 2)).toEqual({ prod_stock: 0, prod_disponible: false });
      expect(stockTrasDescontar(1, 4)).toEqual({ prod_stock: 0, prod_disponible: false });
    });
  });

  describe('pago mixto', () => {
    it('suma neta = Σ(monto − cambio) sin errores de coma flotante', () => {
      expect(sumaNetaPagos([{ monto: 0.1 }, { monto: 0.2 }])).toBe(0.3);
      expect(sumaNetaPagos([{ monto: 10, cambio: 1.5 }, { monto: 4.25 }])).toBe(12.75);
    });
    it('cuadra en centavos con el total (string numeric)', () => {
      expect(pagosCuadran([{ monto: 5 }, { monto: 7.75 }], '12.75')).toBe(true);
      expect(pagosCuadran([{ monto: 0.1 }, { monto: 0.2 }], '0.30')).toBe(true);
      expect(pagosCuadran([{ monto: 5 }, { monto: 7.74 }], '12.75')).toBe(false);
      expect(pagosCuadran([{ monto: 20, cambio: 7.25 }], 12.75)).toBe(true);
    });
  });

  describe('dividir', () => {
    it('agruparDivision une detpedId repetidos', () => {
      expect(
        agruparDivision([
          { detpedId: 'a', cantidad: 1 },
          { detpedId: 'b', cantidad: 2 },
          { detpedId: 'a', cantidad: 2 },
        ]),
      ).toEqual([
        { detpedId: 'a', cantidad: 3 },
        { detpedId: 'b', cantidad: 2 },
      ]);
    });

    it('divisionEsTotal detecta cuando se llevan todas las líneas completas', () => {
      const lineas = [
        { detped_id: 'a', detped_cantidad: 2 },
        { detped_id: 'b', detped_cantidad: 1 },
      ];
      expect(divisionEsTotal(lineas, [{ detpedId: 'a', cantidad: 2 }, { detpedId: 'b', cantidad: 1 }])).toBe(true);
      expect(divisionEsTotal(lineas, [{ detpedId: 'a', cantidad: 5 }, { detpedId: 'b', cantidad: 1 }])).toBe(true);
      expect(divisionEsTotal(lineas, [{ detpedId: 'a', cantidad: 1 }, { detpedId: 'b', cantidad: 1 }])).toBe(false);
      expect(divisionEsTotal(lineas, [{ detpedId: 'a', cantidad: 2 }])).toBe(false);
      expect(divisionEsTotal([], [{ detpedId: 'a', cantidad: 1 }])).toBe(false);
    });
  });
});

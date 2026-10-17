import { difLineas } from './pedidos.service';

describe('difLineas (constancia de ediciones de un pedido)', () => {
  it('describe lo agregado y lo quitado por plato', () => {
    expect(difLineas({ Americano: 3, Batido: 1 }, { Americano: 1, Batido: 1, Pan: 2 })).toBe('−2 Americano, +2 Pan');
  });
  it('plato quitado por completo', () => {
    expect(difLineas({ Americano: 3 }, { Té: 1 })).toBe('−3 Americano, +1 Té');
  });
  it('solo cambiaron opciones o exclusiones', () => {
    expect(difLineas({ Americano: 1 }, { Americano: 1 })).toMatch(/detalles/);
  });
});

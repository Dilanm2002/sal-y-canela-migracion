import { aPedido, clienteNombre, esParaLlevar, PedidoFila, sinPrefijoParaLlevar } from './pedido.mapper';

const base = (over: Partial<PedidoFila> = {}): PedidoFila => ({
  ped_id: 'ped000000001',
  mes_id: 'mes003',
  mes_numero: 3,
  usu_id: null,
  nombre_usuario: null,
  email_usuario: null,
  ped_nombre_invitado: null,
  es_para_llevar: false,
  rol: 'invitado',
  ped_estado: 'pendiente',
  ped_fecha: '2026-10-13',
  ped_hora: '12:30:00',
  ped_created_at: '2026-10-13T17:30:00.000Z',
  ped_subtotal: '5.00',
  ped_total: '5.00',
  ped_despachado: false,
  ped_prioridad: false,
  ped_cobrado_en: null,
  ped_anulado_en: null,
  ped_motivo_anulacion: null,
  items: [],
  ...over,
});

describe('pedido.mapper', () => {
  describe('esParaLlevar', () => {
    it('reconoce la columna nueva y los formatos viejos de ped_nombre_invitado', () => {
      expect(esParaLlevar({ ped_para_llevar: true, ped_nombre_invitado: null })).toBe(true);
      expect(esParaLlevar({ ped_para_llevar: false, ped_nombre_invitado: 'Para llevar' })).toBe(true);
      expect(esParaLlevar({ ped_para_llevar: false, ped_nombre_invitado: 'PL:Ana' })).toBe(true);
      expect(esParaLlevar({ ped_para_llevar: false, ped_nombre_invitado: 'Ana' })).toBe(false);
      expect(esParaLlevar({ ped_nombre_invitado: null })).toBe(false);
    });
  });

  describe('sinPrefijoParaLlevar', () => {
    it('quita PL: y deja intactos los demás nombres', () => {
      expect(sinPrefijoParaLlevar('PL:Ana')).toBe('Ana');
      expect(sinPrefijoParaLlevar('PL: Luis ')).toBe('Luis');
      expect(sinPrefijoParaLlevar('PL:')).toBeNull();
      expect(sinPrefijoParaLlevar('Mesa de Juan')).toBe('Mesa de Juan');
      expect(sinPrefijoParaLlevar(null)).toBeNull();
    });
  });

  describe('clienteNombre', () => {
    it('para llevar: nombre sin prefijo; "Para llevar" a secas no es un nombre', () => {
      expect(clienteNombre({ es_para_llevar: true, usu_id: 'usu1', ped_nombre_invitado: 'PL:Ana' })).toBe('Ana');
      expect(clienteNombre({ es_para_llevar: true, usu_id: null, ped_nombre_invitado: 'Para llevar' })).toBeNull();
    });
    it('de mesa: el nombre guardado (o null)', () => {
      expect(clienteNombre({ es_para_llevar: false, usu_id: 'usu1', ped_nombre_invitado: 'Sr. Pérez' })).toBe('Sr. Pérez');
      expect(clienteNombre({ es_para_llevar: false, usu_id: 'usu1', ped_nombre_invitado: null })).toBeNull();
      expect(clienteNombre({ es_para_llevar: false, usu_id: null, ped_nombre_invitado: 'Invitado Juan' })).toBe('Invitado Juan');
    });
  });

  describe('aPedido', () => {
    it('agrega cliente_nombre y nombre_mostrar con sus respaldos', () => {
      expect(aPedido(base({ ped_nombre_invitado: 'Juan' })).nombre_mostrar).toBe('Juan');
      expect(aPedido(base({ usu_id: 'usu1', nombre_usuario: 'Mesero Luis' })).nombre_mostrar).toBe('Mesero Luis');
      expect(aPedido(base()).nombre_mostrar).toBe('Invitado');
      const pl = aPedido(base({ es_para_llevar: true, ped_nombre_invitado: 'PL:Ana', nombre_usuario: 'Caja' }));
      expect(pl.cliente_nombre).toBe('Ana');
      expect(pl.nombre_mostrar).toBe('Ana');
    });

    it('items null → [] y conserva montos como string', () => {
      const p = aPedido(base({ items: null }));
      expect(p.items).toEqual([]);
      expect(p.ped_total).toBe('5.00');
      expect('pagos' in p).toBe(false);
    });

    it('en cobrados/historial, pagos null → []', () => {
      const p = aPedido(base({ ped_estado: 'cobrado', fact_numero: 'FACT-000001', pagos: null }));
      expect(p.pagos).toEqual([]);
      expect(p.fact_numero).toBe('FACT-000001');
    });
  });
});

import { plainToInstance } from 'class-transformer';
import { validateSync, ValidationError } from 'class-validator';
import { AnularDto, CambiarEstadoDto, CobrarDto, DividirDto, EmailReceiptDto, FechaQueryDto } from './acciones-pedido.dto';
import { ActualizarItemsDto, CrearPedidoDto } from './crear-pedido.dto';

type Clase<T> = new () => T;

/** Mismo modo que el ValidationPipe global: whitelist + forbidNonWhitelisted + transform. */
function validar<T extends object>(clase: Clase<T>, plano: unknown): { obj: T; mensajes: string[] } {
  const obj = plainToInstance(clase, plano);
  const errores = validateSync(obj, { whitelist: true, forbidNonWhitelisted: true });
  const mensajes: string[] = [];
  const recorrer = (es: ValidationError[]) =>
    es.forEach((e) => {
      mensajes.push(...Object.values(e.constraints ?? {}));
      recorrer(e.children ?? []);
    });
  recorrer(errores);
  return { obj, mensajes };
}

const UUID = '3f0c2c1e-8a4b-4c1d-9e2f-5b6a7c8d9e0f';

describe('DTOs de pedidos', () => {
  describe('CrearPedidoDto', () => {
    it('acepta un pedido completo (03 §17.3)', () => {
      const { obj, mensajes } = validar(CrearPedidoDto, {
        mesa: '4',
        nombre: '  Ana  ',
        items: [
          {
            plat_id: 'plat000000001',
            cantidad: '2',
            para_llevar: true,
            exclusiones: ['ing001'],
            opciones: [{ grupo_id: UUID, grupo_nombre: 'Proteína', opcion_id: UUID, opcion_nombre: 'Pollo' }],
          },
        ],
      });
      expect(mensajes).toEqual([]);
      expect(obj.mesa).toBe(4);
      expect(obj.nombre).toBe('Ana');
      expect(obj.items[0].cantidad).toBe(2);
    });

    it('items vacío → mensaje de la spec', () => {
      expect(validar(CrearPedidoDto, { items: [] }).mensajes).toContain('items: el pedido debe tener al menos un ítem.');
    });

    it('cantidad debe ser entera 1..99', () => {
      const m = (c: unknown) => validar(CrearPedidoDto, { items: [{ plat_id: 'plat1', cantidad: c }] }).mensajes;
      expect(m(0)).toContain('cantidad debe ser al menos 1');
      expect(m(1.5)).toContain('cantidad debe ser un número entero');
      expect(m(100)).toContain('cantidad no puede superar 99');
    });

    it('rechaza campos que no existen (camelCase en ítems) y opciones sin nombre', () => {
      expect(validar(CrearPedidoDto, { items: [{ platId: 'plat1', plat_id: 'plat1', cantidad: 1 }] }).mensajes.join()).toMatch(/platId/);
      expect(
        validar(CrearPedidoDto, { items: [{ plat_id: 'plat1', cantidad: 1, opciones: [{ grupo_nombre: '', opcion_nombre: 'x' }] }] }).mensajes,
      ).toContain('grupo_nombre debe tener entre 1 y 80 caracteres');
    });

    it('grupo_id/opcion_id son uuid (columna uuid); vacío se ignora', () => {
      const r = validar(CrearPedidoDto, {
        items: [{ plat_id: 'plat1', cantidad: 1, opciones: [{ grupo_id: 'g1', grupo_nombre: 'G', opcion_id: '', opcion_nombre: 'O' }] }],
      });
      expect(r.mensajes).toEqual(['grupo_id debe ser un UUID válido']);
    });

    it('nombre vacío pasa a undefined (el servicio exige nombre al invitado)', () => {
      expect(validar(CrearPedidoDto, { nombre: '   ', items: [{ plat_id: 'plat1', cantidad: 1 }] }).obj.nombre).toBeUndefined();
    });
  });

  it('ActualizarItemsDto admite lista vacía (eliminar el pedido)', () => {
    expect(validar(ActualizarItemsDto, { items: [] }).mensajes).toEqual([]);
  });

  describe('CobrarDto', () => {
    it('pago simple y mixto válidos; email se normaliza', () => {
      expect(validar(CobrarDto, { metodoId: 'met001', monto: 20, cambio: 7.5 }).mensajes).toEqual([]);
      const r = validar(CobrarDto, {
        email: '  Cliente@Correo.COM ',
        pagos: [{ metodo_id: 'met001', monto: 5 }, { metodo_id: 'met004', monto: 7.75, cambio: 0 }],
      });
      expect(r.mensajes).toEqual([]);
      expect(r.obj.email).toBe('cliente@correo.com');
    });
    it('rechaza email inválido, montos negativos y más de 2 decimales', () => {
      expect(validar(CobrarDto, { email: 'no-es-correo' }).mensajes.join()).toMatch(/^email/);
      expect(validar(CobrarDto, { monto: -1 }).mensajes).toContain('monto no puede ser negativo');
      expect(validar(CobrarDto, { pagos: [{ metodo_id: 'met001', monto: 1.234 }] }).mensajes).toContain(
        'monto debe ser un número con hasta 2 decimales',
      );
      expect(validar(CobrarDto, { monto: 5001 }).mensajes).toContain('monto no puede superar 5000');
    });
    it('email vacío se trata como ausente', () => {
      const r = validar(CobrarDto, { email: '' });
      expect(r.mensajes).toEqual([]);
      expect(r.obj.email).toBeUndefined();
    });
  });

  it('DividirDto exige al menos una línea', () => {
    expect(validar(DividirDto, { items: [] }).mensajes).toContain('items: indica al menos una línea para separar.');
    expect(validar(DividirDto, { items: [{ detpedId: 'detped000000001', cantidad: 1 }] }).mensajes).toEqual([]);
  });

  it('AnularDto: motivo opcional ≤ 200', () => {
    expect(validar(AnularDto, {}).mensajes).toEqual([]);
    expect(validar(AnularDto, { motivo: 'x'.repeat(201) }).mensajes).toContain('motivo no puede superar 200 caracteres');
  });

  it('CambiarEstadoDto solo pendiente/en_proceso', () => {
    expect(validar(CambiarEstadoDto, { estado: 'en_proceso' }).mensajes).toEqual([]);
    expect(validar(CambiarEstadoDto, { estado: 'cobrado' }).mensajes).toContain('estado debe ser pendiente o en_proceso');
  });

  it('EmailReceiptDto: email, html obligatorio y tope de 200 000 caracteres', () => {
    expect(validar(EmailReceiptDto, { email: 'a@b.co', html: '<p>Hola</p>', numNota: 'NV-000001' }).mensajes).toEqual([]);
    expect(validar(EmailReceiptDto, { email: 'a@b.co', html: '' }).mensajes).toContain('html: faltan email o contenido.');
    expect(validar(EmailReceiptDto, { email: 'a@b.co', html: 'x'.repeat(200_001) }).mensajes).toContain(
      'html no puede superar 200000 caracteres',
    );
  });

  it('FechaQueryDto valida fechas reales', () => {
    expect(validar(FechaQueryDto, { fecha: '2026-10-13' }).mensajes).toEqual([]);
    expect(validar(FechaQueryDto, { fecha: '2026-02-30' }).mensajes.length).toBe(1);
    expect(validar(FechaQueryDto, {}).mensajes).toEqual([]);
  });
});

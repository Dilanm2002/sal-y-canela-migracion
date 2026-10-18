import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CerrarCajaDto, CrearCategoriaGastoDto, CrearGastoDto, FechaQueryDto, RangoGastosQueryDto } from './caja.dto';

function errores<T extends object>(cls: new () => T, body: unknown): string[] {
  const dto = plainToInstance(cls, body);
  return validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).flatMap((e) =>
    e.constraints ? Object.values(e.constraints) : [`${e.property} no permitido`],
  );
}

describe('CrearGastoDto', () => {
  const ok = { descripcion: '  Gas  ', monto: 12.5 };
  it('acepta lo mínimo y recorta la descripción', () => {
    expect(errores(CrearGastoDto, ok)).toEqual([]);
    expect(plainToInstance(CrearGastoDto, ok).descripcion).toBe('Gas');
  });
  it('acepta todos los campos', () => {
    expect(
      errores(CrearGastoDto, {
        ...ok,
        fecha: '2026-10-13',
        hora: '14:30',
        categoriaId: '3f0c2c1e-8a4b-4c1d-9e2f-5b6a7c8d9e0f',
        metodoPago: 'transferencia',
      }),
    ).toEqual([]);
  });
  it('monto: tope 0.01..999.99 y 2 decimales; acepta string numérico', () => {
    expect(errores(CrearGastoDto, { ...ok, monto: 0 })).toEqual(['monto debe ser al menos 0.01']);
    expect(errores(CrearGastoDto, { ...ok, monto: 1000 })).toEqual(['monto no puede superar 999.99']);
    expect(errores(CrearGastoDto, { ...ok, monto: 1.234 })[0]).toMatch(/^monto/);
    expect(errores(CrearGastoDto, { ...ok, monto: '25.40' })).toEqual([]);
    expect(errores(CrearGastoDto, { ...ok, monto: 'abc' })[0]).toMatch(/^monto/);
  });
  it('descripción vacía o ausente → error que empieza por el campo', () => {
    expect(errores(CrearGastoDto, { ...ok, descripcion: '   ' })[0]).toMatch(/^descripcion/);
    expect(errores(CrearGastoDto, { monto: 5 })[0]).toMatch(/^descripcion/);
  });
  it('descripción: texto real (3+ letras, sin series largas de números)', () => {
    expect(errores(CrearGastoDto, { ...ok, descripcion: '12312313123' })[0]).toMatch(/^descripcion/);
    expect(errores(CrearGastoDto, { ...ok, descripcion: 'ab' })[0]).toMatch(/^descripcion debe tener al menos 3 letras/);
    expect(errores(CrearGastoDto, { ...ok, descripcion: 'Gas 1234567' })[0]).toMatch(/^descripcion no puede tener más de 6/);
    expect(errores(CrearGastoDto, { ...ok, descripcion: 'Compra de 2 tanques de gas' })).toEqual([]);
  });
  it('metodoPago fuera de la lista, hora o fecha inválidas', () => {
    expect(errores(CrearGastoDto, { ...ok, metodoPago: 'tarjeta' })).toEqual(['metodoPago debe ser efectivo, transferencia o externo']);
    expect(errores(CrearGastoDto, { ...ok, hora: '25:00' })[0]).toMatch(/^hora/);
    expect(errores(CrearGastoDto, { ...ok, fecha: '2026-13-01' })[0]).toMatch(/^fecha/);
    expect(errores(CrearGastoDto, { ...ok, categoriaId: 'x' })[0]).toMatch(/^categoriaId/);
  });
  it('campos vacíos opcionales se ignoran', () => {
    expect(errores(CrearGastoDto, { ...ok, fecha: '', hora: '', categoriaId: '', metodoPago: '' })).toEqual([]);
  });
  it('rechaza campos que no están en el DTO', () => {
    expect(errores(CrearGastoDto, { ...ok, usuId: 'usu001' }).length).toBe(1);
  });
});

describe('CrearCategoriaGastoDto', () => {
  it('nombre 2..60', () => {
    expect(errores(CrearCategoriaGastoDto, { nombre: ' Mantenimiento ' })).toEqual([]);
    expect(errores(CrearCategoriaGastoDto, { nombre: 'a' })).toEqual(['nombre debe tener entre 2 y 60 caracteres']);
    expect(errores(CrearCategoriaGastoDto, {})[0]).toMatch(/^nombre/);
  });
});

describe('CerrarCajaDto', () => {
  const ok = { fecha: '2026-10-13', fondoInicial: 50, efectivoContado: 230.75 };
  it('válido con y sin notas', () => {
    expect(errores(CerrarCajaDto, ok)).toEqual([]);
    expect(errores(CerrarCajaDto, { ...ok, notas: 'Todo bien' })).toEqual([]);
  });
  it('fecha requerida y válida', () => {
    expect(errores(CerrarCajaDto, { ...ok, fecha: undefined })[0]).toMatch(/^fecha/);
    expect(errores(CerrarCajaDto, { ...ok, fecha: '2026-02-30' })[0]).toMatch(/^fecha/);
  });
  it('montos requeridos, 0..5000', () => {
    expect(errores(CerrarCajaDto, { fecha: ok.fecha, efectivoContado: 1 })[0]).toMatch(/^fondoInicial/);
    expect(errores(CerrarCajaDto, { ...ok, fondoInicial: -1 })).toEqual(['fondoInicial no puede ser negativo']);
    expect(errores(CerrarCajaDto, { ...ok, efectivoContado: 5000.01 })).toEqual(['efectivoContado no puede superar 5000']);
    expect(errores(CerrarCajaDto, { ...ok, fondoInicial: 0, efectivoContado: 0 })).toEqual([]);
  });
  it('notas ≤ 200', () => {
    expect(errores(CerrarCajaDto, { ...ok, notas: 'x'.repeat(201) })).toEqual(['notas no puede superar 200 caracteres']);
  });
});

describe('query DTOs', () => {
  it('fecha y rango opcionales, validados', () => {
    expect(errores(FechaQueryDto, {})).toEqual([]);
    expect(errores(FechaQueryDto, { fecha: '' })).toEqual([]);
    expect(errores(FechaQueryDto, { fecha: 'hoy' })[0]).toMatch(/^fecha/);
    expect(errores(RangoGastosQueryDto, { desde: '2026-10-01', hasta: '2026-10-13' })).toEqual([]);
    expect(errores(RangoGastosQueryDto, { desde: '1/10/2026' })[0]).toMatch(/^desde/);
  });
});

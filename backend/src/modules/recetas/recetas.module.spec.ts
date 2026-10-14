import { plainToInstance } from 'class-transformer';
import { validateSync, ValidationError } from 'class-validator';
import { armarRecetas, CrearRecetaDto } from './recetas.module';

const props = (errs: ValidationError[], prefijo = ''): string[] =>
  errs.flatMap((e) => [...(e.constraints ? [prefijo + e.property] : []), ...props(e.children ?? [], `${prefijo}${e.property}.`)]);

const validar = (body: unknown) => {
  const dto = plainToInstance(CrearRecetaDto, body);
  return { dto, campos: props(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })) };
};

describe('CrearRecetaDto', () => {
  it('acepta título solo y receta con secciones; cantidad numérica pasa a texto', () => {
    expect(validar({ titulo: 'Seco de pollo' }).campos).toEqual([]);
    const { dto, campos } = validar({
      titulo: '  Encebollado ',
      secciones: [{ nombre: 'Base', ingredientes: [{ nombre: 'Albacora', unidad: 'g', cantidad: 250 }, { nombre: 'Sal', cantidad: 'al gusto' }] }],
    });
    expect(campos).toEqual([]);
    expect(dto.titulo).toBe('Encebollado');
    expect(dto.secciones![0].ingredientes![0].cantidad).toBe('250');
  });

  it('título vacío → error en titulo', () => {
    expect(validar({ titulo: '   ' }).campos).toContain('titulo');
    expect(validar({}).campos).toContain('titulo');
  });

  it('valida secciones e ingredientes anidados', () => {
    const { campos } = validar({ titulo: 'X', secciones: [{ nombre: '', orden: -1, ingredientes: [{ nombre: '' }] }] });
    expect(campos).toEqual(expect.arrayContaining(['secciones.0.nombre', 'secciones.0.orden', 'secciones.0.ingredientes.0.nombre']));
  });
});

describe('armarRecetas', () => {
  it('agrupa secciones por receta e ingredientes por sección, conservando el orden', () => {
    const out = armarRecetas(
      [
        { rec_id: 'r1', rec_titulo: 'A' },
        { rec_id: 'r2', rec_titulo: 'B' },
      ],
      [
        { seccion_id: 's1', rec_id: 'r1', seccion_nombre: 'Base', seccion_orden: 0 },
        { seccion_id: 's2', rec_id: 'r1', seccion_nombre: 'Salsa', seccion_orden: 1 },
      ],
      [
        { ingrec_id: 'i1', seccion_id: 's2', ingrec_nombre: 'Ají', ingrec_unidad: null, ingrec_cantidad: null, ingrec_orden: 0 },
        { ingrec_id: 'i2', seccion_id: 's1', ingrec_nombre: 'Arroz', ingrec_unidad: 'g', ingrec_cantidad: '250', ingrec_orden: 0 },
        { ingrec_id: 'i3', seccion_id: 's1', ingrec_nombre: 'Sal', ingrec_unidad: null, ingrec_cantidad: null, ingrec_orden: 1 },
        { ingrec_id: 'i4', seccion_id: null, ingrec_nombre: 'Huérfano', ingrec_unidad: null, ingrec_cantidad: null, ingrec_orden: 0 },
      ],
    );
    expect(out).toEqual([
      {
        rec_id: 'r1',
        rec_titulo: 'A',
        secciones: [
          {
            seccion_id: 's1',
            seccion_nombre: 'Base',
            seccion_orden: 0,
            ingredientes: [
              { ingrec_id: 'i2', ingrec_nombre: 'Arroz', ingrec_unidad: 'g', ingrec_cantidad: '250', ingrec_orden: 0 },
              { ingrec_id: 'i3', ingrec_nombre: 'Sal', ingrec_unidad: null, ingrec_cantidad: null, ingrec_orden: 1 },
            ],
          },
          {
            seccion_id: 's2',
            seccion_nombre: 'Salsa',
            seccion_orden: 1,
            ingredientes: [{ ingrec_id: 'i1', ingrec_nombre: 'Ají', ingrec_unidad: null, ingrec_cantidad: null, ingrec_orden: 0 }],
          },
        ],
      },
      { rec_id: 'r2', rec_titulo: 'B', secciones: [] },
    ]);
  });

  it('lista vacía', () => {
    expect(armarRecetas([], [], [])).toEqual([]);
  });
});

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  codigoPlato,
  diasEntre,
  gruposValidos,
  mismoNombre,
  nombresUnicos,
  resolverCampoMenu,
} from './catalogo.reglas';
import { ActualizarPlatoDto, AjustarStockDto, CrearCategoriaDto, CrearPlatoDto, EstadoMesaDto, PlatosQueryDto } from './dto/catalogo.dto';
import { GuardarMenuDiaDto, MenuDiaQueryDto } from './dto/menu-dia.dto';

const errores = <T extends object>(cls: new () => T, plano: object) =>
  validateSync(plainToInstance(cls, plano), { whitelist: true, forbidNonWhitelisted: true }).flatMap((e) => [
    ...Object.values(e.constraints ?? {}),
    ...(e.children ?? []).flatMap((c) => (c.children ?? []).flatMap((cc) => Object.values(cc.constraints ?? {}))),
  ]);

describe('codigoPlato', () => {
  it('usa el prefijo fijo de la categoría', () => {
    expect(codigoPlato('Almuerzos', 1700000000000)).toBe('ALM-1700000000000');
    expect(codigoPlato('Bebidas Frías', 5)).toBe('BEF-005');
  });
  it('sin prefijo conocido usa las 3 primeras letras y, sin categoría, PLT', () => {
    expect(codigoPlato('Sanduches', 12)).toBe('SAN-012');
    expect(codigoPlato('Al Paso', 7)).toBe('ALP-007');
    expect(codigoPlato(null, 1234)).toBe('PLT-1234');
    expect(codigoPlato('  ', 1234)).toBe('PLT-1234');
  });
});

describe('mismoNombre / nombresUnicos', () => {
  it('compara sin mayúsculas, tildes ni espacios extremos', () => {
    expect(mismoNombre(' Café con Leche ', 'cafe con leche')).toBe(true);
    expect(mismoNombre('Bolón', 'Bolon mixto')).toBe(false);
  });
  it('quita vacíos y repetidos conservando el primero', () => {
    expect(nombresUnicos([' Queso ', 'queso', '', 'Ají', 'aji', 'Cebolla  blanca'])).toEqual(['Queso', 'Ají', 'Cebolla blanca']);
    expect(nombresUnicos(undefined)).toEqual([]);
  });
});

describe('gruposValidos', () => {
  it('descarta grupos sin nombre o con menos de 2 opciones distintas', () => {
    expect(
      gruposValidos([
        { nombre: 'Bebida', opciones: ['Café', 'Té', 'café'] },
        { nombre: 'Pan', opciones: ['Blanco', 'blanco'] },
        { nombre: ' ', opciones: ['A', 'B'] },
        { nombre: ' Huevos ', opciones: ['Fritos', 'Revueltos'] },
      ]),
    ).toEqual([
      { nombre: 'Bebida', opciones: ['Café', 'Té'] },
      { nombre: 'Huevos', opciones: ['Fritos', 'Revueltos'] },
    ]);
  });
});

describe('resolverCampoMenu (03 §17.6)', () => {
  const activos = [
    { plat_id: 'plat001', plat_nombre: 'Seco de Pollo' },
    { plat_id: 'plat002', plat_nombre: 'Jugo de Mora' },
  ];
  it('enlaza el plato si el nombre coincide sin mayúsculas', () => {
    expect(resolverCampoMenu('  seco de pollo ', activos)).toEqual({ id: 'plat001', texto: null });
  });
  it('si no coincide guarda texto libre en Title Case', () => {
    expect(resolverCampoMenu('alitas BBQ con PAPAS', activos)).toEqual({ id: null, texto: 'Alitas BBQ Con Papas' });
  });
  it('vacío o null → ambos null', () => {
    expect(resolverCampoMenu('', activos)).toEqual({ id: null, texto: null });
    expect(resolverCampoMenu(null, activos)).toEqual({ id: null, texto: null });
  });
});

describe('diasEntre', () => {
  it('cuenta días de calendario', () => {
    expect(diasEntre('2026-10-01', '2026-10-31')).toBe(30);
    expect(diasEntre('2026-10-02', '2026-10-01')).toBe(-1);
  });
});

describe('DTOs del catálogo', () => {
  it('CrearCategoriaDto valida nombre 2..60 y color #RRGGBB', () => {
    expect(errores(CrearCategoriaDto, { nombre: 'Sanduches', color: '#A1b2C3' })).toEqual([]);
    expect(errores(CrearCategoriaDto, { nombre: 'X' })).toContain('nombre debe tener entre 2 y 60 caracteres');
    expect(errores(CrearCategoriaDto, { nombre: 'Postres', color: 'rojo' })).toContain('color debe tener el formato #RRGGBB');
    expect(errores(CrearCategoriaDto, { nombre: 'Postres', color: '' })).toEqual([]);
  });

  it('EstadoMesaDto solo acepta libre/ocupada/reservada', () => {
    expect(errores(EstadoMesaDto, { estado: 'ocupada' })).toEqual([]);
    expect(errores(EstadoMesaDto, { estado: 'sucia' })).toContain('estado debe ser libre, ocupada o reservada');
  });

  it('PlatosQueryDto convierte ?todos=true', () => {
    const q = plainToInstance(PlatosQueryDto, { todos: 'true' });
    expect(q.todos).toBe(true);
    expect(errores(PlatosQueryDto, { todos: 'quizas' })).toContain('todos debe ser true o false');
  });

  it('CrearPlatoDto: precio 0..999.99 con 2 decimales, imagen https o vacía', () => {
    const base = { nombre: 'Bolón de verde', precio: 3.5 };
    expect(errores(CrearPlatoDto, base)).toEqual([]);
    expect(errores(CrearPlatoDto, { ...base, imagen: '' })).toEqual([]);
    expect(errores(CrearPlatoDto, { ...base, imagen: 'https://cdn.example.com/a.jpg' })).toEqual([]);
    expect(errores(CrearPlatoDto, { ...base, imagen: 'http://cdn.example.com/a.jpg' })).toContain('imagen debe ser una URL https o quedar vacía');
    expect(errores(CrearPlatoDto, { ...base, precio: 1000 })).toContain('precio no puede superar 999.99');
    expect(errores(CrearPlatoDto, { ...base, precio: 1.234 })).toContain('precio debe ser un número con hasta 2 decimales');
    expect(errores(CrearPlatoDto, { precio: 2 })).toContain('nombre es obligatorio');
    expect(errores(CrearPlatoDto, { ...base, stockInicial: -1 })).toContain('stockInicial no puede ser negativo');
  });

  it('CrearPlatoDto valida grupos de opciones anidados y rechaza campos desconocidos', () => {
    const ok = { nombre: 'Desayuno', precio: 4, ingredientes: ['Pan'], gruposOpciones: [{ nombre: 'Bebida', opciones: ['Café', 'Té'] }] };
    expect(errores(CrearPlatoDto, ok)).toEqual([]);
    expect(errores(CrearPlatoDto, { ...ok, gruposOpciones: [{ nombre: 'Bebida', opciones: 'Café' }] })).toContain(
      'opciones debe ser una lista de textos',
    );
    expect(errores(CrearPlatoDto, { ...ok, plat_id: 'x' }).length).toBeGreaterThan(0);
  });

  it('ActualizarPlatoDto es parcial', () => {
    expect(errores(ActualizarPlatoDto, {})).toEqual([]);
    expect(errores(ActualizarPlatoDto, { activo: false, categoria: 'Postres' })).toEqual([]);
  });

  it('AjustarStockDto exige entero ≥ 0', () => {
    expect(errores(AjustarStockDto, { stock: 25, disponible: true })).toEqual([]);
    expect(errores(AjustarStockDto, { stock: 2.5 })).toContain('stock debe ser un número entero');
  });
});

describe('DTOs del menú del día', () => {
  it('GuardarMenuDiaDto exige fecha válida y acepta null en los campos', () => {
    expect(errores(GuardarMenuDiaDto, { fecha: '2026-10-13', sopa: 'Locro', jugo: null })).toEqual([]);
    expect(errores(GuardarMenuDiaDto, { fecha: '2026-02-30' })).toContain('fecha debe ser una fecha con formato AAAA-MM-DD');
  });
  it('MenuDiaQueryDto valida las fechas opcionales', () => {
    expect(errores(MenuDiaQueryDto, {})).toEqual([]);
    expect(errores(MenuDiaQueryDto, { desde: '2026-10-01', hasta: 'mañana' })).toContain('hasta debe ser una fecha con formato AAAA-MM-DD');
  });
});

/**
 * Reglas de dominio compartidas del pedido — port de Sal-y-Canela/js/logica-carrito.js (05 §2.1).
 * Las usan PedidosService (precio de cada línea al crear/editar), reportes y consultas
 * (clasificación Almuerzo/Segundo). El frontend tiene una copia idéntica en
 * frontend/src/utils/reglasPedido.js: si cambias algo aquí, cámbialo allí también.
 *
 * Regla fija del negocio: un almuerzo (sopa + segundo) vale $0.50 menos si se pide SIN la sopa
 * ("Individual" / "Segundo"). Aplica solo a platos de la categoría exacta 'Almuerzos' y a
 * ingredientes excluidos cuyo nombre contenga "sopa" (sin importar mayúsculas ni acentos).
 *
 * Además, cada ingrediente de un plato puede tener su propio descuento si el cliente lo quita
 * (plato_ingredientes.pi_descuento, p. ej. Desayuno Continental sin jugo: −$0.50). Se suma una vez por
 * ingrediente quitado; la sopa de un almuerzo usa solo la regla fija de arriba (no se descuenta dos veces).
 */
export const DESCUENTO_SOPA_ALMUERZO = 0.5;

/**
 * Categorías internas: solo las ve y las pide el personal (p. ej. «Extra»: porción de arroz, huevos,
 * proteína adicional). No salen en la carta pública y un cliente no puede pedirlas.
 */
export const CATEGORIAS_INTERNAS = ['extra', 'extras'];
export const esCategoriaInterna = (nombre: string | null | undefined): boolean =>
  CATEGORIAS_INTERNAS.includes((nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase());
export const CATEGORIA_ALMUERZOS = 'Almuerzos';

/** Exclusión tal como llega: nombre suelto o `{ id?, nombre }` (ambas formas conviven). */
export type Exclusion = string | { id?: string; nombre?: string | null; descuento?: number | string | null } | null | undefined;
/** Ingrediente del plato con su descuento al quitarlo (forma de la API o normalizada). */
export interface IngredientePrecio { ing_id?: string; id?: string; ing_nombre?: string; nombre?: string; pi_descuento?: number | string | null; descuento?: number | string | null }
type ProductoPrecio = { precio: number; categoria?: string | null; ingredientes?: IngredientePrecio[] | null };

export type TipoLinea = 'Almuerzo' | 'Segundo' | null;

const nombreDe = (e: Exclusion): string | undefined => (typeof e === 'string' ? e : (e?.nombre ?? undefined));

/** ¿El ingrediente es la sopa? (normaliza acentos: "Sopa del Día", "SOPA", "sópa"). */
export const esSopa = (nombre: string | null | undefined): boolean =>
  /sopa/i.test((nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, ''));

/** `{ individual, resto }`: individual = se excluyó la sopa; resto = las demás exclusiones a mostrar. */
export function formatoExclusiones(exclusiones: Exclusion[] = []): { individual: boolean; resto: string[] } {
  const nombres = (exclusiones || []).map(nombreDe).filter((n): n is string => !!n);
  const individual = nombres.some(esSopa);
  const resto = individual ? nombres.filter((n) => !esSopa(n)) : nombres;
  return { individual, resto };
}

const minus = (t: string | null | undefined) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Descuento por quitar un ingrediente: el que trae la exclusión o el del plato (por id o nombre). */
function descuentoDe(producto: ProductoPrecio, excl: Exclusion): number {
  if (excl && typeof excl === 'object' && excl.descuento != null) return Number(excl.descuento) || 0;
  const id = typeof excl === 'object' ? excl?.id : undefined;
  const nombre = minus(nombreDe(excl));
  const ing = (producto.ingredientes ?? []).find((i) => (id && (i.ing_id ?? i.id) === id) || (nombre && minus(i.ing_nombre ?? i.nombre) === nombre));
  return Number(ing?.pi_descuento ?? ing?.descuento ?? 0) || 0;
}

/** Precio final con exclusiones: regla de la sopa + descuento propio de cada ingrediente quitado. */
export function calcularPrecioConExclusiones(producto: ProductoPrecio, exclusiones: Exclusion[] = []): number {
  const esAlmuerzo = producto?.categoria === CATEGORIA_ALMUERZOS;
  const lista = (exclusiones || []).filter(Boolean);
  // Una sola vez por línea aunque se excluyan dos ingredientes con «sopa» en el nombre
  let descuento = esAlmuerzo && lista.some((excl) => esSopa(nombreDe(excl))) ? DESCUENTO_SOPA_ALMUERZO : 0;
  const vistos = new Set<string>();
  for (const excl of lista) {
    const clave = (typeof excl === 'object' && excl?.id) || minus(nombreDe(excl));
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    if (esAlmuerzo && esSopa(nombreDe(excl))) continue;
    descuento += descuentoDe(producto, excl);
  }
  return Math.max(0, Math.round((producto.precio - descuento) * 100) / 100);
}

/**
 * Recargo por envase: un almuerzo para llevar cuesta $0.25 más por unidad (por ahora solo 'Almuerzos').
 * Aplica si la línea va para llevar o si todo el pedido es para llevar.
 */
export const RECARGO_PARA_LLEVAR = 0.25;
export const recargoParaLlevar = (categoria: string | null | undefined, paraLlevar: boolean): number =>
  paraLlevar && categoria === CATEGORIA_ALMUERZOS ? RECARGO_PARA_LLEVAR : 0;

/** Precio unitario final de una línea: regla de la sopa + recargo por envase si va para llevar. */
export function precioLinea(producto: ProductoPrecio, exclusiones: Exclusion[] = [], paraLlevar = false): number {
  return Math.round((calcularPrecioConExclusiones(producto, exclusiones) + recargoParaLlevar(producto.categoria, paraLlevar)) * 100) / 100;
}

/** Igual que `calcularPrecioConExclusiones` con argumentos sueltos (precio del catálogo como número o string numeric). */
export function precioConExclusiones(precioCatalogo: number | string, categoria: string | null | undefined, exclusiones: Exclusion[] = []): number {
  return calcularPrecioConExclusiones({ precio: Number(precioCatalogo), categoria }, exclusiones);
}

export const CATEGORIA_SOPAS = 'Sopas';

/**
 * Sopas que salen de cocina en un pedido: cada almuerzo completo (sin «sin sopa») lleva una, y cada
 * plato de la categoría Sopas es una. Los Segundos (almuerzo sin sopa) no cuentan.
 */
export function sopasDeLineas(items: { cat_nombre?: string | null; cantidad: number | string; exclusiones?: Exclusion[] }[] = []): number {
  return (items || []).reduce((t, i) => {
    const cat = i.cat_nombre ?? null;
    const lleva = cat === CATEGORIA_SOPAS || (cat === CATEGORIA_ALMUERZOS && !formatoExclusiones(i.exclusiones ?? []).individual);
    return t + (lleva ? Number(i.cantidad) || 0 : 0);
  }, 0);
}

/** Un "Segundo" es un plato de 'Almuerzos' pedido sin la sopa. */
export const esSegundo = (categoria: string | null | undefined, exclusiones: Exclusion[] = []): boolean =>
  categoria === CATEGORIA_ALMUERZOS && formatoExclusiones(exclusiones).individual;

/** Clasificación de una línea para Consultas (05 §9.4): 'Almuerzo' | 'Segundo' | null (otra categoría). */
export const tipoLinea = (categoria: string | null | undefined, exclusiones: Exclusion[] = []): TipoLinea =>
  categoria === CATEGORIA_ALMUERZOS ? (esSegundo(categoria, exclusiones) ? 'Segundo' : 'Almuerzo') : null;

/**
 * Fila clasificada de Consultas (05 §9.4). `precio` = precio de CATÁLOGO actual con la regla de la
 * sopa; solo si el catálogo no trae un precio válido se usa el precio cobrado de la línea.
 * `valor` es lo realmente cobrado (detped_subtotal).
 */
export function clasificarLinea(linea: {
  producto: string;
  categoria: string | null;
  exclusiones?: Exclusion[];
  precio_catalogo: number | string | null;
  precio_linea: number | string | null;
  cantidad: number | string | null;
  valor: number | string | null;
}) {
  const exclusiones = linea.exclusiones ?? [];
  const pc = linea.precio_catalogo == null ? NaN : parseFloat(String(linea.precio_catalogo));
  const precio = Number.isFinite(pc)
    ? calcularPrecioConExclusiones({ precio: pc, categoria: linea.categoria }, exclusiones)
    : parseFloat(String(linea.precio_linea)) || 0;
  return {
    producto: linea.producto,
    categoria: linea.categoria,
    tipo: tipoLinea(linea.categoria, exclusiones),
    precio,
    cantidad: Number(linea.cantidad) || 0,
    valor: parseFloat(String(linea.valor)) || 0,
  };
}

/** Claves de línea del carrito (mismo plato con distintas exclusiones/opciones/para llevar = líneas distintas). */
export const exclKey = (ex: Exclusion[] = []) =>
  [...ex].map((e) => (typeof e === 'string' ? e : (e?.id ?? e?.nombre ?? ''))).sort().join('|');
export const opcionesKey = (op: { opcionId?: string; opcionNombre?: string }[] = []) =>
  [...op].map((o) => o?.opcionId ?? o?.opcionNombre ?? '').sort().join('|');
export const lineKey = (ex: Exclusion[] = [], paraLlevar = false, op: { opcionId?: string; opcionNombre?: string }[] = []) =>
  exclKey(ex) + (paraLlevar ? '::llevar' : '') + (op.length ? '::op:' + opcionesKey(op) : '');

/** Redondeo monetario del subtotal de una línea: round(cantidad * precio, 2). */
export const subtotalLinea = (cantidad: number, precio: number) => Math.round(cantidad * precio * 100) / 100;

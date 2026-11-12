/**
 * Reglas de dominio del pedido — copia LITERAL de Sal-y-Canela/js/logica-carrito.js (05 §2.1).
 * El backend tiene una copia idéntica (reglas-pedido.ts) y es quien fija el precio real;
 * aquí se usa para mostrar precios en vivo, armar el carrito y clasificar líneas.
 *
 * Regla fija del negocio: un almuerzo (sopa + segundo) vale $0.50 menos si se pide SIN la sopa
 * ("Individual" / "Segundo"). Aplica solo a platos de la categoría exacta 'Almuerzos' y a
 * ingredientes excluidos cuyo nombre contenga "sopa" (sin importar mayúsculas ni acentos).
 *
 * Además, cada ingrediente de un plato puede tener su propio descuento si el cliente lo quita
 * (plato_ingredientes.pi_descuento, p. ej. Desayuno Continental sin jugo: −$0.50). Se suma una vez por
 * ingrediente quitado; la sopa de un almuerzo usa solo la regla fija (no se descuenta dos veces).
 */
export const DESCUENTO_SOPA_ALMUERZO = 0.5;

/** Categorías internas: solo para el personal (p. ej. «Extra»); igual que el backend. */
export const CATEGORIAS_INTERNAS = ['extra', 'extras'];
export const esCategoriaInterna = (nombre) =>
  CATEGORIAS_INTERNAS.includes(String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase());
export const CATEGORIA_ALMUERZOS = 'Almuerzos';

const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** ¿El nombre de un ingrediente es la sopa? */
export const esSopa = (nombre) => /sopa/i.test(sinAcentos(nombre));

/** Nombres de una lista de exclusiones que puede venir como string[] o {id, nombre}[]. */
const nombresDe = (exclusiones = []) =>
  (exclusiones || []).map((e) => (typeof e === 'string' ? e : e?.nombre)).filter(Boolean);

/** exclusiones: Array<string | {id?, nombre}> → { individual, resto } */
export function formatoExclusiones(exclusiones = []) {
  const nombres = nombresDe(exclusiones);
  const individual = nombres.some(esSopa);
  const resto = individual ? nombres.filter((n) => !esSopa(n)) : nombres;
  return { individual, resto };
}

const minus = (t) => sinAcentos(t).trim().toLowerCase();
const nombreDe = (e) => (typeof e === 'string' ? e : e?.nombre);

/** Descuento por quitar un ingrediente: el que trae la exclusión o el del plato (por id o nombre). */
export function descuentoIngrediente(producto, excl) {
  if (excl && typeof excl === 'object' && excl.descuento != null) return Number(excl.descuento) || 0;
  const id = typeof excl === 'object' ? excl?.id : undefined;
  const nombre = minus(nombreDe(excl));
  const ing = (producto?.ingredientes ?? []).find((i) => (id && (i.ing_id ?? i.id) === id) || (nombre && minus(i.ing_nombre ?? i.nombre) === nombre));
  return Number(ing?.pi_descuento ?? ing?.descuento ?? 0) || 0;
}

/**
 * producto: { precio, categoria, ingredientes? } → precio final (nunca negativo, 2 decimales):
 * regla de la sopa + descuento propio de cada ingrediente quitado (igual que el backend).
 */
export function calcularPrecioConExclusiones(producto, exclusiones = []) {
  const esAlmuerzo = producto?.categoria === CATEGORIA_ALMUERZOS;
  const lista = (exclusiones || []).filter(Boolean);
  // Una sola vez por línea aunque se excluyan dos ingredientes con «sopa» en el nombre
  let descuento = esAlmuerzo && lista.some((excl) => esSopa(nombreDe(excl))) ? DESCUENTO_SOPA_ALMUERZO : 0;
  const vistos = new Set();
  for (const excl of lista) {
    const clave = (typeof excl === 'object' && excl?.id) || minus(nombreDe(excl));
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    if (esAlmuerzo && esSopa(nombreDe(excl))) continue;
    descuento += descuentoIngrediente(producto, excl);
  }
  return Math.max(0, Math.round((Number(producto?.precio ?? 0) - descuento) * 100) / 100);
}
/**
 * Recargo por envase: un almuerzo para llevar cuesta $0.25 más por unidad (por ahora solo 'Almuerzos').
 * Aplica si la línea va para llevar o si todo el pedido es para llevar. El servidor aplica lo mismo.
 */
export const RECARGO_PARA_LLEVAR = 0.25;
export const recargoParaLlevar = (categoria, paraLlevar) =>
  paraLlevar && categoria === CATEGORIA_ALMUERZOS ? RECARGO_PARA_LLEVAR : 0;

/** Precio unitario final: regla de la sopa + recargo por envase si va para llevar. */
export const precioLinea = (producto, exclusiones = [], paraLlevar = false) =>
  Math.round((calcularPrecioConExclusiones(producto, exclusiones) + recargoParaLlevar(producto?.categoria, paraLlevar)) * 100) / 100;

/** Alias corto. */
export const precioConExclusiones = calcularPrecioConExclusiones;

export const CATEGORIA_SOPAS = 'Sopas';

/**
 * Sopas que salen de cocina en un pedido (igual que el backend): cada almuerzo completo lleva una y
 * cada plato de la categoría Sopas es una. Los Segundos (almuerzo sin sopa) no cuentan.
 */
export const sopasDeLineas = (items = []) =>
  (items || []).reduce((t, i) => {
    const cat = i?.cat_nombre ?? null;
    const lleva = cat === CATEGORIA_SOPAS || (cat === CATEGORIA_ALMUERZOS && !formatoExclusiones(i?.exclusiones ?? []).individual);
    return t + (lleva ? Number(i?.cantidad) || 0 : 0);
  }, 0);

/** ¿Es un almuerzo pedido sin sopa (un "Segundo")? */
export const esSegundo = (categoria, exclusiones = []) =>
  categoria === CATEGORIA_ALMUERZOS && formatoExclusiones(exclusiones).individual;

/** Clasificación de una línea para Consultas: 'Almuerzo' | 'Segundo' | null (no es almuerzo). */
export const tipoLinea = (categoria, exclusiones = []) =>
  categoria === CATEGORIA_ALMUERZOS ? (esSegundo(categoria, exclusiones) ? 'Segundo' : 'Almuerzo') : null;

/** Clave de línea del carrito: mismo plato con distintas exclusiones/opciones/para-llevar = líneas distintas. */
export const exclKey = (ex = []) => [...(ex || [])].map((e) => (typeof e === 'string' ? e : (e?.id ?? e?.nombre ?? ''))).sort().join('|');
export const opcionesKey = (op = []) => [...(op || [])].map((o) => o?.opcionId ?? o?.opcionNombre ?? '').sort().join('|');
export const lineKey = (ex = [], paraLlevar = false, op = []) =>
  exclKey(ex) + (paraLlevar ? '::llevar' : '') + ((op || []).length ? `::op:${opcionesKey(op)}` : '');
/** lineId = plat_id + '::' + lineKey (o solo plat_id si la clave es vacía). */
export const lineIdDe = (platId, ex = [], paraLlevar = false, op = []) => {
  const key = lineKey(ex, paraLlevar, op);
  return platId + (key ? `::${key}` : '');
};

/** "Grupo: Opción, Grupo: Opción" — acepta camelCase (carrito) o snake_case (API). */
export const textoOpciones = (opciones = []) =>
  (opciones || [])
    .map((o) => {
      const g = o?.grupoNombre ?? o?.grupo_nombre;
      const op = o?.opcionNombre ?? o?.opcion_nombre;
      return g ? `${g}: ${op}` : op;
    })
    .filter(Boolean)
    .join(', ');

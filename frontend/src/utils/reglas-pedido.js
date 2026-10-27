/**
 * Reglas de dominio del pedido — copia LITERAL de Sal-y-Canela/js/logica-carrito.js (05 §2.1).
 * El backend tiene una copia idéntica (reglas-pedido.ts) y es quien fija el precio real;
 * aquí se usa para mostrar precios en vivo, armar el carrito y clasificar líneas.
 *
 * Regla fija del negocio: un almuerzo (sopa + segundo) vale $0.50 menos si se pide SIN la sopa
 * ("Individual" / "Segundo"). Aplica solo a platos de la categoría exacta 'Almuerzos' y a
 * ingredientes excluidos cuyo nombre contenga "sopa" (sin importar mayúsculas ni acentos).
 * NO usa plato_ingredientes.pi_descuento.
 */
export const DESCUENTO_SOPA_ALMUERZO = 0.5;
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

/** producto: { precio: number, categoria: string } → precio final (nunca negativo, 2 decimales). */
export function calcularPrecioConExclusiones(producto, exclusiones = []) {
  const esAlmuerzo = producto?.categoria === CATEGORIA_ALMUERZOS;
  // Una sola vez por línea aunque se excluyan dos ingredientes con «sopa» en el nombre (igual que el backend)
  const descuento = esAlmuerzo && (exclusiones || []).some((excl) => esSopa(typeof excl === 'string' ? excl : excl?.nombre)) ? DESCUENTO_SOPA_ALMUERZO : 0;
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

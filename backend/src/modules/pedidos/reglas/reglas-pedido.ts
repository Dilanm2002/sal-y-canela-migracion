/**
 * Reglas de dominio compartidas del pedido — port de Sal-y-Canela/js/logica-carrito.js (05 §2.1).
 * Las usan PedidosService (precio de cada línea al crear/editar), reportes y consultas
 * (clasificación Almuerzo/Segundo). El frontend tiene una copia idéntica en
 * frontend/src/utils/reglasPedido.js: si cambias algo aquí, cámbialo allí también.
 *
 * Regla fija del negocio: un almuerzo (sopa + segundo) vale $0.50 menos si se pide SIN la sopa
 * ("Individual" / "Segundo"). Aplica solo a platos de la categoría exacta 'Almuerzos' y a
 * ingredientes excluidos cuyo nombre contenga "sopa" (sin importar mayúsculas ni acentos).
 * NO usa plato_ingredientes.pi_descuento.
 */
export const DESCUENTO_SOPA_ALMUERZO = 0.5;
export const CATEGORIA_ALMUERZOS = 'Almuerzos';

/** Exclusión tal como llega: nombre suelto o `{ id?, nombre }` (ambas formas conviven). */
export type Exclusion = string | { id?: string; nombre?: string | null } | null | undefined;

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

/** Precio final con exclusiones (literal del estático). `producto = { precio, categoria }`. */
export function calcularPrecioConExclusiones(producto: { precio: number; categoria?: string | null }, exclusiones: Exclusion[] = []): number {
  const esAlmuerzo = producto?.categoria === CATEGORIA_ALMUERZOS;
  // Una sola vez por línea aunque se excluyan dos ingredientes con «sopa» en el nombre
  const descuento = esAlmuerzo && (exclusiones || []).some((excl) => esSopa(nombreDe(excl))) ? DESCUENTO_SOPA_ALMUERZO : 0;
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
export function precioLinea(producto: { precio: number; categoria?: string | null }, exclusiones: Exclusion[] = [], paraLlevar = false): number {
  return Math.round((calcularPrecioConExclusiones(producto, exclusiones) + recargoParaLlevar(producto.categoria, paraLlevar)) * 100) / 100;
}

/** Igual que `calcularPrecioConExclusiones` con argumentos sueltos (precio del catálogo como número o string numeric). */
export function precioConExclusiones(precioCatalogo: number | string, categoria: string | null | undefined, exclusiones: Exclusion[] = []): number {
  return calcularPrecioConExclusiones({ precio: Number(precioCatalogo), categoria }, exclusiones);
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

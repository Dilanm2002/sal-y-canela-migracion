import { num, round2 } from '../../utils/format';
import { formatoExclusiones, precioLinea } from '../../utils/reglas-pedido';

/**
 * Utilidades de las pantallas del personal sobre la forma `Pedido` de la API (03 §17.7):
 * items: [{ detped_id, plat_id, plat_nombre, cat_nombre, cantidad, precio_unit, subtotal, para_llevar,
 *           exclusiones: [{ id, nombre }], opciones: [{ grupo_id, grupo_nombre, opcion_id, opcion_nombre }] }]
 */

/** Solo los estados que todavía se trabajan en el local. */
export const esActivo = (p) => p?.ped_estado === 'pendiente' || p?.ped_estado === 'en_proceso';

/** Orden de llegada (ped_created_at asc). */
export const porLlegada = (lista = []) =>
  [...lista].sort((a, b) => new Date(a.ped_created_at ?? 0) - new Date(b.ped_created_at ?? 0));

/** Prioritarios primero, sin perder el orden previo (sort estable, 05 §6). */
export const prioridadPrimero = (lista = []) =>
  [...lista].sort((a, b) => (b.ped_prioridad ? 1 : 0) - (a.ped_prioridad ? 1 : 0));

/** Unidades totales del pedido. */
export const contarUnidades = (p) => (p?.items ?? []).reduce((s, i) => s + num(i.cantidad), 0);

/** Subtotal de una línea con su precio unitario (también sirve para líneas recortadas al dividir). */
export const subtotalLinea = (i) => round2(num(i.precio_unit) * num(i.cantidad));

export const totalLineas = (items = []) => round2(items.reduce((s, i) => s + subtotalLinea(i), 0));

/** Línea de la API → ItemPedidoDto de PUT /pedidos/:id/items (03 §17.3). */
export const itemADto = (i) => ({
  plat_id: i.plat_id,
  cantidad: num(i.cantidad),
  para_llevar: !!i.para_llevar,
  exclusiones: (i.exclusiones ?? []).map((e) => e.id).filter(Boolean),
  opciones: (i.opciones ?? []).map((o) => ({
    ...(o.grupo_id ? { grupo_id: o.grupo_id } : {}),
    grupo_nombre: o.grupo_nombre,
    ...(o.opcion_id ? { opcion_id: o.opcion_id } : {}),
    opcion_nombre: o.opcion_nombre,
  })),
});

/** ¿Dos listas de líneas piden exactamente lo mismo? (para mostrar «Guardar» solo si hubo cambios) */
export const mismasLineas = (a = [], b = []) => JSON.stringify(a.map(itemADto)) === JSON.stringify(b.map(itemADto));

/** Clave de fusión: mismo plato + mismas exclusiones/opciones + mismo «para llevar» = misma línea. */
export const claveLinea = (i) =>
  [
    i.plat_id,
    (i.exclusiones ?? []).map((e) => e.id).sort().join('|'),
    i.para_llevar ? 'llevar' : 'mesa',
    (i.opciones ?? []).map((o) => o.opcion_id ?? o.opcion_nombre).sort().join('|'),
  ].join('::');

/** ¿El plato de la carta tiene algo que elegir antes de agregarlo? */
export const platoTieneOpciones = (plato) =>
  !!plato && ((plato.plat_permite_excluir && (plato.ingredientes ?? []).length > 0) || (plato.grupos_opciones ?? []).length > 0);

/**
 * Línea nueva en forma API a partir de un plato de la carta (precio con la regla del segundo y, si es un
 * almuerzo para llevar —la línea o todo el pedido—, con los $0.25 del envase, igual que el servidor).
 */
export function lineaDesdePlato(plato, { exclusiones = [], opciones = [], paraLlevar = false, pedidoParaLlevar = false } = {}) {
  return {
    _nueva: true,
    plat_id: plato.plat_id,
    plat_nombre: plato.plat_nombre,
    cat_nombre: plato.cat_nombre,
    cantidad: 1,
    precio_unit: precioLinea({ precio: num(plato.plat_precio), categoria: plato.cat_nombre, ingredientes: plato.ingredientes }, exclusiones, paraLlevar || pedidoParaLlevar),
    para_llevar: !!paraLlevar,
    exclusiones,
    opciones,
  };
}

/** Agrega una línea a una lista fusionando con la existente si es la misma variante. */
export function agregarLinea(lineas, nueva) {
  const k = claveLinea(nueva);
  const idx = lineas.findIndex((l) => claveLinea(l) === k);
  if (idx >= 0) return lineas.map((l, i) => (i === idx ? { ...l, cantidad: Math.min(99, num(l.cantidad) + num(nueva.cantidad)) } : l));
  return [...lineas, nueva];
}

/** «Seco de pollo (Individual)» para los toasts (05 §5). */
export const nombreConDetalle = (nombre, exclusiones = []) =>
  `${nombre}${formatoExclusiones(exclusiones).individual ? ' (Individual)' : ''}`;

/** Minutos transcurridos desde un ISO. */
export const minutosDesde = (iso, ahora = Date.now()) => (iso ? Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000)) : null);

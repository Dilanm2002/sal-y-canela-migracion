/**
 * Fila SQL → `Pedido` de la API (03 §17.7). La forma es la misma para activos, mios, cobrados e
 * historial; cobrados/historial traen además factura, pagos y quién anuló.
 * Los montos siguen como string numeric ("12.50") y las fechas `date` como 'YYYY-MM-DD'.
 */

export interface ItemPedidoFila {
  detped_id: string;
  plat_id: string;
  plat_nombre: string;
  plat_imagen: string | null;
  cat_nombre: string | null;
  cantidad: number;
  precio_unit: string | number;
  subtotal: string | number;
  para_llevar: boolean;
  exclusiones: { id: string; nombre: string }[];
  opciones: { grupo_id: string | null; grupo_nombre: string; opcion_id: string | null; opcion_nombre: string }[];
}

export interface PagoFila {
  metodo_id: string;
  metodo_nombre: string;
  pago_monto: string | number;
  pago_cambio: string | number;
}

export interface PedidoFila {
  ped_id: string;
  mes_id: string | null;
  mes_numero: number | null;
  usu_id: string | null;
  nombre_usuario: string | null;
  email_usuario: string | null;
  ped_nombre_invitado: string | null;
  es_para_llevar: boolean;
  rol: string;
  ped_estado: string;
  ped_fecha: string;
  ped_hora: string;
  ped_created_at: Date | string;
  ped_subtotal: string;
  ped_total: string;
  ped_despachado: boolean;
  /** Cocina: sopas del pedido que ya salieron (0 si no se marcó o falta la migración 004). */
  ped_sopas_despachadas?: number;
  ped_sopas_en?: Date | string | null;
  ped_prioridad: boolean;
  ped_cobrado_en: Date | string | null;
  ped_anulado_en: Date | string | null;
  ped_motivo_anulacion: string | null;
  items: ItemPedidoFila[] | null;
  // cobrados / historial
  fact_id?: string | null;
  fact_numero?: string | null;
  fact_email?: string | null;
  pagos?: PagoFila[] | null;
  anulado_por_nombre?: string | null;
  cobrado_por_nombre?: string | null;
  /** Pedido raíz si esta cuenta se dividió: las partes comparten este valor. */
  cuenta_dividida?: string | null;
  cobrado_por_rol?: string | null;
  /** Ediciones hechas después de crear el pedido (quién, cuándo y qué), en orden. */
  modificaciones?: { usu_id: string; nombre: string; fecha: string; detalle: string | null }[];
}

export type Pedido = PedidoFila & {
  items: ItemPedidoFila[];
  cliente_nombre: string | null;
  nombre_mostrar: string;
};

const PREFIJO_PARA_LLEVAR = 'PL:';

/** ¿Es para llevar? (05 §0: datos viejos solo tienen 'Para llevar' o 'PL:<nombre>' en ped_nombre_invitado). */
export function esParaLlevar(row: { ped_para_llevar?: boolean | null; ped_nombre_invitado: string | null }): boolean {
  const n = row.ped_nombre_invitado;
  return !!row.ped_para_llevar || n === 'Para llevar' || (!!n && n.startsWith(PREFIJO_PARA_LLEVAR));
}

/** Quita el prefijo `PL:` del nombre de un pedido para llevar. */
export const sinPrefijoParaLlevar = (n: string | null | undefined): string | null =>
  n == null ? null : n.startsWith(PREFIJO_PARA_LLEVAR) ? n.slice(PREFIJO_PARA_LLEVAR.length).trim() || null : n;

/**
 * A nombre de quién es el pedido (03 §17.7 / `_pedClienteNombre` del estático):
 * - para llevar → `ped_nombre_invitado` sin `PL:` ('Para llevar' a secas no es un nombre → null);
 * - con usu_id o sin él → `ped_nombre_invitado` (o null).
 */
export function clienteNombre(row: Pick<PedidoFila, 'es_para_llevar' | 'usu_id' | 'ped_nombre_invitado'>): string | null {
  const n = row.ped_nombre_invitado ?? null;
  if (row.es_para_llevar) return n === 'Para llevar' ? null : sinPrefijoParaLlevar(n);
  return n; // con o sin usu_id: el nombre guardado (o null)
}

/** Fila → Pedido de la API. */
export function aPedido(row: PedidoFila): Pedido {
  const cliente = clienteNombre(row);
  const pedido: Pedido = {
    ...row,
    items: row.items ?? [],
    cliente_nombre: cliente,
    nombre_mostrar: cliente || row.nombre_usuario || 'Invitado',
  };
  if ('pagos' in row) pedido.pagos = row.pagos ?? [];
  return pedido;
}

export const aPedidos = (rows: PedidoFila[]): Pedido[] => rows.map(aPedido);

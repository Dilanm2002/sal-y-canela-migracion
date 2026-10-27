/**
 * Cálculos puros del módulo de pedidos (sin base de datos), para poder probarlos con Jest.
 * El precio de cada línea NO está aquí: sale de `reglas/reglas-pedido.ts` (regla de la sopa).
 */

/** `ped_nombre_invitado` al crear (03 §17.3 paso 6 / 05 §4.1.4). */
export function nombreInvitadoPara(o: {
  paraLlevar: boolean;
  nombre?: string | null;
  clienteNombre?: string | null;
  usuarioNombre?: string | null;
  hayUsuario: boolean;
}): string | null {
  if (o.paraLlevar) return 'PL:' + (o.nombre || o.usuarioNombre || '').trim();
  return o.clienteNombre || (o.hayUsuario ? null : (o.nombre ?? null));
}

/** Suma las cantidades por plat_id (D4: el stock se valida contra el total del plato en todo el pedido). */
export function cantidadesPorPlato(items: { plat_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) m.set(it.plat_id, (m.get(it.plat_id) ?? 0) + it.cantidad);
  return m;
}

/** Mensaje 409 de stock (03 §17.3 paso 5, texto literal del estático). */
export const mensajeSinStock = (platNombre: string, stock: number): string =>
  `"${platNombre}" no se puede pedir: ${stock <= 0 ? 'agotado' : `solo hay ${stock} disponibles`}`;

/**
 * Primer plato sin stock suficiente, o null si todo alcanza. Los platos sin fila en `productos`
 * no se validan (igual que el estático).
 */
export function faltanteDeStock(
  cantidades: Map<string, number>,
  productos: { plat_id: string; prod_stock: number; prod_disponible: boolean }[],
  nombres: Map<string, string>,
): string | null {
  for (const p of productos) {
    const pedida = cantidades.get(p.plat_id) ?? 0;
    if (pedida <= 0) continue;
    const stock = Number(p.prod_stock);
    const nombre = nombres.get(p.plat_id) ?? p.plat_id;
    // Marcado «no disponible» (a mano o porque se agotó): no se dice «solo hay N», que confunde si N > 0
    if (!p.prod_disponible && stock > 0) return `"${nombre}" no está disponible por ahora`;
    if (!p.prod_disponible) return mensajeSinStock(nombre, stock);
    if (pedida > stock) return mensajeSinStock(nombre, stock);
  }
  return null;
}

/** Stock resultante de descontar (regla literal del estático, D4). */
export const stockTrasDescontar = (stock: number, cantidad: number) => {
  const nuevo = Math.max(0, stock - cantidad);
  return { prod_stock: nuevo, prod_disponible: nuevo > 0 };
};

const centavos = (v: number) => Math.round(v * 100);

/** Suma neta de un pago mixto: Σ(monto − cambio). */
export const sumaNetaPagos = (pagos: { monto: number; cambio?: number }[]): number =>
  centavos(pagos.reduce((s, p) => s + Number(p.monto) - Number(p.cambio ?? 0), 0)) / 100;

/** ¿La suma neta del pago mixto es exactamente el total del pedido? (comparación en centavos). */
export const pagosCuadran = (pagos: { monto: number; cambio?: number }[], total: number | string): boolean =>
  centavos(sumaNetaPagos(pagos)) === centavos(Number(total));

/** Une las líneas repetidas de una división (`detpedId` duplicado → suma de cantidades). */
export function agruparDivision(items: { detpedId: string; cantidad: number }[]): { detpedId: string; cantidad: number }[] {
  const m = new Map<string, number>();
  for (const it of items) m.set(it.detpedId, (m.get(it.detpedId) ?? 0) + it.cantidad);
  return [...m].map(([detpedId, cantidad]) => ({ detpedId, cantidad }));
}

/**
 * ¿La división se lleva TODO el pedido? (cada línea se mueve completa). El frontend no lo permite
 * (05 §7.3) y dejaría el original vacío con total 0, así que el servidor lo rechaza.
 */
export function divisionEsTotal(
  lineas: { detped_id: string; detped_cantidad: number }[],
  seleccion: { detpedId: string; cantidad: number }[],
): boolean {
  if (!lineas.length) return false;
  const sel = new Map(seleccion.map((s) => [s.detpedId, s.cantidad]));
  return lineas.every((l) => (sel.get(l.detped_id) ?? 0) >= l.detped_cantidad);
}

/** Único método de pago que admite cambio (catálogo `metodos_pago`: met001 = Efectivo). */
export const METODO_EFECTIVO = 'met001';

/**
 * Valida el cambio de cada pago: solo el efectivo da cambio y nunca más que lo recibido
 * (un cambio mayor deja el neto en negativo y descuadra el efectivo del cierre de caja).
 * Devuelve el mensaje de error o null.
 */
export function errorCambio(pagos: { metodo_id: string; monto: number | string; cambio?: number | string | null }[]): string | null {
  for (const p of pagos) {
    const cambio = centavos(Number(p.cambio ?? 0));
    if (cambio <= 0) continue;
    if (p.metodo_id !== METODO_EFECTIVO) return 'Solo el pago en efectivo puede tener cambio.';
    if (cambio > centavos(Number(p.monto))) {
      return `El cambio (${(cambio / 100).toFixed(2)}) no puede ser mayor que el monto recibido (${Number(p.monto).toFixed(2)}).`;
    }
  }
  return null;
}

export interface PendienteMesa {
  usu_id: string | null;
  ped_nombre_invitado: string | null;
  ped_creado_rol: string | null;
}

const normNombre = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * ¿El pedido pendiente de la mesa es de la misma persona que está pidiendo? Regla «mismaPersona»
 * del estático (index.html, enviarACaja): el mismo cliente (usu_id), o un invitado con el mismo
 * nombre cuando el pedido previo también es de invitado. El personal reemplaza siempre.
 */
export function esMismaPersona(
  previo: PendienteMesa,
  quien: { esPersonal: boolean; usuId?: string | null; nombreInvitado?: string | null },
): boolean {
  if (quien.esPersonal) return true;
  if (quien.usuId) return previo.usu_id === quien.usuId;
  const rolPrevio = previo.ped_creado_rol ?? (previo.usu_id ? 'usuario' : 'invitado');
  return (
    !previo.usu_id && rolPrevio === 'invitado' && !!normNombre(quien.nombreInvitado) && normNombre(previo.ped_nombre_invitado) === normNombre(quien.nombreInvitado)
  );
}

/** Mensaje 409 cuando la mesa ya tiene el pedido de otra persona (texto del estático). */
export const mensajeMesaOcupada = (numero: number | string) => `Mesa ${numero} ya está ocupada. Elige otra mesa o espera a que se libere.`;

/**
 * La Nota de Venta que arma el frontend es HTML estático: tablas, texto y un <style> propio, sin
 * enlaces, imágenes, scripts ni formularios. Se rechaza todo lo que se salga de eso para que el
 * endpoint de correo no sirva para mandar phishing (enlaces) o contenido activo desde nuestro dominio.
 */
const HTML_NOTA_PROHIBIDO = [
  /<\s*(script|iframe|frame|object|embed|form|input|button|textarea|select|a|img|svg|math|link|base|video|audio|source|picture)\b/i,
  /<\s*meta\b(?![^>]*\bcharset\s*=)[^>]*>/i, // solo se permite <meta charset>
  // Atributos separados por espacio, «/» o comillas (`<div/onclick=…>` también cuenta)
  /<[^>]*[\s/"'](on\w+|href|src|srcset|action|formaction|background)\s*=/i,
  /url\s*\(|@import|javascript:|expression\s*\(/i,
  // Direcciones web sueltas en el texto: los programas de correo las convierten en enlaces
  /\bhttps?:\/\/|\bwww\.[a-z0-9-]/i,
];
export const htmlNotaSegura = (html: string): boolean => !HTML_NOTA_PROHIBIDO.some((re) => re.test(html));

/** "FACT-000123" → "NV-000123" (mismo formato que el frontend, utils/notaVenta.js). */
export const numeroNota = (factNumero: string): string => `NV-${String(factNumero).replace('FACT-', '').padStart(6, '0')}`;

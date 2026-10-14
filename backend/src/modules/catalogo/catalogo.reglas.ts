import { sinAcentos, titleCase } from '../../common/utils/transform';

/**
 * Reglas puras del catálogo (05 §3.2 y §11). Sin acceso a la base: se prueban en
 * catalogo.reglas.spec.ts y las usa CatalogoService / MenuDiaService.
 */

/** Stock con el que nace un plato nuevo si el admin no indica otro (igual que el estático). */
export const STOCK_INICIAL_DEFAULT = 20;

/** Color de una categoría nueva sin color elegido (DEFAULT de la columna). */
export const COLOR_CATEGORIA_DEFAULT = '#7A5640';

/** `_CAT_PREFIX` del sitio estático (index.html L3057): prefijo de `plat_codigo` por categoría. */
export const CAT_PREFIX: Record<string, string> = {
  Desayunos: 'DES',
  Almuerzos: 'ALM',
  'Platos Fuertes': 'PLA',
  'Bebidas Calientes': 'BEV',
  'Bebidas Frías': 'BEF',
  Postres: 'POS',
  Entradas: 'ENT',
  Bocaditos: 'BOC',
  Sopas: 'SOP',
};

/**
 * `_generarCodigo` del estático: `PREFIJO-<marca de tiempo>`. El prefijo sale de CAT_PREFIX,
 * si no de los 3 primeros caracteres (sin espacios) de la categoría en mayúsculas y, sin categoría, 'PLT'.
 * Solo se usa al crear (el código no cambia al editar).
 */
export function codigoPlato(categoria: string | null | undefined, marca: number = Date.now()): string {
  const cat = categoria?.trim() ?? '';
  const prefijo = CAT_PREFIX[cat] || cat.replace(/\s+/g, '').slice(0, 3).toUpperCase() || 'PLT';
  return `${prefijo}-${String(marca).padStart(3, '0')}`;
}

/** Mismo nombre ignorando mayúsculas, tildes y espacios de los extremos. */
export const mismoNombre = (a: string | null | undefined, b: string | null | undefined): boolean =>
  sinAcentos((a ?? '').trim()) === sinAcentos((b ?? '').trim());

/**
 * Nombres de ingredientes sin vacíos ni repetidos (comparando sin mayúsculas ni tildes);
 * conserva el primero tal como lo escribió el admin.
 */
export function nombresUnicos(lista: readonly string[] | null | undefined): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const crudo of lista ?? []) {
    const n = typeof crudo === 'string' ? crudo.trim().replace(/\s+/g, ' ') : '';
    const k = sinAcentos(n);
    if (!n || vistos.has(k)) continue;
    vistos.add(k);
    out.push(n);
  }
  return out;
}

export interface GrupoOpcionesEntrada {
  nombre: string;
  opciones: string[];
}

/**
 * Grupos "elige 1 de N" que se guardan: nombre no vacío y al menos 2 opciones distintas
 * (05 §3.2.5). Los demás se descartan en silencio, igual que el estático.
 */
export function gruposValidos(grupos: readonly GrupoOpcionesEntrada[] | null | undefined): GrupoOpcionesEntrada[] {
  const out: GrupoOpcionesEntrada[] = [];
  for (const g of grupos ?? []) {
    const nombre = (g?.nombre ?? '').trim();
    const opciones = nombresUnicos(g?.opciones);
    if (nombre && opciones.length >= 2) out.push({ nombre, opciones });
  }
  return out;
}

/** Valor de un campo del menú del día listo para guardar: `<campo>_id` o `<campo>_texto`. */
export interface CampoMenu {
  id: string | null;
  texto: string | null;
}

/**
 * 03 §17.6: si el texto coincide (sin mayúsculas ni espacios extremos) con el nombre de un plato
 * activo → se guarda el `plat_id`; si no → texto libre en Title Case; vacío → ambos null.
 */
export function resolverCampoMenu(
  valor: string | null | undefined,
  platosActivos: readonly { plat_id: string; plat_nombre: string }[],
): CampoMenu {
  const v = typeof valor === 'string' ? valor.trim() : '';
  if (!v) return { id: null, texto: null };
  const buscado = v.toLowerCase();
  const plato = platosActivos.find((p) => (p.plat_nombre ?? '').trim().toLowerCase() === buscado);
  return plato ? { id: plato.plat_id, texto: null } : { id: null, texto: titleCase(v) };
}

/** Días entre dos fechas 'YYYY-MM-DD' (hasta − desde). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
}

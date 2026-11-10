/**
 * Utilidades compartidas por los módulos de negocio del panel (Productos, Stock, Menú del Día, Recetas).
 * Reglas tomadas del sitio estático (vista-admin.js): orden fijo de categorías, colores por categoría,
 * insignia «Nuevo» y comparación de nombres sin acentos.
 */
import { num, sinAcentos } from '../../utils/format';
import { STOCK_BAJO } from '../../utils/negocio';

/** Orden fijo de categorías del negocio (_CATS_ORDER, vista-admin L126). */
export const CATS_ORDER = ['Desayunos', 'Entradas', 'Almuerzos', 'Platos Fuertes', 'Sopas', 'Bocaditos', 'Bebidas Calientes', 'Bebidas Frías', 'Postres'];

/** Colores de marca por categoría (05 §14) para cuando la BD no trae cat_color. */
export const COLOR_CATEGORIA = {
  Desayunos: '#C4890A',
  Entradas: '#B8720A',
  Almuerzos: '#7A2215',
  Postres: '#9B4520',
  Bocaditos: '#A0751A',
  'Bebidas Calientes': '#6B3A1F',
  'Bebidas Frías': '#2E7A5B',
  'Platos Fuertes': '#C4890A',
  Sopas: '#9B4520',
};

/** Paleta sugerida al crear una categoría (colores reales del estático). */
export const PALETA_CATEGORIAS = ['#C4890A', '#B8720A', '#7A2215', '#9B4520', '#A0751A', '#6B3A1F', '#2E7A5B', '#3B1A08', '#C8561A', '#2563A8'];

export const SIN_CATEGORIA = 'Sin categoría';

/** Texto sin tildes y en minúsculas (el backend no tiene `unaccent`). */
export { sinAcentos };

/** Ordena nombres de categoría: primero el orden fijo del negocio, luego el resto alfabético. */
export const ordenarCategorias = (nombres) =>
  [...nombres].sort((a, b) => {
    const ia = CATS_ORDER.indexOf(a);
    const ib = CATS_ORDER.indexOf(b);
    if (a === SIN_CATEGORIA) return 1;
    if (b === SIN_CATEGORIA) return -1;
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b, 'es');
  });

/** Color de una categoría: cat_color de la BD → color de marca → café oscuro. */
export const colorDeCategoria = (nombre, catColor) => catColor || COLOR_CATEGORIA[nombre] || '#3B1A08';

/** Los almuerzos se numeran en el nombre («Almuerzo #4 …») y se muestran en ese orden. */
export const ordenarPlatosDeCategoria = (cat, lista) => {
  if (cat !== 'Almuerzos') return [...lista].sort((a, b) => a.plat_nombre.localeCompare(b.plat_nombre, 'es'));
  const n = (p) => parseInt(p.plat_nombre?.match(/#(\d+)/)?.[1], 10);
  return [...lista].sort((a, b) => {
    const na = n(a);
    const nb = n(b);
    if (Number.isNaN(na) && Number.isNaN(nb)) return a.plat_nombre.localeCompare(b.plat_nombre, 'es');
    if (Number.isNaN(na)) return 1;
    if (Number.isNaN(nb)) return -1;
    return na - nb;
  });
};

/**
 * Relevancia de un plato para una búsqueda (0 = no coincide). Cada palabra se busca por separado, en
 * cualquier orden y sin tildes ni mayúsculas («cafe leche» encuentra «Café con Leche»):
 * 4 = el nombre contiene la frase completa · 3 = todas las palabras están en el nombre ·
 * 1 = están entre nombre, etiqueta, categoría, ingredientes y descripción.
 */
export function relevanciaPlato(p, consulta) {
  const frase = sinAcentos(consulta).trim().replace(/\s+/g, ' ');
  if (!frase) return 1;
  const palabras = frase.split(' ');
  const nombre = sinAcentos(p.plat_nombre);
  if (nombre.includes(frase)) return 4;
  if (palabras.every((w) => nombre.includes(w))) return 3;
  const todo = sinAcentos([p.plat_nombre, p.plat_tag, p.cat_nombre, p.plat_descripcion, ...(p.ingredientes ?? []).map((i) => i.ing_nombre ?? i.nombre)].filter(Boolean).join(' '));
  return palabras.every((w) => todo.includes(w)) ? 1 : 0;
}

/** Agrupa platos por categoría respetando el orden del negocio → [[categoria, platos[]], …]. */
export const agruparPorCategoria = (platos) => {
  const mapa = new Map();
  for (const p of platos) {
    const k = p.cat_nombre || SIN_CATEGORIA;
    mapa.set(k, [...(mapa.get(k) ?? []), p]);
  }
  return ordenarCategorias([...mapa.keys()]).map((k) => [k, ordenarPlatosDeCategoria(k, mapa.get(k))]);
};

/** Estado de stock de un plato. */
export const estaOculto = (p) => p.plat_activo === false;
export const estaAgotado = (p) => !p.disponible || num(p.stock) <= 0;
export const stockBajo = (p) => !estaAgotado(p) && num(p.stock) <= STOCK_BAJO;

/** «Nuevo»: creado hace menos de 5 días (si la API trae la fecha) o con la etiqueta «Nuevo». */
export const esNuevo = (p) => {
  const creado = p.plat_created_at ?? p.created_at;
  if (creado) return Date.now() - new Date(creado).getTime() < 5 * 86400000;
  return /^nuevo$/i.test(String(p.plat_tag ?? '').trim());
};

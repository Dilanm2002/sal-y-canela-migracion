import { num, sinAcentos } from '../../utils/format';

/** Pestañas fijas de la carta (04 §6.1). */
export const DESTACADOS = 'Destacados';
export const TODOS = 'Todos';
/** Un plato es «Nuevo» durante sus primeros 5 días (vista-menu.js del estático). */
const DIAS_NUEVO = 5;

/** Texto sin acentos y en minúsculas, para buscar como el estático. */
export { sinAcentos };

/**
 * Plato de GET /platos (03 §17.4, snake_case) → forma de la interfaz.
 * Acepta también camelCase (05 §3.1) por compatibilidad.
 */
/** Solo letras y números, sin tildes: para comparar textos («Café Americano» = «cafe americano»). */
const plano = (t) => sinAcentos(String(t ?? '').toLowerCase()).replace(/[^a-z0-9]+/g, '');

/**
 * Descripción que aporta algo: vacía si solo repite el nombre («Ponche Suizo» → «Ponche Suizo»,
 * «Americano» → «Cafe Americano»). Así la tarjeta no muestra dos veces lo mismo.
 */
export function resumenPlato(nombre, descripcion) {
  const d = String(descripcion ?? '').trim();
  const pd = plano(d), pn = plano(nombre);
  if (!pd || pd === pn || pn.includes(pd) || (pd.includes(pn) && pd.length - pn.length <= 8)) return '';
  return d;
}

export function normalizarPlato(p) {
  const stock = num(p.stock ?? p.prod_stock);
  const disponible = p.disponible ?? p.prod_disponible ?? true;
  const creado = p.plat_created_at ?? p.createdAt ?? null;
  return {
    id: p.plat_id ?? p.id,
    nombre: p.plat_nombre ?? p.nombre ?? '',
    categoria: p.cat_nombre ?? p.categoria ?? 'Sin categoría',
    color: p.cat_color ?? null,
    descripcion: p.plat_descripcion ?? p.descripcion ?? '',
    resumen: resumenPlato(p.plat_nombre ?? p.nombre, p.plat_descripcion ?? p.descripcion),
    precio: num(p.plat_precio ?? p.precio),
    imagen: p.plat_imagen ?? p.imagen ?? null,
    tag: p.plat_tag ?? p.tag ?? '',
    destacado: !!(p.plat_destacado ?? p.destacado),
    permiteExcluir: !!(p.plat_permite_excluir ?? p.permiteExcluir),
    stock,
    disponible: !!disponible,
    agotado: !disponible || stock <= 0,
    nuevo: !!creado && Date.now() - new Date(creado).getTime() < DIAS_NUEVO * 86400000,
    ingredientes: (p.ingredientes ?? [])
      .map((i) => ({ id: i.ing_id ?? i.id, nombre: i.ing_nombre ?? i.nombre, descuento: Number(i.pi_descuento ?? i.descuento ?? 0) || 0 }))
      .filter((i) => i.id && i.nombre),
    grupos: (p.grupos_opciones ?? p.gruposOpciones ?? [])
      .map((g) => ({
        id: g.grupo_id ?? g.id,
        nombre: g.grupo_nombre ?? g.nombre,
        opciones: (g.opciones ?? []).map((o) => ({ id: o.opcion_id ?? o.id, nombre: o.opcion_nombre ?? o.nombre })).filter((o) => o.nombre),
      }))
      .filter((g) => g.nombre && g.opciones.length),
  };
}

/** ¿Hay que elegir algo antes de agregarlo? (ingredientes excluibles o grupos de opciones) */
export const necesitaPersonalizar = (p) => (p.permiteExcluir && p.ingredientes.length > 0) || p.grupos.length > 0;

/** Precio con dos decimales, sin símbolo (la tarjeta pone «$» y «USD»). */
export const precioTxt = (n) => num(n).toFixed(2);

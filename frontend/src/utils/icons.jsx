import {
  Beef, CakeSlice, Coffee, Croissant, CupSoda, IceCreamCone, Salad, Sandwich, Soup, Sunrise, Utensils, UtensilsCrossed,
} from 'lucide-react';

/** Íconos permitidos para categorías de la carta (reconocer en vez de recordar). */
export const CATEGORY_ICONS = {
  coffee: Coffee,
  soup: Soup,
  salad: Salad,
  'cake-slice': CakeSlice,
  'cup-soda': CupSoda,
  beef: Beef,
  sandwich: Sandwich,
  utensils: Utensils,
  'ice-cream-cone': IceCreamCone,
  croissant: Croissant,
  sunrise: Sunrise,
  'utensils-crossed': UtensilsCrossed,
};

/** Ícono sugerido por nombre de categoría real de la BD (sin acentos, en minúsculas). */
const POR_NOMBRE = [
  [/desayuno/, 'sunrise'],
  [/almuerzo|sopa/, 'soup'],
  [/entrada|ensalada/, 'salad'],
  [/postre|torta|dulce/, 'cake-slice'],
  [/bocadito|sanduche|sandwich/, 'sandwich'],
  [/caliente|cafe/, 'coffee'],
  [/fria|jugo|bebida/, 'cup-soda'],
  [/fuerte|carne|parrilla/, 'beef'],
  [/helado/, 'ice-cream-cone'],
  [/pan|panaderia/, 'croissant'],
];

export const iconoDeCategoria = (nombre = '') => {
  const n = String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return POR_NOMBRE.find(([re]) => re.test(n))?.[1] ?? 'utensils';
};

/** <CategoryIcon name="soup" /> o <CategoryIcon categoria="Almuerzos" /> */
export const CategoryIcon = ({ name, categoria, size = 20, ...rest }) => {
  const Icon = CATEGORY_ICONS[name ?? iconoDeCategoria(categoria)] ?? Utensils;
  return <Icon size={size} aria-hidden="true" {...rest} />;
};

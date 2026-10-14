import { CupSoda, Salad, Soup, UtensilsCrossed } from 'lucide-react';

/** Campos del menú (_MD_CAMPOS, 05 §11). `col` = prefijo de las columnas de menu_dia. */
export const CAMPOS_MENU = [
  { key: 'sopa', col: 'sopa', label: 'Sopa', icon: Soup, placeholder: 'Ej. Sopa de verduras' },
  { key: 'platoFuerte', col: 'plato_fuerte', label: 'Plato fuerte', icon: UtensilsCrossed, placeholder: 'Ej. Seco de pollo', soloAlmuerzos: true },
  { key: 'ensalada', col: 'ensalada', label: 'Ensalada', icon: Salad, placeholder: 'Ej. Ensalada mixta' },
  { key: 'jugo', col: 'jugo', label: 'Jugo', icon: CupSoda, placeholder: 'Ej. Jugo de maracuyá' },
];

/** Nombre a mostrar: `<campo>_nombre` (COALESCE en la API) → `_texto`. */
export const valorMenu = (fila, col) => fila?.[`${col}_nombre`] ?? fila?.[`mendia_${col}_texto`] ?? '';

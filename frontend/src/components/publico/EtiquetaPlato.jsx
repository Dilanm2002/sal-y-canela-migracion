import { Carrot, ChefHat, Coffee, Flame, Heart, House, Leaf, Salad, Snowflake, Sparkles, Sprout, Star, UtensilsCrossed, Wheat } from 'lucide-react';

/**
 * Etiqueta del plato («☕ Caliente», «🧊 Frío», «❤️ Favorito»…). En la base se guarda con emoji (así la
 * elige el panel); al mostrarla se cambia el emoji por un ícono SVG del mismo sistema que el resto de
 * la interfaz, con su color.
 */
const ICONOS = {
  popular: [Flame, '#B4320F'],
  especial: [Star, '#A16207'],
  favorito: [Heart, '#BE123C'],
  tradicional: [Leaf, '#3F6212'],
  casero: [House, '#8A4A1F'],
  saludable: [Sprout, '#15803D'],
  clasico: [ChefHat, '#6B3A1F'],
  nuevo: [Sparkles, '#7E22CE'],
  picante: [Flame, '#C2410C'],
  ligero: [Salad, '#4D7C0F'],
  artesanal: [Wheat, '#92400E'],
  'sin carne': [Carrot, '#C2410C'],
  caliente: [Coffee, '#7C2D12'],
  frio: [Snowflake, '#0369A1'],
  completo: [UtensilsCrossed, '#A16207'],
};

/** «🧊 Frío» → { texto: 'Frío', Icono, color } (sin ícono si la etiqueta no es de la lista). */
export function etiquetaDe(tag) {
  const texto = String(tag ?? '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
  if (!texto) return null;
  const clave = texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const [Icono, color] = ICONOS[clave] ?? [null, null];
  return { texto, Icono, color };
}

export default function EtiquetaPlato({ tag, className = '' }) {
  const e = etiquetaDe(tag);
  if (!e) return null;
  return (
    <span className={`plato-etq ${className}`} style={e.color ? { '--etq-c': e.color } : undefined}>
      {e.Icono && <e.Icono size={14} strokeWidth={2.2} aria-hidden="true" />}
      {e.texto}
    </span>
  );
}

/**
 * Multa por seudónimo: el mesero debe escribir el nombre del cliente, no «Señora» o «Señora lentes».
 * La regla es conservadora porque cuesta dinero a una persona: solo es seudónimo si TODAS las palabras
 * son tratos o descripciones. Con cualquier palabra que pueda ser un nombre no lo es («Señora María»,
 * «Don Luis», «Doctor Pérez»). Por eso no se listan colores que también son apellidos o nombres
 * (Moreno, Blanco, Rubio, Negro, Rosa, Clara). Lo que no se detecte se puede registrar a mano en
 * RRHH › Descuentos, y una multa equivocada se puede quitar desde ahí.
 */
export const MULTA_SEUDONIMO = 0.25;

const TRATOS = [
  'señor', 'señora', 'señorita', 'senor', 'senora', 'senorita', 'sr', 'sra', 'srta', 'don', 'doña', 'joven', 'jovencito', 'jovencita',
  'caballero', 'dama', 'amigo', 'amiga', 'vecino', 'vecina', 'mami', 'papi', 'mijo', 'mija', 'niño', 'niña', 'chico', 'chica',
  'muchacho', 'muchacha', 'abuelito', 'abuelita', 'licenciado', 'licenciada', 'lic', 'ingeniero', 'ingeniera', 'ing', 'doctor', 'doctora',
  'dr', 'dra', 'profe', 'profesor', 'profesora', 'jefe', 'jefa', 'cliente', 'clienta', 'persona', 'hombre', 'mujer', 'pareja', 'familia',
];
const DESCRIPCIONES = [
  'lentes', 'gafas', 'gorra', 'gorro', 'sombrero', 'camisa', 'camiseta', 'blusa', 'chompa', 'saco', 'terno', 'vestido', 'mochila', 'cartera',
  'barba', 'bigote', 'canas', 'cabello', 'pelo', 'calvo', 'calva', 'gordo', 'gorda', 'flaco', 'flaca', 'alto', 'alta', 'bajo', 'baja', 'bajito',
  'bajita', 'viejo', 'vieja', 'mayor', 'embarazada', 'rojo', 'roja', 'azul', 'verde', 'amarillo', 'amarilla', 'mesa',
];
const CONECTORES = ['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'que', 'tal', 'ese', 'esa', 'aquel', 'aquella', 'esta', 'este'];

const SIN_NOMBRE = new Set([...TRATOS, ...DESCRIPCIONES, ...CONECTORES]);

/** Minúsculas y sin tildes, pero conserva la ñ: «Niña» es un trato y «Nina» un nombre. */
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/ñ/g, 'ñ').replace(/\p{Diacritic}/gu, '');

/** ¿El nombre escrito es un seudónimo (ninguna de sus palabras puede ser un nombre)? */
export function esSeudonimo(nombre: string | null | undefined): boolean {
  const palabras = normalizar(String(nombre ?? '')).split(/[^\p{L}]+/u).filter(Boolean);
  return palabras.length > 0 && palabras.every((p) => SIN_NOMBRE.has(p));
}

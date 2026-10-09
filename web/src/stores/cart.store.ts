import { create } from 'zustand';

export interface ItemCarrito {
  platId: string;
  nombre: string;
  precio: number;
  cantidad: number;
  exclusiones: string[]; // ing_id[]
  imagen?: string;
}

interface CartState {
  items: ItemCarrito[];
  abierto: boolean;
  agregar: (item: Omit<ItemCarrito, 'cantidad'>, cantidad?: number) => void;
  quitar: (platId: string, exclusiones: string[]) => void;
  cambiarCantidad: (platId: string, exclusiones: string[], cantidad: number) => void;
  vaciar: () => void;
  abrir: () => void;
  cerrar: () => void;
}

/** Misma idea que logica-carrito.js: una línea distinta por combinación de plat_id + exclusiones (no se fusionan "con arroz" y "sin arroz" del mismo plato). */
const claveLinea = (platId: string, exclusiones: string[]) => `${platId}::${[...exclusiones].sort().join(',')}`;

export const useCart = create<CartState>((set, get) => ({
  items: [],
  abierto: false,

  agregar(item, cantidad = 1) {
    const clave = claveLinea(item.platId, item.exclusiones);
    const existente = get().items.find((i) => claveLinea(i.platId, i.exclusiones) === clave);
    if (existente) {
      set({ items: get().items.map((i) => (claveLinea(i.platId, i.exclusiones) === clave ? { ...i, cantidad: i.cantidad + cantidad } : i)) });
    } else {
      set({ items: [...get().items, { ...item, cantidad }] });
    }
  },

  quitar(platId, exclusiones) {
    const clave = claveLinea(platId, exclusiones);
    set({ items: get().items.filter((i) => claveLinea(i.platId, i.exclusiones) !== clave) });
  },

  cambiarCantidad(platId, exclusiones, cantidad) {
    if (cantidad <= 0) { get().quitar(platId, exclusiones); return; }
    const clave = claveLinea(platId, exclusiones);
    set({ items: get().items.map((i) => (claveLinea(i.platId, i.exclusiones) === clave ? { ...i, cantidad } : i)) });
  },

  vaciar() { set({ items: [] }); },
  abrir() { set({ abierto: true }); },
  cerrar() { set({ abierto: false }); },
}));

export const totalCarrito = (items: ItemCarrito[]) => Math.round(items.reduce((s, i) => s + i.precio * i.cantidad, 0) * 100) / 100;

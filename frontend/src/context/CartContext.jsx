import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { calcularPrecioConExclusiones, lineIdDe, lineKey } from '../utils/reglas-pedido';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const CartCtx = createContext(null);

/**
 * Carrito «Mi Orden». Se guarda en sessionStorage, igual que la sesión: cada pestaña tiene su propia
 * orden (una pestaña nueva —otro cliente, otro mesero— empieza vacía) y sobrevive a recargar la página.
 * Se vacía al cerrar sesión o al entrar con otra cuenta; si un invitado inicia sesión, conserva su orden.
 * Claves salycanela_orden + salycanela_last_updated.
 *
 * item: { lineId, id: plat_id, nombre, categoria, precioBase, precio, imagen, cantidad,
 *         exclusiones: [{ id, nombre }], paraLlevar, opcionesElegidas: [{ grupoId, grupoNombre, opcionId, opcionNombre }] }
 */
const KEY = 'salycanela_orden';
const KEY_UPDATED = 'salycanela_last_updated';

// Versiones anteriores la guardaban en localStorage (compartida entre pestañas): se descarta
try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_UPDATED); } catch { /* sin almacenamiento */ }

const leer = () => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((i) => i && i.id && i.cantidad > 0) : [];
  } catch {
    return [];
  }
};
const guardar = (items) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(items));
    sessionStorage.setItem(KEY_UPDATED, new Date().toISOString());
  } catch { /* sin almacenamiento (modo privado) */ }
};

/**
 * Normaliza un plato de la API (03 §17.4, snake_case) o un objeto ya en camelCase a lo que
 * necesita el carrito: { id, nombre, precio, categoria, imagen }.
 */
export const platoParaCarrito = (p) => ({
  id: p.id ?? p.plat_id,
  nombre: p.nombre ?? p.plat_nombre,
  precio: Number(p.precio ?? p.plat_precio ?? 0),
  categoria: p.categoria ?? p.cat_nombre ?? null,
  imagen: p.imagen ?? p.plat_imagen ?? null,
});

/** Mapea las líneas del carrito al DTO de POST /pedidos (03 §17.3, 02 §20.5). */
export const itemsParaPedido = (items) =>
  items.map((i) => ({
    plat_id: i.id,
    cantidad: i.cantidad,
    para_llevar: !!i.paraLlevar,
    exclusiones: (i.exclusiones ?? []).map((e) => e.id).filter(Boolean),
    opciones: (i.opcionesElegidas ?? []).map((o) => ({ grupo_id: o.grupoId, grupo_nombre: o.grupoNombre, opcion_id: o.opcionId, opcion_nombre: o.opcionNombre })),
  }));

const leerActualizado = () => {
  try {
    const v = sessionStorage.getItem(KEY_UPDATED);
    return v ? new Date(v) : null;
  } catch {
    return null;
  }
};

export function CartProvider({ children }) {
  const [items, setItemsState] = useState(leer);
  const [actualizado, setActualizado] = useState(leerActualizado); // «Actualizado: …» del pie del carrito
  const [abierto, setAbierto] = useState(false);
  const toast = useToast();
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const setItems = useCallback((fn) => {
    setItemsState((prev) => {
      const next = typeof fn === 'function' ? fn(prev) : fn;
      guardar(next);
      return next;
    });
    setActualizado(new Date());
  }, []);

  /**
   * Agrega una unidad. Mismo plato + mismas exclusiones/opciones/para llevar = misma línea (+1);
   * si algo difiere, línea nueva. El precio aplica la regla del segundo (almuerzo sin sopa −$0.50).
   */
  const agregar = useCallback((plato, exclusiones = [], paraLlevar = false, opcionesElegidas = []) => {
    const p = platoParaCarrito(plato);
    const key = lineKey(exclusiones, paraLlevar, opcionesElegidas);
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.id === p.id && lineKey(i.exclusiones, i.paraLlevar, i.opcionesElegidas) === key);
      if (idx >= 0) return prev.map((i, k) => (k === idx ? { ...i, cantidad: i.cantidad + 1 } : i));
      return [...prev, {
        lineId: lineIdDe(p.id, exclusiones, paraLlevar, opcionesElegidas),
        id: p.id,
        nombre: p.nombre,
        categoria: p.categoria,
        precioBase: p.precio,
        precio: calcularPrecioConExclusiones(p, exclusiones),
        imagen: p.imagen,
        cantidad: 1,
        exclusiones,
        paraLlevar: !!paraLlevar,
        opcionesElegidas,
      }];
    });
    toast(`Agregaste "${p.nombre}" a tu orden`, 'success', { duration: 2500 });
  }, [setItems, toast]);

  /** n <= 0 elimina la línea. */
  const cambiarCantidad = useCallback((lineId, n) => {
    setItems((prev) => (n <= 0 ? prev.filter((i) => i.lineId !== lineId) : prev.map((i) => (i.lineId === lineId ? { ...i, cantidad: Math.min(99, n) } : i))));
  }, [setItems]);

  /** Quita la línea con un toast «Deshacer» (patrón de FavoritesContext de DescubreEC). */
  const eliminar = useCallback((lineId) => {
    const pos = itemsRef.current.findIndex((i) => i.lineId === lineId);
    const linea = itemsRef.current[pos];
    if (!linea) return;
    setItems((prev) => prev.filter((i) => i.lineId !== lineId));
    toast(`Quitaste "${linea.nombre}" de tu orden`, 'info', {
      action: {
        label: 'Deshacer',
        onClick: () => setItems((prev) => (prev.some((i) => i.lineId === linea.lineId) ? prev : [...prev.slice(0, pos), linea, ...prev.slice(pos)])),
      },
    });
  }, [setItems, toast]);

  /** Marca una línea como para llevar (recalcula su lineId; si ya existe esa variante, las fusiona). */
  const cambiarParaLlevar = useCallback((lineId, paraLlevar) => {
    setItems((prev) => {
      const linea = prev.find((i) => i.lineId === lineId);
      if (!linea) return prev;
      const nuevoId = lineIdDe(linea.id, linea.exclusiones, paraLlevar, linea.opcionesElegidas);
      const existente = prev.find((i) => i.lineId === nuevoId && i !== linea);
      if (existente) return prev.filter((i) => i !== linea).map((i) => (i === existente ? { ...i, cantidad: i.cantidad + linea.cantidad } : i));
      return prev.map((i) => (i === linea ? { ...i, paraLlevar: !!paraLlevar, lineId: nuevoId } : i));
    });
  }, [setItems]);

  const vaciar = useCallback(() => setItems([]), [setItems]);

  // La orden es de quien la armó: al cerrar sesión o cambiar de cuenta se vacía.
  // (Invitado → inicia sesión: se conserva, para que pueda enviar lo que eligió.)
  const { user } = useAuth();
  const usuarioAnterior = useRef(user?.id ?? null);
  useEffect(() => {
    const actual = user?.id ?? null;
    if (usuarioAnterior.current && usuarioAnterior.current !== actual) setItems([]);
    usuarioAnterior.current = actual;
  }, [user?.id, setItems]);

  const value = useMemo(() => ({
    items,
    count: items.reduce((s, i) => s + i.cantidad, 0),
    total: Math.round(items.reduce((s, i) => s + i.precio * i.cantidad, 0) * 100) / 100,
    actualizado,
    abierto,
    abrir: () => setAbierto(true),
    cerrar: () => setAbierto(false),
    agregar,
    cambiarCantidad,
    eliminar,
    cambiarParaLlevar,
    vaciar,
  }), [items, actualizado, abierto, agregar, cambiarCantidad, eliminar, cambiarParaLlevar, vaciar]);

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export const useCart = () => useContext(CartCtx);

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Catalogo, tokenStore } from '../api/client';
import { calcularPrecioConExclusiones, lineIdDe, lineKey, recargoParaLlevar } from '../utils/reglas-pedido';
import { useCanal } from './RealtimeContext';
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

/**
 * Copia de la orden de un VISITANTE (sin sesión) en localStorage, por unas horas: si para iniciar
 * sesión se abre otra pestaña, o el celular cierra la pestaña al cambiar de app, la orden no se pierde.
 * Las órdenes con sesión (clientes y personal) siguen siendo solo de su pestaña.
 */
const KEY_INVITADO = 'salycanela_orden_invitado';
const INVITADO_MS = 3 * 60 * 60_000;
const validos = (v) => (Array.isArray(v) ? v.filter((i) => i && i.id && i.cantidad > 0) : []);
const leerInvitado = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY_INVITADO) ?? 'null');
    return v && Date.now() - v.t < INVITADO_MS ? validos(v.items) : [];
  } catch {
    return [];
  }
};
const borrarInvitado = () => { try { localStorage.removeItem(KEY_INVITADO); } catch { /* sin almacenamiento */ } };

let vinoDeCopia = false; // la orden de esta pestaña salió de la copia del visitante
const leer = () => {
  try {
    const v = validos(JSON.parse(sessionStorage.getItem(KEY) ?? '[]'));
    if (v.length) return v;
    const copia = leerInvitado();
    vinoDeCopia = copia.length > 0;
    return copia;
  } catch {
    return [];
  }
};
const guardar = (items) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(items));
    sessionStorage.setItem(KEY_UPDATED, new Date().toISOString());
    if (tokenStore.get()) return;
    if (items.length) localStorage.setItem(KEY_INVITADO, JSON.stringify({ items, t: Date.now() }));
    else borrarInvitado();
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
  // Unidades disponibles (null = desconocido: el servidor valida igual al enviar)
  stock: p.stock == null ? null : Number(p.stock),
});

/** Unidades de un plato ya en la orden, sumando todas sus variantes (sin sopa, para llevar, opciones…). */
/** El stock exacto solo lo ve el personal (Mesero/Caja); el cliente final solo sabe si hay o no. */
export const verStock = () => /^\/(mesero|caja)/.test(window.location.pathname);

const unidadesDe = (items, platId, excepto) => items.reduce((s, i) => s + (i.id === platId && i.lineId !== excepto ? i.cantidad : 0), 0);

/**
 * Precio unitario de una línea del carrito: `precio` (con la regla de la sopa) + $0.25 de envase si es un
 * almuerzo para llevar (la línea o todo el pedido). El servidor cobra lo mismo.
 */
export const precioDe = (i, pedidoParaLlevar = false) =>
  Math.round((i.precio + recargoParaLlevar(i.categoria, !!i.paraLlevar || pedidoParaLlevar)) * 100) / 100;
export const totalDe = (items, pedidoParaLlevar = false) =>
  Math.round(items.reduce((s, i) => s + precioDe(i, pedidoParaLlevar) * i.cantidad, 0) * 100) / 100;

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
  // Stock actual por plato (id → unidades). Prevalece sobre el que se guardó al agregar la línea.
  const [stockReal, setStockReal] = useState({});
  const stockRef = useRef(stockReal);
  stockRef.current = stockReal;
  const recargarStock = useCallback(() => {
    Catalogo.platos()
      .then((ps) => setStockReal(Object.fromEntries((ps ?? []).map((p) => [p.plat_id, p.disponible === false ? 0 : Number(p.stock ?? 0)]))))
      .catch(() => {});
  }, []);
  useEffect(() => { if (abierto || items.length) recargarStock(); }, [abierto, recargarStock]); // eslint-disable-line react-hooks/exhaustive-deps
  useCanal('stock:changed', () => recargarStock());
  /** Stock de un plato: el real si se conoce; si no, el guardado en la línea; null = desconocido. */
  const stockDe = (platId, linea) => (platId in stockRef.current ? stockRef.current[platId] : linea?.stock ?? null);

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
    // No se puede pedir más de lo que hay (sumando las variantes del mismo plato)
    const st = p.id in stockRef.current ? stockRef.current[p.id] : p.stock;
    if (st != null && unidadesDe(itemsRef.current, p.id) + 1 > st) {
      toast(st <= 0 ? `"${p.nombre}" está agotado` : verStock() ? `Solo ${st === 1 ? 'queda 1' : `quedan ${st}`} de "${p.nombre}" y ya están en tu orden` : `Ya no hay más unidades disponibles de "${p.nombre}"`, 'warning');
      return false;
    }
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
        stock: p.stock,
        exclusiones,
        paraLlevar: !!paraLlevar,
        opcionesElegidas,
      }];
    });
    // En las pantallas del personal se agrega y listo (la orden ya lo muestra): sin confirmación
    if (!/^\/(mesero|caja)/.test(window.location.pathname)) toast(`Agregaste "${p.nombre}" a tu orden`, 'success', { duration: 2500 });
    return true;
  }, [setItems, toast]);

  /** Máximo de unidades que puede tener una línea según el stock del plato (99 si no se conoce). */
  const maxDeLinea = useCallback((lineId) => {
    const linea = itemsRef.current.find((i) => i.lineId === lineId);
    const st = linea ? stockDe(linea.id, linea) : null;
    if (st == null) return 99;
    return Math.max(1, Math.min(99, st - unidadesDe(itemsRef.current, linea.id, lineId)));
  }, [stockReal]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Platos de la orden que piden más de lo que hay: [{ id, nombre, pedidas, stock }]. */
  const excedidos = useMemo(() => {
    const vistos = new Map();
    for (const i of items) {
      const st = i.id in stockReal ? stockReal[i.id] : i.stock ?? null;
      if (st == null) continue;
      const v = vistos.get(i.id) ?? { id: i.id, nombre: i.nombre, pedidas: 0, stock: st };
      v.pedidas += i.cantidad;
      vistos.set(i.id, v);
    }
    return [...vistos.values()].filter((v) => v.pedidas > v.stock);
  }, [items, stockReal]);

  /** n <= 0 elimina la línea. */
  const cambiarCantidad = useCallback((lineId, n) => {
    const linea = itemsRef.current.find((i) => i.lineId === lineId);
    const st = linea ? stockDe(linea.id, linea) : null;
    if (linea && st != null && n > linea.cantidad && unidadesDe(itemsRef.current, linea.id, lineId) + n > st) {
      toast(verStock() ? `Solo ${st === 1 ? 'queda 1' : `quedan ${st}`} de "${linea.nombre}"` : `Ya no hay más unidades disponibles de "${linea.nombre}"`, 'warning');
      return;
    }
    setItems((prev) => (n <= 0 ? prev.filter((i) => i.lineId !== lineId) : prev.map((i) => (i.lineId === lineId ? { ...i, cantidad: Math.min(99, n) } : i))));
  }, [setItems, toast]);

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
    else if (!usuarioAnterior.current && actual) {
      if (user?.rolActivo === 'usuario') {
        // Cliente que inició sesión: si esta pestaña no tenía la orden (se armó en otra), la recupera
        const copia = leerInvitado();
        if (copia.length) setItems((prev) => (prev.length ? prev : copia));
      } else if (vinoDeCopia) {
        // Personal en una tablet compartida: no hereda la orden de un visitante de otra pestaña
        setItems([]);
      }
      vinoDeCopia = false;
      borrarInvitado();
    }
    usuarioAnterior.current = actual;
  }, [user?.id, setItems]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    items,
    count: items.reduce((s, i) => s + i.cantidad, 0),
    total: totalDe(items),
    actualizado,
    abierto,
    abrir: () => setAbierto(true),
    cerrar: () => setAbierto(false),
    agregar,
    cambiarCantidad,
    maxDeLinea,
    excedidos,
    eliminar,
    cambiarParaLlevar,
    vaciar,
  }), [items, actualizado, abierto, agregar, cambiarCantidad, maxDeLinea, excedidos, eliminar, cambiarParaLlevar, vaciar]);

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export const useCart = () => useContext(CartCtx);

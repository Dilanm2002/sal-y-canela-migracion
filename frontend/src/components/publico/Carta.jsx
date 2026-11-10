import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SearchX, Star } from 'lucide-react';
import { Catalogo } from '../../api/client';
import { useCanal } from '../../context/RealtimeContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { CardSkeleton, EmptyState, ErrorState, useAsync } from '../ui';
import { LIMITES } from '../../utils/validation';
import { esCategoriaInterna } from '../../utils/reglas-pedido';
import ModalPlato from '../ModalPlato';
import PlatoCard from '../PlatoCard';
import { DESTACADOS, TODOS, necesitaPersonalizar, normalizarPlato, sinAcentos } from './catalogo';
import AvisoCerrado from './AvisoCerrado';

/** Catálogo público: platos activos + categorías con su color (04 §6.1). */
export function useCatalogo() {
  const q = useAsync(async () => {
    const [platos, categorias] = await Promise.all([Catalogo.platos(), Catalogo.categorias().catch(() => [])]);
    // Las categorías internas («Extra») son solo para el personal: nunca salen en la carta pública
    return {
      platos: (platos ?? []).filter((p) => !esCategoriaInterna(p.cat_nombre)).map(normalizarPlato),
      categorias: (categorias ?? []).filter((c) => !esCategoriaInterna(c.cat_nombre)),
    };
  }, [], { clave: 'catalogo:publico' });
  // Stock y productos en vivo (el socket solo está abierto para el personal; el resto ve la carga inicial)
  useCanal('stock:changed', () => q.reload());
  useCanal('products:changed', () => q.reload());
  return q;
}

/**
 * Carta con barra de categorías, buscador y tarjetas (04 §6.1 + 02 §20.12).
 * Estado en la URL: `?q=` (lo comparte el buscador del header) y `?categoria=`.
 * - Pestañas: Destacados, Todos y una por categoría con platos, con el color de la categoría (`--cat-c`).
 * - La búsqueda ignora la categoría y compara nombre y categoría sin acentos (vista-menu.js).
 * `children` se pinta entre la barra de categorías y la carta (Inicio pone ahí el menú del día).
 * La página usa `useVistaCarta()` para saber si está en Destacados sin búsqueda (ahí va Contáctanos).
 */
export default function Carta({ filtroInicial = DESTACADOS, titulo: TituloTag = 'h2', id = 'menu', children }) {
  const { data, loading, error, reload } = useCatalogo();
  const [params, setParams] = useSearchParams();
  const { items, agregar } = useCart();
  const toast = useToast();
  const [detalle, setDetalle] = useState(null);

  const busqueda = params.get('q') ?? '';
  const filtro = params.get('categoria') ?? filtroInicial;

  const platos = useMemo(() => data?.platos ?? [], [data]);
  const colores = useMemo(() => {
    const m = {};
    (data?.categorias ?? []).forEach((c) => { if (c.cat_color) m[c.cat_nombre] = c.cat_color; });
    platos.forEach((p) => { if (p.color && !m[p.categoria]) m[p.categoria] = p.color; });
    return m;
  }, [data, platos]);
  // Orden de las categorías: el de GET /categorias; solo las que tienen platos activos
  const pestanas = useMemo(() => {
    const conPlatos = new Set(platos.map((p) => p.categoria));
    const orden = (data?.categorias ?? []).map((c) => c.cat_nombre).filter((n) => conPlatos.has(n));
    const extra = [...conPlatos].filter((n) => !orden.includes(n));
    return [DESTACADOS, TODOS, ...orden, ...extra];
  }, [data, platos]);

  const q = sinAcentos(busqueda.trim());
  const filtrados = useMemo(() => {
    if (q) return platos.filter((p) => sinAcentos(p.nombre).includes(q) || sinAcentos(p.categoria).includes(q));
    if (filtro === DESTACADOS) return platos.filter((p) => p.destacado);
    if (filtro === TODOS) return platos;
    return platos.filter((p) => p.categoria === filtro);
  }, [platos, filtro, q]);
  // Con stock primero: los agotados al final, sin cambiar el orden relativo
  const lista = useMemo(() => [...filtrados].sort((a, b) => Number(a.agotado) - Number(b.agotado)), [filtrados]);

  const titulo = q ? `Resultados para "${busqueda.trim()}"`
    : filtro === DESTACADOS ? 'Platos Destacados'
      : filtro === TODOS ? 'Nuestro Menú'
        : filtro;

  const cambiarParams = (fn) => {
    const next = new URLSearchParams(params);
    fn(next);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const elegirFiltro = (cat) => cambiarParams((n) => {
    n.delete('q');
    if (cat === filtroInicial) n.delete('categoria'); else n.set('categoria', cat);
  });
  const buscar = (v) => cambiarParams((n) => { if (v) n.set('q', v); else n.delete('q'); });

  /** Agrega respetando el stock: no deja pedir más unidades de las que hay (vista-menu.js). */
  const agregarSeguro = (p, exclusiones = [], opciones = []) => {
    if (p.agotado) return;
    const enOrden = items.filter((i) => i.id === p.id).reduce((s, i) => s + i.cantidad, 0);
    if (p.stock > 0 && enOrden >= p.stock) {
      toast(`Ya no hay más unidades disponibles de "${p.nombre}".`, 'warning');
      return;
    }
    agregar(p, exclusiones, false, opciones);
  };
  const ordenar = (p) => {
    if (p.agotado) return;
    if (necesitaPersonalizar(p)) setDetalle(p);
    else agregarSeguro(p);
  };

  return (
    <>
      <div className="filter-bar-wrap">
        <div className="filter-bar-scroll-wrap">
          {/* Región desplazable: con tabIndex se puede enfocar y mover con las flechas del teclado */}
          <div className="filter-bar" role="group" aria-label="Filtrar menú por categoría" tabIndex={0}>
            {pestanas.map((cat) => {
              const activo = !q && filtro === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`filter-btn ${activo ? 'active' : ''}`}
                  style={colores[cat] ? { '--cat-c': colores[cat] } : undefined}
                  aria-pressed={activo}
                  onClick={() => elegirFiltro(cat)}
                >
                  {cat === DESTACADOS && <Star size={14} fill="currentColor" aria-hidden="true" />} {cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {children}

      <section className="menu-section" id={id} aria-labelledby={`${id}-titulo`}>
        <div className="container">
          <div className="carta-head">
            <TituloTag className="section-title" id={`${id}-titulo`}>{titulo}</TituloTag>
            <form className="carta-search" role="search" onSubmit={(e) => e.preventDefault()}>
              <div className="input-icon">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  className="input"
                  value={busqueda}
                  onChange={(e) => buscar(e.target.value)}
                  maxLength={LIMITES.busqueda}
                  placeholder="Buscar platillo o bebida…"
                  aria-label="Buscar en la carta"
                  autoComplete="off"
                  data-shortcut-search
                />
              </div>
            </form>
          </div>
          <AvisoCerrado />

          {error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : loading && !data ? (
            <div className="grid-cards" aria-busy="true" aria-label="Cargando la carta">
              {Array.from({ length: 8 }, (_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : lista.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={q ? 'No hay platillos que coincidan' : filtro === TODOS ? 'La carta se está preparando' : filtro === DESTACADOS ? 'Aún no hay platos destacados' : 'Sin platillos en esta categoría'}
              action={(q || filtro !== TODOS) && <button type="button" className="btn btn-primary" onClick={() => elegirFiltro(TODOS)}>Ver toda la carta</button>}
            >
              {q ? 'Prueba con otro nombre o revisa la ortografía.' : 'Vuelve pronto: la carta cambia según el día.'}
            </EmptyState>
          ) : (
            <>
              <p className="carta-count" aria-live="polite">{lista.length} {lista.length === 1 ? 'platillo' : 'platillos'}</p>
              <div className="grid-cards">
                {lista.map((p, i) => <PlatoCard key={p.id} plato={p} index={i} onVer={setDetalle} onOrdenar={ordenar} nivelTitulo={TituloTag === 'h1' ? 'h2' : 'h3'} />)}
              </div>
            </>
          )}
        </div>
      </section>

      <ModalPlato plato={detalle} onClose={() => setDetalle(null)} onAgregar={agregarSeguro} />
    </>
  );
}

/** Para la página: ¿se está mostrando Destacados sin búsqueda? */
export function useVistaCarta(filtroInicial = DESTACADOS) {
  const [params] = useSearchParams();
  const busqueda = (params.get('q') ?? '').trim();
  const filtro = params.get('categoria') ?? filtroInicial;
  return { busqueda, filtro, enPortada: !busqueda && filtro === DESTACADOS };
}

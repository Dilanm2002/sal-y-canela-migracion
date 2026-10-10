import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useCart } from '../../stores/cart.store';
import { CartPanel } from './CartPanel';
import { Contacto } from './Contacto';

interface Plato {
  plat_id: string;
  cat_id: string | null;
  cat_nombre: string | null;
  plat_nombre: string;
  plat_descripcion: string | null;
  plat_precio: string;
  plat_imagen: string | null;
  plat_tag: string | null;
  plat_destacado: boolean;
  stock: number;
  disponible: boolean;
}

interface Categoria {
  cat_id: string;
  cat_nombre: string;
  cat_color: string | null;
}

const TODOS = 'Todos';
const DESTACADOS = 'Destacados';

export function Menu() {
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [filtro, setFiltro] = useState(DESTACADOS);
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const agregar = useCart((s) => s.agregar);

  useEffect(() => {
    Promise.all([api.get<Plato[]>('/platos'), api.get<Categoria[]>('/categorias')])
      .then(([p, c]) => { setPlatos(p); setCategorias(c); })
      .finally(() => setCargando(false));
  }, []);

  const colorPorCategoria = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categorias) if (c.cat_color) m[c.cat_nombre] = c.cat_color;
    return m;
  }, [categorias]);

  const pestañas = useMemo(() => [DESTACADOS, TODOS, ...categorias.map((c) => c.cat_nombre)], [categorias]);

  const filtrados = useMemo(() => {
    if (busqueda.trim()) {
      const q = busqueda.toLowerCase();
      return platos.filter((p) => p.plat_nombre.toLowerCase().includes(q));
    }
    return platos.filter((p) => {
      if (filtro === DESTACADOS) return p.plat_destacado;
      if (filtro === TODOS) return true;
      return p.cat_nombre === filtro;
    });
  }, [platos, filtro, busqueda]);

  const titulo = busqueda.trim() ? 'Resultados de búsqueda' : filtro === DESTACADOS ? 'Platos Destacados' : filtro === TODOS ? 'Nuestro Menú' : filtro;

  return (
    <div>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-corners" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="wrap">
          <h1 id="hero-title">Sabor que<em>enamora el alma</em></h1>
          <div className="hero-sep" aria-hidden="true">
            <span className="hero-sep__line" /><span className="hero-sep__gem" /><span className="hero-sep__line" />
          </div>
          <p className="hero-desc">Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad.</p>
        </div>
      </section>

      <div className="filter-bar-wrap" role="group" aria-label="Filtrar menú">
        <div className="filter-bar-scroll-wrap">
          <div className="filter-bar">
            {pestañas.map((cat) => {
              const color = colorPorCategoria[cat];
              const activa = !busqueda.trim() && filtro === cat;
              return (
                <button
                  key={cat}
                  className={`filter-btn${activa ? ' active' : ''}`}
                  data-cat={cat}
                  style={color ? ({ '--cat-c': color } as React.CSSProperties) : undefined}
                  aria-pressed={activa}
                  onClick={() => { setBusqueda(''); setFiltro(cat); }}
                >
                  {cat === DESTACADOS ? '⭐ Destacados' : cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <section className="menu-section" aria-labelledby="menu-titulo">
        <div className="wrap">
          <h2 className="section-title" id="menu-titulo">{titulo}</h2>

          {cargando ? (
            <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
          ) : filtrados.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '3rem' }}>No hay platillos que coincidan.</p>
          ) : (
            <div className="products-grid">
              {filtrados.map((p, idx) => {
                const agotado = !p.disponible || p.stock <= 0;
                const color = p.cat_nombre ? colorPorCategoria[p.cat_nombre] : undefined;
                return (
                  <article key={p.plat_id} className={`product-card${agotado ? ' product-card--agotado' : ''}`} style={{ animationDelay: `${idx * 0.05}s` }}>
                    <div className="product-card__img-wrap">
                      {p.plat_imagen
                        ? <img src={p.plat_imagen} alt={`Foto de ${p.plat_nombre}`} loading="lazy" />
                        : <span style={{ fontSize: '2.75rem', opacity: 0.55 }} aria-hidden="true">🍽️</span>}
                      {p.cat_nombre && (
                        <span className="product-card__badge" style={color ? ({ '--cat-c': color } as React.CSSProperties) : undefined}>{p.cat_nombre}</span>
                      )}
                      {agotado
                        ? <span className="stock-badge stock-badge--agotado">Agotado</span>
                        : p.stock > 0 && p.stock <= 5
                          ? <span className="stock-badge stock-badge--bajo">Quedan {p.stock}</span>
                          : null}
                    </div>
                    <div className="product-card__body">
                      <h3 className="product-card__name">{p.plat_nombre}</h3>
                      <p className="product-card__desc">{p.plat_descripcion}</p>
                      <p className="product-card__price">${Number(p.plat_precio).toFixed(2)} <small>USD</small></p>
                    </div>
                    <div className="product-card__footer">
                      <span className="product-card__tag">{p.plat_tag}</span>
                      <button
                        className="btn-add"
                        disabled={agotado}
                        onClick={() => agregar({ platId: p.plat_id, nombre: p.plat_nombre, precio: Number(p.plat_precio), exclusiones: [], imagen: p.plat_imagen ?? undefined })}
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M12 5v14M5 12h14" /></svg>
                        {agotado ? 'Agotado' : 'Ordenar'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {filtro === DESTACADOS && !busqueda.trim() && <Contacto />}

      <CartPanel />
    </div>
  );
}

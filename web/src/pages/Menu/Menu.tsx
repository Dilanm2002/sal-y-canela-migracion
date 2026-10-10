import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useCart } from '../../stores/cart.store';
import { CartPanel } from './CartPanel';

interface Plato {
  plat_id: string;
  cat_id: string | null;
  cat_nombre: string | null;
  plat_nombre: string;
  plat_descripcion: string | null;
  plat_precio: string;
  plat_imagen: string | null;
  stock: number;
  disponible: boolean;
}

interface Categoria {
  cat_id: string;
  cat_nombre: string;
}

export function Menu() {
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [filtro, setFiltro] = useState('Todos');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const agregar = useCart((s) => s.agregar);

  useEffect(() => {
    Promise.all([api.get<Plato[]>('/platos'), api.get<Categoria[]>('/categorias')])
      .then(([p, c]) => { setPlatos(p); setCategorias(c); })
      .finally(() => setCargando(false));
  }, []);

  const filtrados = useMemo(() => {
    return platos.filter((p) => {
      const pasaCategoria = filtro === 'Todos' || p.cat_nombre === filtro;
      const pasaBusqueda = !busqueda.trim() || p.plat_nombre.toLowerCase().includes(busqueda.toLowerCase());
      return pasaCategoria && pasaBusqueda;
    });
  }, [platos, filtro, busqueda]);

  return (
    <div>
      <section style={{ background: `linear-gradient(160deg, rgba(18,5,0,.92), rgba(55,20,5,.88)), var(--brown-dark)`, color: 'var(--cream)', padding: '3rem 1.5rem', textAlign: 'center' }}>
        <h1 style={{ fontFamily: "'Dancing Script', cursive", fontSize: 'clamp(2rem, 5vw, 3rem)', margin: 0 }}>
          Sabor que <span style={{ color: 'var(--cinnamon-lt)' }}>enamora el alma</span>
        </h1>
        <p style={{ opacity: 0.85, maxWidth: 480, margin: '1rem auto 0' }}>Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad.</p>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar platillo o bebida…"
          aria-label="Buscar platillo o bebida"
          style={{ marginTop: '1.5rem', width: '100%', maxWidth: 420, padding: '0.7rem 1.2rem', borderRadius: 999, border: 'none', fontSize: '0.95rem' }}
        />
      </section>

      <nav
        aria-label="Categorías"
        style={{ position: 'sticky', top: 64, zIndex: 90, background: 'var(--brown-dark)', display: 'flex', gap: '0.5rem', padding: '0.75rem 1.5rem', overflowX: 'auto' }}
      >
        {[{ cat_id: '__todos__', cat_nombre: 'Todos' }, ...categorias].map((cat) => (
          <button
            key={cat.cat_id}
            onClick={() => setFiltro(cat.cat_nombre)}
            aria-pressed={filtro === cat.cat_nombre}
            style={{
              background: filtro === cat.cat_nombre ? 'var(--cinnamon)' : 'rgba(255,255,255,.12)',
              color: '#fff', border: 'none', borderRadius: 999, padding: '0.4rem 0.9rem', fontSize: '0.82rem', whiteSpace: 'nowrap', fontWeight: 600,
            }}
          >
            {cat.cat_nombre}
          </button>
        ))}
      </nav>

      <section style={{ maxWidth: 1200, margin: '0 auto', padding: '2.5rem 1.5rem 4rem' }}>
        <h2 style={{ fontFamily: "'Dancing Script', cursive", color: 'var(--brown-dark)', fontSize: '1.5rem', borderBottom: '3px solid var(--cinnamon)', display: 'inline-block', paddingBottom: '0.4rem' }}>
          Nuestro Menú
        </h2>

        {cargando ? (
          <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
        ) : filtrados.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '3rem' }}>Sin platillos en esta categoría.</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '1.5rem', alignContent: 'start', marginTop: '1.25rem' }}>
            {filtrados.map((p) => {
              const agotado = !p.disponible || p.stock <= 0;
              return (
                <article key={p.plat_id} style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow)', overflow: 'hidden', display: 'flex', flexDirection: 'column', opacity: agotado ? 0.7 : 1 }}>
                  <div style={{ height: 180, background: `var(--cream-dk) center/cover`, backgroundImage: p.plat_imagen ? `url(${p.plat_imagen})` : undefined, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {!p.plat_imagen && <span style={{ fontSize: '2.75rem', opacity: 0.55 }} aria-hidden="true">🍽️</span>}
                    {p.cat_nombre && (
                      <span style={{ position: 'absolute', top: '0.7rem', left: '0.7rem', background: 'var(--cinnamon)', color: '#fff', fontSize: '0.68rem', fontWeight: 700, padding: '0.25rem 0.7rem', borderRadius: 999, textTransform: 'uppercase' }}>
                        {p.cat_nombre}
                      </span>
                    )}
                    {agotado && (
                      <span style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', background: '#dc2626', color: '#fff', fontSize: '0.7rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: 999 }}>Agotado</span>
                    )}
                  </div>
                  <div style={{ padding: '1rem 1.1rem 0.5rem', flex: 1 }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--brown-dark)', margin: '0 0 0.35rem' }}>{p.plat_nombre}</h3>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>{p.plat_descripcion}</p>
                    <p style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--cinnamon)', marginTop: '0.65rem' }}>
                      ${Number(p.plat_precio).toFixed(2)} <small style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>USD</small>
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0.75rem 1.1rem 1rem', borderTop: '1px solid var(--border)' }}>
                    <button
                      disabled={agotado}
                      onClick={() => agregar({ platId: p.plat_id, nombre: p.plat_nombre, precio: Number(p.plat_precio), exclusiones: [], imagen: p.plat_imagen ?? undefined })}
                      style={{ background: agotado ? 'var(--border)' : 'var(--cinnamon-lt)', color: '#fff', border: 'none', borderRadius: 999, padding: '0.5rem 1rem', fontSize: '0.85rem', fontWeight: 600 }}
                    >
                      {agotado ? 'Agotado' : '+ Ordenar'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <CartPanel />
    </div>
  );
}

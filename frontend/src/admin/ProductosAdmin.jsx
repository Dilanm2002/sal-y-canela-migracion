import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, Package, Pencil, Plus, Search, Sparkles, Star, Tag, Trash2, UtensilsCrossed } from 'lucide-react';
import { Catalogo, Platos, tokenStore } from '../api/client';

/** Último catálogo visto en esta sesión: al volver a Productos se muestra al instante y se actualiza. */
let ultimoCatalogo = null;
import { EmptyState, ErrorState, Segmented, useConfirm, useDebounce } from '../components/ui';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon } from '../utils/icons';
import { fmtMoney, num } from '../utils/format';
import { LIMITES } from '../utils/validation';
import { useAdmin } from './AdminLayout';
import CategoriaModal from './negocio/CategoriaModal';
import PlatoModal from './negocio/PlatoModal';
import { SIN_CATEGORIA, agruparPorCategoria, relevanciaPlato, colorDeCategoria, esNuevo, estaAgotado, estaOculto, ordenarCategorias, sinAcentos, stockBajo } from './negocio/comun';
import './negocio/negocio.css';
import { ResumenModulo } from './kit';

const FILTROS = [
  { value: 'todos', label: 'Todos' },
  { value: 'visibles', label: 'Visibles' },
  { value: 'ocultos', label: 'Ocultos' },
  { value: 'agotados', label: 'Agotados' },
];

/** Foto del plato; si no hay o falla, ícono de la categoría sobre crema. */
function FotoPlato({ p }) {
  const [rota, setRota] = useState(false);
  if (!p.plat_imagen || rota) {
    return <div className="sc-img-ph"><CategoryIcon categoria={p.cat_nombre} size={40} /></div>;
  }
  return <img src={p.plat_imagen} alt="" loading="lazy" decoding="async" onError={() => setRota(true)} />;
}

/** Tarjeta del catálogo con acciones superpuestas (hover, foco o toque), patrón DescubreEC. */
/**
 * Tarjeta memorizada: al abrir el editor (u otro cambio de la pantalla) no se vuelven a dibujar las
 * 100+ tarjetas — en el celular eso retrasaba medio segundo el modal. `accion(tipo, plato)` es estable.
 */
const PlatoCard = memo(function PlatoCard({ p, accion, conStockLocal }) {
  const onEdit = () => accion('editar', p);
  const onEliminar = () => accion('eliminar', p);
  const onMostrar = () => accion('mostrar', p);
  const onAjustarStock = conStockLocal ? () => accion('stock', p) : null;
  const [tapped, setTapped] = useState(false);
  const oculto = estaOculto(p);
  const agotado = estaAgotado(p);
  const nuevo = esNuevo(p) && !oculto && !agotado;
  const stock = num(p.stock);
  return (
    <article
      className={`adm-card ${oculto ? 'inactive' : ''} ${agotado && !oculto ? 'agotado' : ''} ${tapped ? 'tapped' : ''}`}
      onClick={() => setTapped((t) => !t)}
      onMouseLeave={() => setTapped(false)}
      aria-label={p.plat_nombre}
    >
      <div className="adm-card-img">
        <FotoPlato p={p} />
        <div className="adm-card-badges">
          {oculto ? (
            <span className="badge badge-dark"><EyeOff size={12} aria-hidden="true" /> Oculto</span>
          ) : agotado ? (
            <span className="badge badge-danger"><AlertTriangle size={12} aria-hidden="true" /> Agotado</span>
          ) : null}
          {p.plat_destacado && <span className="badge badge-cta"><Star size={12} fill="currentColor" aria-hidden="true" /> Destacado</span>}
        </div>
        {nuevo && (
          <div className="adm-card-badges der">
            <span className="badge badge-success"><Sparkles size={12} aria-hidden="true" /> Nuevo</span>
          </div>
        )}
      </div>
      <div className="adm-card-body">
        <h3>{p.plat_nombre}</h3>
        {p.plat_tag && !/^nuevo$/i.test(p.plat_tag.trim()) && <span className="sc-card-tag"><Tag size={11} aria-hidden="true" /> {p.plat_tag}</span>}
        <div className="adm-card-meta" style={{ marginTop: 'auto' }}>
          <span className="adm-card-price">{fmtMoney(p.plat_precio)}</span>
          <span className={`sc-stock ${stock <= 0 ? 'cero' : stockBajo(p) ? 'bajo' : ''}`}>
            {stock <= 0 ? 'Sin stock' : `Stock ${stock}`}
          </span>
        </div>
        {(p.ingredientes?.length > 0 || p.grupos_opciones?.length > 0) && (
          <div className="adm-card-meta tiny">
            {p.ingredientes?.length > 0 && <span>{p.ingredientes.length} ingrediente{p.ingredientes.length === 1 ? '' : 's'}</span>}
            {p.grupos_opciones?.length > 0 && <span>{p.grupos_opciones.length} grupo{p.grupos_opciones.length === 1 ? '' : 's'} de opciones</span>}
          </div>
        )}
      </div>
      <div className="adm-card-overlay" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="adm-ov-btn edit" onClick={onEdit}><Pencil size={16} aria-hidden="true" /> Editar</button>
        {onAjustarStock ? (
          <button type="button" className="adm-ov-btn ghost" onClick={onAjustarStock}><Package size={16} aria-hidden="true" /> Ajustar stock</button>
        ) : (
          <Link className="adm-ov-btn ghost" to={`/admin/stock?buscar=${encodeURIComponent(p.plat_nombre)}`}><Package size={16} aria-hidden="true" /> Ajustar stock</Link>
        )}
        {oculto ? (
          <button type="button" className="adm-ov-btn ghost" onClick={onMostrar}><Eye size={16} aria-hidden="true" /> Mostrar en el menú</button>
        ) : (
          <button type="button" className="adm-ov-btn del" onClick={onEliminar}><Trash2 size={16} aria-hidden="true" /> Eliminar</button>
        )}
      </div>
    </article>
  );
});

/** `onAjustarStock(plato)`: en Caja, «Ajustar stock» abre la pestaña Stock de Caja en vez del panel de administración. */
export default function ProductosAdmin({ onAjustarStock }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { refreshCounts } = useAdmin();
  const [params, setParams] = useSearchParams();
  const previo = ultimoCatalogo?.token === tokenStore.get() ? ultimoCatalogo : null;
  const [platos, setPlatos] = useState(previo?.platos ?? null);
  const [categorias, setCategorias] = useState(previo?.categorias ?? []);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [editando, setEditando] = useState(params.get('nuevo') ? 'nuevo' : null);
  const [catOpen, setCatOpen] = useState(false);
  const dq = useDebounce(q, 200);

  const cargar = useCallback(() => {
    setError(null);
    return Promise.all([Platos.list(true), Catalogo.categorias()])
      .then(([p, c]) => {
        ultimoCatalogo = { token: tokenStore.get(), platos: p ?? [], categorias: c ?? [] };
        setPlatos(p ?? []);
        setCategorias(c ?? []);
      })
      .catch(setError);
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useCanal('products:changed', () => cargar());
  useCanal('stock:changed', () => cargar());

  /** Recarga categorías y devuelve la que tiene ese nombre (para seleccionarla en el formulario). */
  const recargarCategorias = async (nombre) => {
    try {
      const c = (await Catalogo.categorias()) ?? [];
      setCategorias(c);
      return c.find((x) => sinAcentos(x.cat_nombre) === sinAcentos(nombre)) ?? null;
    } catch {
      return null;
    }
  };

  const colores = useMemo(() => Object.fromEntries(categorias.map((c) => [c.cat_nombre, c.cat_color])), [categorias]);
  const lista = useMemo(() => platos ?? [], [platos]);
  const cuenta = {
    ocultos: lista.filter(estaOculto).length,
    agotados: lista.filter((p) => !estaOculto(p) && estaAgotado(p)).length,
  };

  const filtrados = useMemo(() => {
    const t = sinAcentos(dq).trim();
    return lista.filter((p) =>
      (!cat || (p.cat_nombre || SIN_CATEGORIA) === cat) &&
      (filtro === 'todos' ||
        (filtro === 'visibles' && !estaOculto(p)) ||
        (filtro === 'ocultos' && estaOculto(p)) ||
        (filtro === 'agotados' && !estaOculto(p) && estaAgotado(p))) &&
      (!t || relevanciaPlato(p, t) > 0),
    );
  }, [lista, dq, cat, filtro]);
  // Buscando: primero lo que coincide en el nombre (su categoría arriba y el plato primero en ella);
  // lo que solo lo menciona en la descripción o los ingredientes, después
  const grupos = useMemo(() => {
    const g = agruparPorCategoria(filtrados);
    if (!sinAcentos(dq).trim()) return g;
    const rel = (p) => relevanciaPlato(p, dq);
    return g
      .map(([nombre, items]) => [nombre, [...items].sort((a, b) => rel(b) - rel(a))])
      .sort(([, a], [, b]) => rel(b[0]) - rel(a[0]));
  }, [filtrados, dq]);
  const nombresCat = useMemo(
    () => ordenarCategorias([...new Set([...categorias.map((c) => c.cat_nombre), ...lista.map((p) => p.cat_nombre || SIN_CATEGORIA)])]),
    [categorias, lista],
  );

  const cambiarVisible = async (p, activo) => {
    try {
      await Platos.update(p.plat_id, { activo });
      // La tarjeta cambia al instante y el ✓ sale ya; la carta completa se recarga por detrás
      setPlatos((ps) => (ps ?? []).map((x) => (x.plat_id === p.plat_id ? { ...x, plat_activo: activo } : x)));
      cargar();
      refreshCounts();
      toast(activo ? `«${p.plat_nombre}» vuelve a verse en el menú.` : `«${p.plat_nombre}» quedó oculto.`, 'success', {
        action: { label: 'Deshacer', onClick: () => cambiarVisible(p, !activo) },
      });
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const eliminar = async (p) => {
    const ok = await confirm({
      title: '¿Eliminar este plato?',
      message: (
        <>
          <strong>{p.plat_nombre}</strong> dejará de aparecer en el menú, en la caja y en el mesero. Se conserva en el historial de pedidos y
          queda como <strong>Oculto</strong> en el catálogo, por si quieres volver a mostrarlo.
        </>
      ),
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await Platos.remove(p.plat_id);
      // Eliminar = ocultar (baja lógica): se refleja al instante y se recarga por detrás
      setPlatos((ps) => (ps ?? []).map((x) => (x.plat_id === p.plat_id ? { ...x, plat_activo: false } : x)));
      cargar();
      refreshCounts();
      toast(`«${p.plat_nombre}» se eliminó del menú.`, 'success', { action: { label: 'Deshacer', onClick: () => cambiarVisible(p, true) } });
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  // Acciones de las tarjetas con una referencia estable (las tarjetas memorizadas no se redibujan)
  const acciones = useRef({});
  acciones.current = { editar: setEditando, eliminar: (p) => eliminar(p), mostrar: (p) => cambiarVisible(p, true), stock: (p) => onAjustarStock?.(p) };
  const accion = useCallback((tipo, p) => acciones.current[tipo]?.(p), []);

  const cerrarForm = () => {
    setEditando(null);
    if (params.get('nuevo')) setParams({}, { replace: true });
  };
  const limpiarFiltros = () => { setQ(''); setCat(''); setFiltro('todos'); };

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto={platos
              ? `${lista.length} platos · ${nombresCat.filter((n) => n !== SIN_CATEGORIA).length} categorías · ${cuenta.ocultos} ocultos · ${cuenta.agotados} agotados`
              : 'Cargando…'} />
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => setCatOpen(true)}><Tag size={18} aria-hidden="true" /> Nueva categoría</button>
          <button type="button" className="btn btn-primary" onClick={() => setEditando('nuevo')}><Plus size={18} aria-hidden="true" /> Nuevo plato</button>
        </div>
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" maxLength={LIMITES.busqueda} placeholder="Buscar por nombre, etiqueta o descripción" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar platos" data-shortcut-search />
        </div>
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoría">
          <option value="">Todas las categorías</option>
          {nombresCat.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <Segmented
          label="Estado del plato"
          value={filtro}
          onChange={setFiltro}
          options={FILTROS.map((o) => ({ ...o, label: o.value === 'ocultos' && platos ? `${o.label} (${cuenta.ocultos})` : o.value === 'agotados' && platos ? `${o.label} (${cuenta.agotados})` : o.label }))}
        />
      </div>

      <p className="adm-card-hint">Pasa el mouse sobre una tarjeta (o tócala en el celular) para ver sus acciones.</p>

      {error ? (
        <ErrorState error={error} onRetry={cargar} />
      ) : !platos ? (
        <div className="adm-card-grid" aria-busy="true">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton" style={{ height: 250, borderRadius: 16 }} />)}</div>
      ) : filtrados.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title={lista.length ? 'Ningún plato coincide con los filtros' : 'Aún no hay platos en el catálogo'}
          action={lista.length
            ? <button type="button" className="btn" onClick={limpiarFiltros}>Limpiar filtros</button>
            : <button type="button" className="btn btn-primary" onClick={() => setEditando('nuevo')}><Plus size={18} aria-hidden="true" /> Agregar el primero</button>}
        />
      ) : (
        grupos.map(([nombre, items]) => (
          <section key={nombre} className="adm-group" aria-label={`${nombre}: ${items.length} platos`}>
            <h2 className="adm-group-title cat-franja" style={{ '--cat-c': colorDeCategoria(nombre, colores[nombre]) }}>
              <CategoryIcon categoria={nombre} size={16} />
              {nombre}
              <span className="adm-group-count">{items.length}</span>
            </h2>
            <div className="adm-card-grid">
              {items.map((p) => (
                <PlatoCard key={p.plat_id} p={p} accion={accion} conStockLocal={!!onAjustarStock} />
              ))}
            </div>
          </section>
        ))
      )}

      {editando && (
        <PlatoModal
          key={editando === 'nuevo' ? 'nuevo' : editando.plat_id}
          plato={editando === 'nuevo' ? null : editando}
          platos={lista}
          categorias={categorias}
          onClose={cerrarForm}
          onCategoriaCreada={recargarCategorias}
          onSaved={() => { cerrarForm(); cargar(); refreshCounts(); }}
        />
      )}
      {catOpen && (
        <CategoriaModal
          categorias={categorias}
          onClose={() => setCatOpen(false)}
          onCreated={(_, nombre) => { setCatOpen(false); recargarCategorias(nombre); }}
        />
      )}
    </>
  );
}

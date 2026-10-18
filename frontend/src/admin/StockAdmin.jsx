import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Minus, Package, PackageX, Plus, RotateCcw, Save, Search, UtensilsCrossed } from 'lucide-react';
import { Catalogo, Platos } from '../api/client';
import { EmptyState, ErrorState, Segmented, Spinner, Switch, useDebounce } from '../components/ui';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { num } from '../utils/format';
import { STOCK_BAJO } from '../utils/negocio';
import { LIMITES, soloDigitos } from '../utils/validation';
import { useAdmin } from './AdminLayout';
import { SIN_CATEGORIA, colorDeCategoria, estaAgotado, estaOculto, ordenarCategorias, ordenarPlatosDeCategoria, sinAcentos, stockBajo } from './negocio/comun';
import './negocio/negocio.css';
import { ResumenModulo } from './kit';

const STOCK_MAX = 9999;

/** Estado mostrado de una fila: la edición pendiente o lo que vino de la API. */
const valorDe = (p, ed) => ({ stock: ed?.stock ?? String(num(p.stock)), disponible: ed?.disponible ?? !!p.disponible });
const cambio = (p, ed) => !!ed && (Number(ed.stock) !== num(p.stock) || ed.disponible !== !!p.disponible);

export default function StockAdmin() {
  const toast = useToast();
  const { refreshCounts } = useAdmin();
  const [params] = useSearchParams();
  const [platos, setPlatos] = useState(null);
  const [colores, setColores] = useState({});
  const [error, setError] = useState(null);
  const [q, setQ] = useState(params.get('buscar') ?? '');
  const [cat, setCat] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [verOcultos, setVerOcultos] = useState(false);
  /** Solo las filas editadas: así una recarga en tiempo real no borra lo que se está escribiendo. */
  const [ediciones, setEdiciones] = useState({});
  const [guardando, setGuardando] = useState({});
  const dq = useDebounce(q, 200);

  const cargar = useCallback(() => {
    setError(null);
    return Platos.list(true).then((r) => setPlatos(r ?? [])).catch(setError);
  }, []);
  useEffect(() => {
    cargar();
    Catalogo.categorias().then((c) => setColores(Object.fromEntries((c ?? []).map((x) => [x.cat_nombre, x.cat_color])))).catch(() => {});
  }, [cargar]);
  useCanal('stock:changed', () => cargar());
  useCanal('products:changed', () => cargar());

  const lista = useMemo(() => (platos ?? []).filter((p) => verOcultos || !estaOculto(p)), [platos, verOcultos]);
  const cuenta = {
    bajo: lista.filter(stockBajo).length,
    agotados: lista.filter(estaAgotado).length,
  };

  const filas = useMemo(() => {
    const t = sinAcentos(dq);
    const f = lista.filter((p) =>
      (!cat || (p.cat_nombre || SIN_CATEGORIA) === cat) &&
      (filtro === 'todos' || (filtro === 'bajo' && stockBajo(p)) || (filtro === 'agotados' && estaAgotado(p))) &&
      (!t || sinAcentos(p.plat_nombre).includes(t)),
    );
    // Primero lo urgente (agotado, bajo), luego por categoría en el orden del negocio
    const orden = ordenarCategorias([...new Set(f.map((p) => p.cat_nombre || SIN_CATEGORIA))]);
    const urg = (p) => (estaAgotado(p) ? 0 : stockBajo(p) ? 1 : 2);
    return orden
      .flatMap((c) => ordenarPlatosDeCategoria(c, f.filter((p) => (p.cat_nombre || SIN_CATEGORIA) === c)))
      .sort((a, b) => urg(a) - urg(b));
  }, [lista, dq, cat, filtro]);
  const nombresCat = useMemo(() => ordenarCategorias([...new Set(lista.map((p) => p.cat_nombre || SIN_CATEGORIA))]), [lista]);

  const editar = (p, cambios) =>
    setEdiciones((e) => {
      const actual = valorDe(p, e[p.plat_id]);
      const nuevo = { ...actual, ...cambios };
      // Regla práctica: 0 porciones → no disponible; reponer desde 0 → disponible
      if ('stock' in cambios) {
        const n = Number(nuevo.stock);
        if (n <= 0) nuevo.disponible = false;
        else if (Number(actual.stock) <= 0 && !('disponible' in cambios)) nuevo.disponible = true;
      }
      return { ...e, [p.plat_id]: nuevo };
    });
  const sumar = (p, d) => {
    const n = Math.min(STOCK_MAX, Math.max(0, Number(valorDe(p, ediciones[p.plat_id]).stock || 0) + d));
    editar(p, { stock: String(n) });
  };
  const descartar = (id) => setEdiciones((e) => { const c = { ...e }; delete c[id]; return c; });

  const guardarUno = async (p, { silencioso = false } = {}) => {
    const v = valorDe(p, ediciones[p.plat_id]);
    const stock = Number(v.stock);
    if (v.stock === '' || !Number.isInteger(stock) || stock < 0 || stock > STOCK_MAX) {
      toast(`Stock inválido para «${p.plat_nombre}»: usa un número entero entre 0 y ${STOCK_MAX}.`, 'error');
      return false;
    }
    setGuardando((g) => ({ ...g, [p.plat_id]: true }));
    try {
      await Platos.ajustarStock(p.plat_id, { stock, disponible: v.disponible });
      setPlatos((list) => list.map((x) => (x.plat_id === p.plat_id ? { ...x, stock, disponible: v.disponible } : x)));
      descartar(p.plat_id);
      if (!silencioso) toast(`Stock de «${p.plat_nombre}» actualizado.`, 'success');
      return true;
    } catch (e) {
      toast(e.message, 'error');
      return false;
    } finally {
      setGuardando((g) => { const c = { ...g }; delete c[p.plat_id]; return c; });
    }
  };

  const pendientes = (platos ?? []).filter((p) => cambio(p, ediciones[p.plat_id]));
  const guardarTodo = async () => {
    let ok = 0;
    for (const p of pendientes) if (await guardarUno(p, { silencioso: true })) ok += 1;
    if (ok) toast(`Se actualizó el stock de ${ok} plato${ok === 1 ? '' : 's'}.`, 'success');
    refreshCounts();
  };

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto={platos
              ? `${lista.length} platos · ${cuenta.bajo} con stock bajo (≤ ${STOCK_BAJO}) · ${cuenta.agotados} agotados`
              : 'Cargando…'} />
        </div>
        <Switch checked={verOcultos} onChange={setVerOcultos} label="Incluir platos ocultos" />
      </div>

      <div className="adm-toolbar">
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" maxLength={LIMITES.busqueda} placeholder="Buscar plato" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar plato" data-shortcut-search />
        </div>
        <select className="select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoría">
          <option value="">Todas las categorías</option>
          {nombresCat.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <Segmented
          label="Filtrar por nivel de stock"
          value={filtro}
          onChange={setFiltro}
          options={[
            { value: 'todos', label: 'Todos' },
            { value: 'bajo', label: `Stock bajo${platos ? ` (${cuenta.bajo})` : ''}` },
            { value: 'agotados', label: `Agotados${platos ? ` (${cuenta.agotados})` : ''}` },
          ]}
        />
      </div>

      {error ? (
        <ErrorState error={error} onRetry={cargar} />
      ) : !platos ? (
        <div className="skeleton" style={{ height: 380, borderRadius: 14 }} aria-busy="true" />
      ) : filas.length === 0 ? (
        <EmptyState
          icon={filtro === 'todos' ? UtensilsCrossed : Package}
          title={filtro === 'bajo' ? 'Ningún plato tiene stock bajo' : filtro === 'agotados' ? 'No hay platos agotados' : 'Ningún plato coincide con la búsqueda'}
          action={(q || cat || filtro !== 'todos') && <button type="button" className="btn" onClick={() => { setQ(''); setCat(''); setFiltro('todos'); }}>Limpiar filtros</button>}
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Tabla desplazable: stock de platos">
          <table className="table tabla-tarjetas stock-tabla">
            <caption className="sr-only">Stock por plato. Las filas resaltadas tienen stock bajo o están agotadas.</caption>
            <thead>
              <tr>
                <th scope="col">Plato</th>
                <th scope="col">Categoría</th>
                <th scope="col" className="num">Stock actual</th>
                <th scope="col">Nuevo stock</th>
                <th scope="col">Disponible</th>
                <th scope="col"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => {
                const ed = ediciones[p.plat_id];
                const v = valorDe(p, ed);
                const dirty = cambio(p, ed);
                const agotado = estaAgotado(p);
                const bajo = stockBajo(p);
                const nombreCat = p.cat_nombre || SIN_CATEGORIA;
                return (
                  <tr key={p.plat_id} className={`${agotado || bajo ? 'sc-fila-baja' : ''} ${dirty ? 'sc-fila-cambiada' : ''}`}>
                    <td className="tt-titulo">
                      <strong style={{ display: 'block' }}>{p.plat_nombre}</strong>
                      <span className="row" style={{ gap: 4, marginTop: 3 }}>
                        {agotado && <span className="badge badge-danger"><PackageX size={12} aria-hidden="true" /> Agotado</span>}
                        {bajo && <span className="badge badge-warning"><AlertTriangle size={12} aria-hidden="true" /> Stock bajo</span>}
                        {estaOculto(p) && <span className="badge badge-dark">Oculto</span>}
                      </span>
                    </td>
                    <td className="nowrap stock-cat" data-label="Categoría">
                      <span className="sc-cat-dot" style={{ '--cat-c': colorDeCategoria(nombreCat, colores[nombreCat]) }} aria-hidden="true" />
                      {nombreCat}
                    </td>
                    <td className="num" data-label="Stock actual"><strong>{num(p.stock)}</strong></td>
                    <td className="stock-nuevo" data-label="Nuevo stock">
                      <div className="sc-stock-ctrl" role="group" aria-label={`Nuevo stock de ${p.plat_nombre}`}>
                        <button type="button" className="icon-btn" onClick={() => sumar(p, -1)} disabled={Number(v.stock) <= 0} aria-label={`Quitar 1 a ${p.plat_nombre}`}>
                          <Minus size={16} aria-hidden="true" />
                        </button>
                        <input
                          className="input"
                          inputMode="numeric"
                          value={v.stock}
                          onChange={(e) => editar(p, { stock: soloDigitos(e.target.value).slice(0, 4) })}
                          onKeyDown={(e) => { if (e.key === 'Enter') guardarUno(p).then((ok) => ok && refreshCounts()); }}
                          aria-label={`Stock de ${p.plat_nombre}`}
                        />
                        <button type="button" className="icon-btn" onClick={() => sumar(p, 1)} aria-label={`Sumar 1 a ${p.plat_nombre}`}>
                          <Plus size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost stock-rapido" onClick={() => sumar(p, 5)} aria-label={`Sumar 5 a ${p.plat_nombre}`}>+5</button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => sumar(p, 10)} aria-label={`Sumar 10 a ${p.plat_nombre}`}>+10</button>
                      </div>
                    </td>
                    <td data-label="Disponible">
                      <Switch checked={v.disponible} onChange={(val) => editar(p, { disponible: val })} ariaLabel={`${p.plat_nombre} disponible`} label={v.disponible ? 'Sí' : 'No'} />
                    </td>
                    <td className="tt-acciones stock-acciones">
                      <div className="actions">
                        {dirty && (
                          <button type="button" className="icon-btn sm" onClick={() => descartar(p.plat_id)} aria-label={`Descartar cambios de ${p.plat_nombre}`} data-tip="Descartar">
                            <RotateCcw size={16} aria-hidden="true" />
                          </button>
                        )}
                        <button type="button" className="btn btn-sm btn-primary" disabled={!dirty || guardando[p.plat_id]} onClick={() => guardarUno(p).then((ok) => ok && refreshCounts())}>
                          {guardando[p.plat_id] ? <Spinner /> : <Save size={15} aria-hidden="true" />} Guardar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pendientes.length > 1 && (
        <div className="sc-sticky-save" role="status">
          <span>{pendientes.length} platos con cambios sin guardar</span>
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => setEdiciones({})}>Descartar todo</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={guardarTodo} disabled={Object.keys(guardando).length > 0}>
              <Save size={15} aria-hidden="true" /> Guardar todo
            </button>
          </div>
        </div>
      )}
    </>
  );
}

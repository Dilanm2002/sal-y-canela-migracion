/**
 * Admin › Consultas (05 §9, `vista-admin.js` L2296-2710): ventas por producto o por categoría en un rango libre.
 * Un plato de «Almuerzos» se separa en Almuerzo (completo) y Segundo (sin sopa). Precio Unit. = precio de
 * catálogo que manda el backend; Valor = lo realmente cobrado.
 */
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Download, Search,
} from 'lucide-react';
import { Reportes } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Field } from '../components/ui';
import { num, todayEc } from '../utils/format';
import { useAngosto } from './analisis/comun';
import { ResumenModulo } from './kit';
import './analisis/analisis.css';

const ORDENES = [
  ['valor-desc', 'Valor: mayor a menor'],
  ['valor-asc', 'Valor: menor a mayor'],
  ['cantidad-desc', 'Cantidad: mayor a menor'],
  ['cantidad-asc', 'Cantidad: menor a mayor'],
  ['precio-desc', 'Precio unitario: mayor a menor'],
  ['precio-asc', 'Precio unitario: menor a mayor'],
  ['nombre-asc', 'Nombre: A-Z'],
  ['nombre-desc', 'Nombre: Z-A'],
];
const d2 = (v) => `$${num(v).toFixed(2)}`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Normaliza una fila de la API: { producto, categoria, tipo, precio, cantidad, valor }. */
const aFila = (r) => ({
  producto: r.producto ?? r.plat_nombre ?? 'Producto',
  categoria: r.categoria ?? r.cat_nombre ?? 'Sin categoría',
  tipo: r.tipo === 'Almuerzo' || r.tipo === 'Segundo' ? r.tipo : null,
  precio: r.precio == null ? null : num(r.precio),
  cantidad: num(r.cantidad),
  valor: num(r.valor),
});

// ── Agregación literal (05 §9.5) ──
const keyProducto = (r) => (r.tipo ? `${r.producto}::${r.tipo}` : r.producto);
const acumular = (mapa, key, base, r) => {
  mapa[key] ??= { ...base, cantidad: 0, valor: 0 };
  mapa[key].cantidad += r.cantidad;
  mapa[key].valor += r.valor;
  return mapa[key];
};
const sumaTipo = (lista, tipo) => lista.filter((d) => d.tipo === tipo).reduce((s, d) => s + d.cantidad, 0);

function agregar(crudo, agrupar) {
  const mapa = {};
  for (const r of crudo) {
    if (agrupar === 'categoria') {
      const cat = acumular(mapa, r.categoria, { nombre: r.categoria, tipo: null, precio: null, detalle: {} }, r);
      acumular(cat.detalle, keyProducto(r), { nombre: r.producto, tipo: r.tipo, precio: r.precio }, r);
    } else {
      acumular(mapa, keyProducto(r), { nombre: r.producto, tipo: r.tipo, precio: r.precio, detalle: null }, r);
    }
  }
  return Object.values(mapa).map((f) => {
    if (!f.detalle) return f;
    const detalle = Object.values(f.detalle).sort((a, b) => b.valor - a.valor);
    return { ...f, detalle, almuerzos: sumaTipo(detalle, 'Almuerzo'), segundos: sumaTipo(detalle, 'Segundo') };
  });
}

function Tipo({ tipo }) {
  if (!tipo) return null;
  return <span className={`consultas-tipo consultas-tipo--${tipo === 'Segundo' ? 'segundo' : 'almuerzo'}`}>{tipo}</span>;
}

export default function ConsultasAdmin() {
  const toast = useToast();
  const angosto = useAngosto(767);
  // Por defecto, el día de hoy (como el estático); ver un rango más amplio es decisión del usuario
  const [desde, setDesde] = useState(() => todayEc());
  const [hasta, setHasta] = useState(() => todayEc());
  const [crudo, setCrudo] = useState([]);
  const [consultado, setConsultado] = useState({ desde: '', hasta: '' });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [agrupar, setAgrupar] = useState('producto');
  const [ordenCol, setOrdenCol] = useState('valor');
  const [ordenDir, setOrdenDir] = useState('desc');
  const [filtro, setFiltro] = useState('');
  const [expandidas, setExpandidas] = useState(() => new Set());
  const [exportando, setExportando] = useState(false);

  const buscar = useCallback(async (d, h) => {
    if (!d || !h) { toast('Elige las fechas "Desde" y "Hasta"', 'error'); return; }
    if (d > h) { toast('"Desde" no puede ser posterior a "Hasta"', 'error'); return; }
    setCargando(true);
    setError(false);
    try {
      const rows = await Reportes.consultas(d, h);
      setCrudo((Array.isArray(rows) ? rows : rows?.filas ?? []).map(aFila).filter((r) => r.producto));
      setConsultado({ desde: d, hasta: h });
    } catch (e) {
      setError(true);
      if (e?.message) toast(e.message, 'error');
    } finally {
      setCargando(false);
    }
  }, [toast]);

  // Al entrar al módulo se busca siempre (datos frescos)
  useEffect(() => { buscar(desde, hasta); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cambiarAgrupar = (a) => {
    if (a === agrupar) return;
    setAgrupar(a);
    setExpandidas(new Set()); // cambiar de agrupación cierra las categorías abiertas
  };

  const ordenarPor = (col) => {
    if (col === ordenCol) setOrdenDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setOrdenCol(col); setOrdenDir(col === 'nombre' ? 'asc' : 'desc'); }
  };

  const toggleCat = (nombre) => setExpandidas((s) => {
    const n = new Set(s);
    if (n.has(nombre)) n.delete(nombre); else n.add(nombre);
    return n;
  });

  // ── Agregado → filtro → orden → totales (05 §9.6) ──
  const filas = useMemo(() => agregar(crudo, agrupar), [crudo, agrupar]);
  const filasFiltradas = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    return q ? filas.filter((f) => `${f.nombre} ${f.tipo || ''}`.toLowerCase().includes(q)) : filas;
  }, [filas, filtro]);
  const visibles = useMemo(() => {
    const dir = ordenDir === 'asc' ? 1 : -1;
    const cmp = (col) => (a, b) => (col === 'nombre'
      ? (a.nombre.localeCompare(b.nombre, 'es') || (a.tipo || '').localeCompare(b.tipo || '')) * dir
      : ((a[col] ?? -1) - (b[col] ?? -1)) * dir);
    const colFila = agrupar === 'categoria' && ordenCol === 'precio' ? 'valor' : ordenCol;
    return filasFiltradas.slice().sort(cmp(colFila))
      .map((f) => (f.detalle ? { ...f, detalle: f.detalle.slice().sort(cmp(ordenCol)) } : f));
  }, [filasFiltradas, ordenCol, ordenDir, agrupar]);
  const totales = useMemo(() => {
    const porCat = agrupar === 'categoria';
    return {
      cantidad: filasFiltradas.reduce((s, f) => s + f.cantidad, 0),
      valor: filasFiltradas.reduce((s, f) => s + f.valor, 0),
      almuerzos: porCat ? filasFiltradas.reduce((s, f) => s + (f.almuerzos || 0), 0) : sumaTipo(filasFiltradas, 'Almuerzo'),
      segundos: porCat ? filasFiltradas.reduce((s, f) => s + (f.segundos || 0), 0) : sumaTipo(filasFiltradas, 'Segundo'),
      items: porCat ? filasFiltradas.length : new Set(filasFiltradas.map((f) => f.nombre)).size,
    };
  }, [filasFiltradas, agrupar]);

  const porCat = agrupar === 'categoria';

  // Desglose por categoría para el resumen (respeta el filtro de texto, como los totales)
  const porCategoria = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    const cats = {};
    for (const r of crudo) {
      if (q && !`${r.producto} ${r.tipo || ''} ${porCat ? r.categoria : ''}`.toLowerCase().includes(q)) continue;
      const c = (cats[r.categoria] ??= { nombre: r.categoria, valor: 0, almuerzos: 0, segundos: 0, prod: {} });
      c.valor += r.valor;
      if (r.tipo === 'Almuerzo') c.almuerzos += r.cantidad;
      if (r.tipo === 'Segundo') c.segundos += r.cantidad;
      c.prod[r.producto] = (c.prod[r.producto] ?? 0) + r.cantidad;
    }
    return Object.values(cats)
      .map((c) => ({ ...c, productos: Object.entries(c.prod).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')) }))
      .sort((a, b) => b.valor - a.valor);
  }, [crudo, filtro, porCat]);

  const exportar = async () => {
    if (!filasFiltradas.length) { toast('No hay datos para exportar', 'warning'); return; }
    setExportando(true);
    try {
      const { exportarConsultasExcel } = await import('./analisis/consultasExcel');
      await exportarConsultasExcel({ desde: consultado.desde || desde, hasta: consultado.hasta || hasta, agrupar, filas: filasFiltradas, totales });
    } catch {
      toast('No se pudo generar el archivo Excel', 'error');
    } finally {
      setExportando(false);
    }
  };

  const colNombre = porCat ? 'Categoría' : 'Producto';

  const th = (col, children, className = '') => {
    const activo = ordenCol === col;
    const Flecha = !activo ? ArrowUpDown : ordenDir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th scope="col" className={`ord ${activo ? 'ord-activo' : ''} ${className}`} aria-sort={activo ? (ordenDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className="th-btn" onClick={() => ordenarPor(col)}>
          {children} <Flecha size={13} className="ord-arrow" aria-hidden="true" />
        </button>
      </th>
    );
  };

  const resumen = cargando
    ? 'Cargando…'
    : `${consultado.desde.split('-').reverse().join('/')} al ${consultado.hasta.split('-').reverse().join('/')} · ${plural(totales.cantidad, 'unidad', 'unidades')} · ${d2(totales.valor)}`;

  return (
    <>
      <div className="adm-module-head">
        <div>
          <ResumenModulo texto={resumen} vivo />
        </div>
      </div>

      <form
        className="consultas-toolbar"
        onSubmit={(e) => { e.preventDefault(); buscar(desde, hasta); }}
        aria-label="Filtros de la consulta"
      >
        <Field label="Desde" className="consultas-field">
          {(p) => <input {...p} type="date" className="consultas-input" value={desde} max={todayEc()} onChange={(e) => setDesde(e.target.value)} />}
        </Field>
        <Field label="Hasta" className="consultas-field">
          {(p) => <input {...p} type="date" className="consultas-input" value={hasta} max={todayEc()} onChange={(e) => setHasta(e.target.value)} />}
        </Field>
        <button type="submit" className="btn consultas-buscar" disabled={cargando}>
          <Search size={16} aria-hidden="true" /> Buscar
        </button>
        <button type="button" className="btn" onClick={exportar} disabled={cargando || exportando}>
          <Download size={16} aria-hidden="true" /> {exportando ? 'Generando…' : 'Excel'}
        </button>
        <div className="consultas-agrupar" role="group" aria-label="Agrupar ventas">
          <button type="button" className="consultas-agrupar__btn" aria-pressed={agrupar === 'producto'} onClick={() => cambiarAgrupar('producto')}>Por producto</button>
          <button type="button" className="consultas-agrupar__btn" aria-pressed={agrupar === 'categoria'} onClick={() => cambiarAgrupar('categoria')}>Por categoría</button>
        </div>
        <div className="consultas-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Filtrar por nombre…"
            aria-label="Filtrar por nombre o tipo (almuerzo, segundo)"
            maxLength={120}
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            data-shortcut-search
          />
        </div>
        <div className="consultas-orden-movil">
          <label htmlFor="consultas-orden" className="sr-only">Ordenar por</label>
          <select id="consultas-orden" className="consultas-input" value={`${ordenCol}-${ordenDir}`} onChange={(e) => { const [c, d] = e.target.value.split('-'); setOrdenCol(c); setOrdenDir(d); }}>
            {ORDENES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </form>

      {/* Resumen como en producción: tarjeta «Total vendido» + desglose por categoría (valor, % y productos) */}
      {!cargando && !error && (
        <div className="consultas-resumen" aria-live="polite">
          <div className="consultas-hero">
            <div className="consultas-hero__lbl">Total vendido</div>
            <div className="consultas-hero__val">{d2(totales.valor)}</div>
            <div className="consultas-hero__meta">
              <span><strong>{totales.cantidad}</strong> {totales.cantidad === 1 ? 'unidad' : 'unidades'}</span>
              <span><strong>{totales.items}</strong> {porCat ? (totales.items === 1 ? 'categoría' : 'categorías') : (totales.items === 1 ? 'producto' : 'productos')}</span>
            </div>
          </div>
          {porCategoria.length > 0 && (
            <div className="consultas-cats">
              <div className="consultas-cats__titulo">Por categoría</div>
              {porCategoria.map((c) => {
                const pct = totales.valor > 0 ? Math.round((c.valor / totales.valor) * 100) : 0;
                return (
                  <div key={c.nombre} className="consultas-cat">
                    <div className="consultas-cat__fila">
                      <span className="consultas-cat__nombre">{c.nombre}</span>
                      <span className="consultas-cat__valor">{d2(c.valor)}</span>
                    </div>
                    <div className="consultas-cat__barra" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
                    <div className="consultas-cat__fila consultas-cat__sub">
                      <span>
                        {c.almuerzos || c.segundos
                          ? `${plural(c.almuerzos, 'completo', 'completos')} · ${plural(c.segundos, 'segundo', 'segundos')}`
                          : c.productos.map(([n, cant], i) => <Fragment key={n}>{i > 0 && ' · '}<strong>{cant}</strong>{'\u00a0'}{n}</Fragment>)}
                      </span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {cargando ? (
        <p className="consultas-estado" role="status">Cargando…</p>
      ) : error ? (
        <p className="consultas-estado error" role="alert">Error al cargar la consulta.</p>
      ) : (
        <div className="table-wrap consultas-wrap" tabIndex={0} role="region" aria-label="Tabla desplazable">
          <table className="table consultas-tabla">
            <caption className="sr-only">Ventas {porCat ? 'por categoría' : 'por producto'}{angosto ? `, ordenadas por ${ORDENES.find(([v]) => v === `${ordenCol}-${ordenDir}`)?.[1]}` : ''}</caption>
            <colgroup><col className="c1" /><col className="c2" /><col className="c3" /><col className="c4" /></colgroup>
            <thead>
              <tr>
                {th('nombre', colNombre)}
                {th('cantidad', 'Cant.', 'c-cant')}
                {th('precio', 'Precio Unit.', 'c-num')}
                {th('valor', 'Valor', 'c-num')}
              </tr>
            </thead>
            <tbody>
              {visibles.length === 0 ? (
                <tr><td colSpan={4} className="an-empty-row">No hay ventas que coincidan en este rango.</td></tr>
              ) : visibles.map((f) => {
                if (!f.detalle) {
                  return (
                    <tr key={`${f.nombre}::${f.tipo ?? ''}`}>
                      <td data-label={colNombre}>{f.nombre}<Tipo tipo={f.tipo} /></td>
                      <td data-label="Cant." className="c-cant">{f.cantidad}</td>
                      <td data-label="Precio Unit." className="c-num c-precio">{f.precio == null ? '—' : d2(f.precio)}</td>
                      <td data-label="Valor" className="c-num c-valor">{d2(f.valor)}</td>
                    </tr>
                  );
                }
                const abierta = expandidas.has(f.nombre);
                const cont = f.almuerzos || f.segundos
                  ? `${plural(f.almuerzos, 'almuerzo', 'almuerzos')} · ${plural(f.segundos, 'segundo', 'segundos')}`
                  : plural(f.detalle.length, 'producto', 'productos');
                return (
                  <Fragment key={f.nombre}>
                    <tr className="consultas-fila-cat">
                      <td data-label={colNombre}>
                        <button type="button" className="consultas-expandir" aria-expanded={abierta} onClick={() => toggleCat(f.nombre)}>
                          <span className="consultas-expandir__flecha" aria-hidden="true">{abierta ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                          <span className="consultas-expandir__nombre">{f.nombre}</span>
                          <span className="consultas-expandir__cont">{cont}</span>
                        </button>
                      </td>
                      <td data-label="Cant." className="c-cant">{f.cantidad}</td>
                      <td data-label="Precio Unit." className="c-num c-precio">—</td>
                      <td data-label="Valor" className="c-num c-valor">{d2(f.valor)}</td>
                    </tr>
                    {abierta && f.detalle.map((d) => (
                      <tr key={`${f.nombre}::${d.nombre}::${d.tipo ?? ''}`} className="consultas-fila-detalle">
                        <td data-label="Producto"><span aria-hidden="true">↳ </span>{d.nombre}<Tipo tipo={d.tipo} /></td>
                        <td data-label="Cant." className="c-cant">{d.cantidad}</td>
                        <td data-label="Precio Unit." className="c-num c-precio">{d.precio == null ? '—' : d2(d.precio)}</td>
                        <td data-label="Valor" className="c-num c-valor">{d2(d.valor)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
              {visibles.length > 0 && (
                <tr className="consultas-total">
                  <td data-label="Total">TOTAL</td>
                  <td data-label="Cant." className="c-cant">{totales.cantidad}</td>
                  <td data-label="Precio Unit." className="c-num">—</td>
                  <td data-label="Valor" className="c-num c-valor">{d2(totales.valor)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

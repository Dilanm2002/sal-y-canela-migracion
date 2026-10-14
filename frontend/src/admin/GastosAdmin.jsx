/**
 * Admin › Gastos (04 §7.13, 05 §12). Rango de fechas, alta del gasto de HOY con categoría y método,
 * crear categoría en línea, eliminar solo los gastos de hoy (los anteriores quedan «Registrado»), total.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock, Plus, ReceiptText, RefreshCw, Trash2, Wallet, X } from 'lucide-react';
import { Gastos } from '../api/client';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { Alert, EmptyState, ErrorState, Field, RequiredLegend, Segmented, Spinner, useConfirm } from '../components/ui';
import { exportXlsx } from './excel';
import { Kpi } from './kit';
import { GASTO_METODO, addDays, fmtDate, num, rangoMes, todayEc } from '../utils/format';
import { GASTO_MAX, LIMITES, limpiar, mascaraNumero, numero, texto } from '../utils/validation';
import { soloFecha } from './analisis/comun';
import './analisis/analisis.css';

const NUEVA = '__nueva__';
const d2 = (v) => `$${num(v).toFixed(2)}`;
const PRESETS = [
  { value: 'hoy', label: 'Hoy' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'mes', label: 'Este mes' },
];
const rangoPreset = (p) => {
  const hoy = todayEc();
  if (p === 'hoy') return [hoy, hoy];
  if (p === '7d') return [addDays(hoy, -6), hoy];
  if (p === 'mes') return [rangoMes(hoy)[0], hoy];
  return [addDays(hoy, -30), hoy];
};
const METODOS = [
  { value: 'efectivo', label: 'Efectivo (sale de la caja)' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'externo', label: 'Externo (no sale del dinero del negocio)' },
];
const FORM0 = { descripcion: '', monto: '', categoria: '', metodo: 'efectivo' };

function MetodoBadge({ metodo }) {
  const m = GASTO_METODO[metodo] ?? { label: metodo ?? '—', color: '#6b7280' };
  return <span className="gasto-metodo" style={{ '--m-c': m.color }}>{m.label}</span>;
}

export default function GastosAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const hoy = todayEc();
  const [preset, setPreset] = useState('30d');
  const [[desde, hasta], setRango] = useState(() => rangoPreset('30d'));
  const [rows, setRows] = useState(null); // null = cargando
  const [error, setError] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [form, setForm] = useState(FORM0);
  const [err, setErr] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [nuevaCat, setNuevaCat] = useState('');
  const [errCat, setErrCat] = useState(null);
  const [creandoCat, setCreandoCat] = useState(false);
  const [busy, setBusy] = useState(null);

  const rangoInvalido = desde && hasta && desde > hasta;

  // Contador de generación: solo la respuesta de la petición más reciente pinta la tabla
  const gen = useRef(0);
  const cargar = useCallback((silencioso = false) => {
    const g = ++gen.current;
    setError(null);
    if (!desde || !hasta || desde > hasta) { setRows([]); return; }
    if (!silencioso) setRows(null);
    Gastos.list(desde, hasta)
      .then((r) => { if (g === gen.current) setRows(Array.isArray(r) ? r : []); })
      .catch((e) => { if (g === gen.current) setError(e); });
  }, [desde, hasta]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { Gastos.categorias().then((c) => setCategorias(Array.isArray(c) ? c : [])).catch(() => {}); }, []);
  useCanal('expenses:changed', () => cargar(true));

  const elegirPreset = (p) => { setPreset(p); setRango(rangoPreset(p)); };
  const cambiarFecha = (i, v) => { setPreset(''); setRango((r) => (i === 0 ? [v, r[1]] : [r[0], v])); };

  const totales = useMemo(() => {
    const t = { total: 0, efectivo: 0, transferencia: 0, externo: 0 };
    for (const g of rows ?? []) {
      const m = num(g.gast_monto);
      t.total += m;
      if (t[g.gast_metodo_pago] !== undefined) t[g.gast_metodo_pago] += m;
    }
    return t;
  }, [rows]);

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErr((e) => ({ ...e, [k]: undefined, api: undefined })); };

  const registrar = async (e) => {
    e.preventDefault();
    const errores = limpiar({
      descripcion: texto(form.descripcion, { max: LIMITES.descripcionGasto, que: 'La descripción', maxDigitos: 6 }),
      monto: numero(form.monto, { min: 0.01, max: GASTO_MAX, que: 'El monto' }),
      categoria: form.categoria === NUEVA ? 'Crea la categoría o elige otra' : null,
    });
    if (Object.keys(errores).length) { setErr(errores); return; }
    setGuardando(true);
    try {
      const g = await Gastos.create({
        descripcion: form.descripcion.trim(),
        monto: Number(form.monto),
        categoriaId: form.categoria || undefined,
        metodoPago: form.metodo,
      });
      toast(`Gasto de ${d2(form.monto)} registrado`, 'success');
      setForm(FORM0);
      setErr({});
      // Si el rango incluye hoy, se agrega a la tabla sin recargar todo
      if (g?.gast_id && desde <= hoy && hoy <= hasta) setRows((r) => [g, ...(r ?? []).filter((x) => x.gast_id !== g.gast_id)]);
      else cargar(true);
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setGuardando(false);
    }
  };

  const crearCategoria = async () => {
    const nombre = nuevaCat.trim();
    const msg = texto(nombre, { min: 2, max: LIMITES.categoria, que: 'El nombre de la categoría', maxDigitos: 4 });
    if (msg) { setErrCat(msg); return; }
    setCreandoCat(true);
    try {
      const c = await Gastos.crearCategoria(nombre);
      setCategorias((cs) => [...cs, c].sort((a, b) => a.catgast_nombre.localeCompare(b.catgast_nombre, 'es')));
      set('categoria', c.catgast_id);
      setNuevaCat('');
      setErrCat(null);
      toast(`Categoría «${c.catgast_nombre}» creada`, 'success');
    } catch (e) {
      setErrCat(e.message);
    } finally {
      setCreandoCat(false);
    }
  };

  const eliminar = async (g) => {
    const ok = await confirm({
      title: 'Eliminar gasto',
      message: <>¿Eliminar el gasto <strong>{g.gast_descripcion}</strong> de <strong>{d2(g.gast_monto)}</strong>? El cierre de caja de hoy se recalculará.</>,
      confirmText: 'Sí, eliminar',
      danger: true,
    });
    if (!ok) return;
    setBusy(g.gast_id);
    try {
      await Gastos.remove(g.gast_id);
      setRows((r) => (r ?? []).filter((x) => x.gast_id !== g.gast_id));
      toast('Gasto eliminado', 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportar = () =>
    exportXlsx(`sal-y-canela-gastos-${desde}_a_${hasta}.xlsx`, [{
      name: 'Gastos',
      rows: (rows ?? []).map((g) => ({
        Fecha: soloFecha(g.gast_fecha),
        Hora: String(g.gast_hora ?? '').slice(0, 5),
        Descripción: g.gast_descripcion,
        Categoría: g.catgast_nombre ?? '—',
        Método: GASTO_METODO[g.gast_metodo_pago]?.label ?? g.gast_metodo_pago,
        'Monto USD': num(g.gast_monto),
      })),
    }]).catch(() => toast('No se pudo generar el archivo Excel', 'error'));

  return (
    <>
      <div className="adm-module-head">
        <div>
          <h2>Gastos</h2>
          <p aria-live="polite">{rows ? `${rows.length} gasto(s) · ${d2(totales.total)} en el rango` : 'Cargando…'}</p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => cargar()}><RefreshCw size={16} aria-hidden="true" /> Refrescar</button>
          <button type="button" className="btn" onClick={exportar} disabled={!rows?.length}><Download size={16} aria-hidden="true" /> Exportar Excel</button>
        </div>
      </div>

      <form className="inline-form gasto-form" onSubmit={registrar} noValidate aria-labelledby="gasto-form-titulo">
        <p className="gasto-form-title" id="gasto-form-titulo"><Plus size={17} aria-hidden="true" /> Registrar gasto de hoy</p>
        <Field label="Descripción" required error={err.descripcion} className="field-desc">
          {(p) => <input {...p} className="input" maxLength={LIMITES.descripcionGasto} placeholder="Ej. Gas, verduras del mercado…" value={form.descripcion} onChange={(e) => set('descripcion', e.target.value)} />}
        </Field>
        <Field label="Monto ($)" required error={err.monto} hint={`Hasta ${d2(GASTO_MAX)}`} className="field-monto">
          {(p) => <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={form.monto} onChange={(e) => set('monto', mascaraNumero(e.target.value, { enteros: 3 }))} />}
        </Field>
        <Field label="Categoría" error={err.categoria} className="field-cat">
          {(p) => (
            <select {...p} className="select" value={form.categoria} onChange={(e) => set('categoria', e.target.value)}>
              <option value="">— Sin categoría —</option>
              {categorias.map((c) => <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>)}
              <option value={NUEVA}>+ Nueva categoría…</option>
            </select>
          )}
        </Field>
        <Field label="Método" className="field-met" hint={form.metodo === 'externo' ? 'No salió del dinero del negocio: no resta de la ganancia.' : undefined}>
          {(p) => (
            <select {...p} className="select" value={form.metodo} onChange={(e) => set('metodo', e.target.value)}>
              {METODOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          )}
        </Field>
        {form.categoria === NUEVA && (
          <div className="gasto-nueva-cat">
            <Field label="Nombre de la nueva categoría" required error={errCat}>
              {(p) => (
                <input
                  {...p}
                  className="input"
                  maxLength={LIMITES.categoria}
                  value={nuevaCat}
                  autoFocus
                  onChange={(e) => { setNuevaCat(e.target.value); setErrCat(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); crearCategoria(); } }}
                />
              )}
            </Field>
            <button type="button" className="btn btn-cta" onClick={crearCategoria} disabled={creandoCat}>
              {creandoCat ? <Spinner /> : <Plus size={16} aria-hidden="true" />} Crear
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => { set('categoria', ''); setNuevaCat(''); setErrCat(null); }}>
              <X size={16} aria-hidden="true" /> Cancelar
            </button>
          </div>
        )}
        <button type="submit" className="btn btn-primary" disabled={guardando}>
          {guardando ? <Spinner /> : <Plus size={16} aria-hidden="true" />} Registrar gasto
        </button>
        <div style={{ width: '100%' }}><RequiredLegend /></div>
        {err.api && <div style={{ width: '100%' }}><Alert tone="danger">{err.api}</Alert></div>}
      </form>

      <div className="adm-toolbar gasto-rango">
        <Segmented options={PRESETS} value={preset} onChange={elegirPreset} label="Rango rápido" />
        <Field label="Desde">
          {(p) => <input {...p} type="date" className="input" value={desde} max={hoy} onChange={(e) => cambiarFecha(0, e.target.value)} />}
        </Field>
        <Field label="Hasta">
          {(p) => <input {...p} type="date" className="input" value={hasta} max={hoy} onChange={(e) => cambiarFecha(1, e.target.value)} />}
        </Field>
      </div>
      {rangoInvalido && <Alert tone="warning">"Desde" no puede ser posterior a "Hasta".</Alert>}

      {rows && (
        <>
          <div className="adm-kpi-grid an-kpi-grid">
            <Kpi icon={Wallet} tone="cin" value={d2(totales.total)} label="Total en el rango" />
            <Kpi icon={ReceiptText} tone="brand" value={rows.length} label="Gastos registrados" />
          </div>
          <div className="gasto-metodos" aria-label="Total por método">
            {Object.entries(GASTO_METODO).map(([k, m]) => (
              <span key={k} className="cuadre-metodo-pill" style={{ '--pill-c': m.color }}>{m.label}: <strong>{d2(totales[k])}</strong></span>
            ))}
          </div>
        </>
      )}

      {rangoInvalido ? null : error ? (
        <ErrorState error={error} onRetry={() => cargar()} />
      ) : !rows ? (
        <div className="skeleton" style={{ height: 280 }} />
      ) : rows.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No hay gastos en el rango seleccionado">Registra el gasto de hoy con el formulario de arriba o cambia el rango.</EmptyState>
      ) : (
        <div className="table-wrap table-wrap-alta" tabIndex={0} role="region" aria-label="Tabla desplazable">
          <table className="table">
            <caption className="sr-only">Gastos del {desde} al {hasta}</caption>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Hora</th>
                <th scope="col">Descripción</th>
                <th scope="col">Categoría</th>
                <th scope="col">Método</th>
                <th scope="col" className="num">Monto</th>
                <th scope="col" className="num">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => {
                const esHoy = soloFecha(g.gast_fecha) === hoy;
                return (
                  <tr key={g.gast_id}>
                    <td className="nowrap">{fmtDate(soloFecha(g.gast_fecha))}</td>
                    <td className="nowrap">{String(g.gast_hora ?? '').slice(0, 5) || '—'}</td>
                    <td>{g.gast_descripcion}</td>
                    <td>{g.catgast_nombre ?? '—'}</td>
                    <td><MetodoBadge metodo={g.gast_metodo_pago} /></td>
                    <td className="num"><strong>{d2(g.gast_monto)}</strong></td>
                    <td>
                      <div className="actions">
                        {esHoy ? (
                          <button
                            type="button"
                            className="icon-btn sm"
                            style={{ color: 'var(--danger)' }}
                            onClick={() => eliminar(g)}
                            disabled={busy === g.gast_id}
                            aria-label={`Eliminar gasto ${g.gast_descripcion}`}
                            data-tip="Eliminar"
                          >
                            {busy === g.gast_id ? <Spinner /> : <Trash2 size={17} aria-hidden="true" />}
                          </button>
                        ) : (
                          <span className="gasto-lock" title="Solo se pueden eliminar gastos de hoy"><Lock size={14} aria-hidden="true" /> Registrado</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="gasto-total">
                <td colSpan={5} style={{ fontWeight: 800, color: 'var(--brown-dark)' }}>TOTAL</td>
                <td className="num an-total">{d2(totales.total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}

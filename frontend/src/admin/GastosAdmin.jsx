/**
 * Admin › Gastos (04 §7.13, 05 §12) con la misma pantalla que «Control de Gastos» del sitio estático:
 * una barra para registrar (descripción · categoría · $ monto · método · + Registrar), el selector de
 * día «‹ Hoy ›» y la tabla Descripción · Categoría · Fecha · Hora · Monto · Acciones. Solo los gastos de
 * hoy se pueden eliminar (los anteriores quedan «Registrado»); se puede crear una categoría en línea.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, Plus, ReceiptText, X } from 'lucide-react';
import { Gastos } from '../api/client';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { Alert, EmptyState, ErrorState, Spinner, useConfirm } from '../components/ui';
import { addDays, fmtDate, num, todayEc } from '../utils/format';
import { GASTO_MAX, LIMITES, limpiar, mascaraNumero, numero, texto } from '../utils/validation';
import { soloFecha } from './analisis/comun';
import './analisis/analisis.css';

const NUEVA = '__nueva__';
const d2 = (v) => `$${num(v).toFixed(2)}`;
/** Métodos del estático (select del formulario de gastos). */
const METODOS = [
  { value: 'efectivo', label: '💵 Efectivo (caja)' },
  { value: 'transferencia', label: '🔄 Transferencia' },
  { value: 'externo', label: '💳 Externo' },
];
const FORM0 = { descripcion: '', monto: '', categoria: '', metodo: 'efectivo' };

const etiquetaDia = (fecha, hoy) => {
  if (fecha === hoy) return 'Hoy';
  if (fecha === addDays(hoy, -1)) return 'Ayer';
  const [, m, d] = fecha.split('-');
  return `${d}/${m}`;
};

export default function GastosAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const hoy = todayEc();
  const [fecha, setFecha] = useState(hoy);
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

  // Contador de generación: solo la respuesta de la petición más reciente pinta la tabla
  const gen = useRef(0);
  const cargar = useCallback((silencioso = false) => {
    const g = ++gen.current;
    setError(null);
    if (!silencioso) setRows(null);
    Gastos.list(fecha, fecha)
      .then((r) => { if (g === gen.current) setRows(Array.isArray(r) ? r : []); })
      .catch((e) => { if (g === gen.current) setError(e); });
  }, [fecha]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { Gastos.categorias().then((c) => setCategorias(Array.isArray(c) ? c : [])).catch(() => {}); }, []);
  useCanal('expenses:changed', () => cargar(true));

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
      // El gasto es de hoy: si se está viendo hoy se agrega sin recargar; si no, se vuelve a hoy
      if (fecha !== hoy) setFecha(hoy);
      else if (g?.gast_id) setRows((r) => [g, ...(r ?? []).filter((x) => x.gast_id !== g.gast_id)]);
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
      icono: '🗑️',
      title: '¿Eliminar gasto?',
      message: <>Se eliminará permanentemente<br /><strong>&quot;{g.gast_descripcion}&quot;</strong> de <strong>{d2(g.gast_monto)}</strong>.<br />Esta acción no se puede deshacer.</>,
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

  return (
    <>
      {/* Barra de registro: descripción · categoría · $ monto · método · + Registrar */}
      <form className="gasto-barra" onSubmit={registrar} noValidate aria-label="Registrar gasto de hoy">
        <input
          className="gasto-barra__desc"
          aria-label="Descripción del gasto"
          aria-invalid={!!err.descripcion}
          maxLength={LIMITES.descripcionGasto}
          placeholder="Descripción del gasto (ej: Ingredientes, gas, mantenimiento...)"
          value={form.descripcion}
          onChange={(e) => set('descripcion', e.target.value)}
        />
        <select className="gasto-barra__cat" aria-label="Categoría" value={form.categoria} onChange={(e) => set('categoria', e.target.value)}>
          <option value="">Sin categoría</option>
          {categorias.map((c) => <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>)}
          <option value={NUEVA}>+ Nueva categoría…</option>
        </select>
        <label className="gasto-barra__monto">
          <span aria-hidden="true">$</span>
          <input
            aria-label="Monto en dólares"
            aria-invalid={!!err.monto}
            inputMode="decimal"
            placeholder="0.00"
            value={form.monto}
            onChange={(e) => set('monto', mascaraNumero(e.target.value, { enteros: 3 }))}
          />
        </label>
        <select className="gasto-barra__met" aria-label="Método de pago" value={form.metodo} onChange={(e) => set('metodo', e.target.value)}>
          {METODOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        <button type="submit" className="gasto-barra__btn" disabled={guardando}>
          {guardando ? <Spinner /> : '+'} Registrar
        </button>
      </form>
      {(err.descripcion || err.monto || err.categoria) && (
        <p className="error-text gasto-barra__error" role="alert">{err.descripcion || err.monto || err.categoria}</p>
      )}
      {form.metodo === 'externo' && <p className="hint gasto-barra__nota">Externo: no salió del dinero del negocio, no resta de la ganancia.</p>}
      {err.api && <Alert tone="danger">{err.api}</Alert>}

      {form.categoria === NUEVA && (
        <div className="gasto-nueva-cat">
          <input
            className="input"
            aria-label="Nombre de la nueva categoría"
            aria-invalid={!!errCat}
            placeholder="Nombre de la nueva categoría"
            maxLength={LIMITES.categoria}
            value={nuevaCat}
            autoFocus
            onChange={(e) => { setNuevaCat(e.target.value); setErrCat(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); crearCategoria(); } }}
          />
          <button type="button" className="btn btn-primary" onClick={crearCategoria} disabled={creandoCat}>
            {creandoCat ? <Spinner /> : <Plus size={16} aria-hidden="true" />} Crear
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => { set('categoria', ''); setNuevaCat(''); setErrCat(null); }}>
            <X size={16} aria-hidden="true" /> Cancelar
          </button>
          {errCat && <span className="error-text" role="alert">{errCat}</span>}
        </div>
      )}

      {/* Día: «‹ Hoy ›» */}
      <div className="ped-dia gasto-dia" role="group" aria-label="Día de los gastos">
        <button type="button" onClick={() => setFecha(addDays(fecha, -1))} aria-label="Día anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
        <span aria-live="polite">{etiquetaDia(fecha, hoy)}</span>
        <button type="button" onClick={() => setFecha(addDays(fecha, 1))} disabled={fecha >= hoy} aria-label="Día siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => cargar()} />
      ) : !rows ? (
        <div className="skeleton" style={{ height: 280 }} />
      ) : (
        <div className="gasto-tabla-wrap" tabIndex={0} role="region" aria-label="Gastos del día">
          <table className="gasto-tabla">
            <caption className="sr-only">Gastos del {fmtDate(fecha)}</caption>
            <thead>
              <tr>
                <th scope="col">Descripción</th>
                <th scope="col">Categoría</th>
                <th scope="col">Fecha</th>
                <th scope="col">Hora</th>
                <th scope="col" className="num">Monto</th>
                <th scope="col" className="num">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="gasto-vacio">
                  <EmptyState icon={ReceiptText} title={fecha === hoy ? 'No hay gastos registrados hoy' : 'No hay gastos en este día'}>
                    {fecha === hoy ? 'Registra el primero con la barra de arriba.' : 'Usa las flechas para ver otros días.'}
                  </EmptyState>
                </td></tr>
              ) : rows.map((g) => {
                const esHoy = soloFecha(g.gast_fecha) === hoy;
                return (
                  <tr key={g.gast_id}>
                    <td className="gasto-tabla__desc">{g.gast_descripcion}</td>
                    <td className="gasto-tabla__suave">{g.catgast_nombre ?? 'Sin categoría'}</td>
                    <td className="gasto-tabla__suave nowrap">{fmtDate(soloFecha(g.gast_fecha))}</td>
                    <td className="gasto-tabla__suave nowrap">{String(g.gast_hora ?? '').slice(0, 5) || '—'}</td>
                    <td className="num gasto-tabla__monto">−{d2(g.gast_monto)}</td>
                    <td className="num">
                      {esHoy ? (
                        <button type="button" className="gasto-eliminar" onClick={() => eliminar(g)} disabled={busy === g.gast_id} aria-label={`Eliminar gasto ${g.gast_descripcion}`}>
                          {busy === g.gast_id ? <Spinner /> : <span aria-hidden="true">🗑️</span>} Eliminar
                        </button>
                      ) : (
                        <span className="gasto-lock" title="Solo se pueden eliminar gastos de hoy"><Lock size={14} aria-hidden="true" /> Registrado</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

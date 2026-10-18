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
import { Alert, EmptyState, ErrorState, Field, Spinner, useConfirm } from '../components/ui';
import { addDays, fmtDate, num } from '../utils/format';
import { GASTO_MAX, LIMITES, descripcionGasto, limpiar, mascaraDescripcionGasto, mascaraNumero, numero, texto } from '../utils/validation';
import { METODOS_GASTO } from '../components/staff/metodosGasto';
import { Persona } from '../components/staff/TomadoPor';
import { useColorPersonal } from '../components/staff/coloresPersonal';
import { soloFecha } from './analisis/comun';
import './analisis/analisis.css';
import '../components/staff/gastoForm.css';
import { useHoy } from '../utils/useHoy';

const NUEVA = '__nueva__';
const d2 = (v) => `$${num(v).toFixed(2)}`;
const METODOS = METODOS_GASTO;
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
  const hoy = useHoy((nuevo) => setFecha(nuevo));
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

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    // La descripción se revisa en vivo si ya mostró un error (se ve cuándo queda bien)
    setErr((e) => ({ ...e, [k]: k === 'descripcion' && e.descripcion ? descripcionGasto(v) ?? undefined : undefined, api: undefined }));
  };
  const colorDe = useColorPersonal();

  const registrar = async (e) => {
    e.preventDefault();
    const errores = limpiar({
      descripcion: descripcionGasto(form.descripcion),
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
      {/* Registro de gasto: qué fue, cuánto, de qué tipo y con qué se pagó */}
      <form className="gasto-form2" onSubmit={registrar} noValidate aria-labelledby="gasto-form-titulo">
        <header className="gasto-form2__head">
          <span className="gasto-form2__ico" aria-hidden="true"><ReceiptText size={18} /></span>
          <div>
            <h2 id="gasto-form-titulo">Registrar gasto de hoy</h2>
            <p>Queda con la fecha y hora actuales</p>
          </div>
        </header>
        <div className="gasto-form2__body">
          <div className="gasto-form2__fila">
            <Field label="Descripción" required error={err.descripcion} className="gasto-form2__desc">
              {(p) => (
                <input {...p} className="input" maxLength={LIMITES.descripcionGasto} autoComplete="off"
                  placeholder="Ej: Gas, ingredientes, mantenimiento…" value={form.descripcion} onChange={(e) => set('descripcion', mascaraDescripcionGasto(e.target.value))}
                  onBlur={() => form.descripcion.trim() && setErr((x) => ({ ...x, descripcion: descripcionGasto(form.descripcion) ?? undefined }))} />
              )}
            </Field>
            <Field label="Monto" required error={err.monto} className="gasto-form2__monto">
              {(p) => (
                <div className="gasto-form2__dinero">
                  <span aria-hidden="true">$</span>
                  <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={form.monto} onChange={(e) => set('monto', mascaraNumero(e.target.value, { enteros: 3 }))} />
                </div>
              )}
            </Field>
            <Field label="Categoría" error={err.categoria} className="gasto-form2__cat">
              {(p) => (
                <select {...p} className="select" value={form.categoria} onChange={(e) => set('categoria', e.target.value)}>
                  <option value="">Sin categoría</option>
                  {categorias.map((c) => <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>)}
                  <option value={NUEVA}>+ Nueva categoría…</option>
                </select>
              )}
            </Field>
          </div>

          <fieldset className="gasto-form2__metodos">
            <legend>Método de pago</legend>
            <div className="gasto-form2__met-grid">
              {METODOS.map(({ value, label, desc, icono: Icono }) => (
                <label key={value} className={`gasto-met gasto-met--${value}${form.metodo === value ? ' on' : ''}`}>
                  <input type="radio" name="gasto-metodo" className="sr-only" value={value} checked={form.metodo === value} onChange={() => set('metodo', value)} />
                  <span className="gasto-met__ico" aria-hidden="true"><Icono size={18} /></span>
                  <span className="gasto-met__txt"><strong>{label}</strong><span>{desc}</span></span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="gasto-form2__pie">
            <span className="gasto-form2__resumen" aria-live="polite">
              {Number(form.monto) > 0 ? <>Se registrará <strong>{d2(form.monto)}</strong> en {METODOS.find((m) => m.value === form.metodo)?.label.toLowerCase()}</> : 'Completa la descripción y el monto'}
            </span>
            <button type="submit" className="btn btn-primary gasto-form2__btn" disabled={guardando}>
              {guardando ? <Spinner /> : <Plus size={18} aria-hidden="true" />} {guardando ? 'Registrando…' : 'Registrar gasto'}
            </button>
          </div>
        </div>
      </form>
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
          <table className="gasto-tabla tabla-tarjetas">
            <caption className="sr-only">Gastos del {fmtDate(fecha)}</caption>
            <thead>
              <tr>
                <th scope="col">Descripción</th>
                <th scope="col">Categoría</th>
                <th scope="col">Método</th>
                <th scope="col">Registró</th>
                <th scope="col">Fecha</th>
                <th scope="col">Hora</th>
                <th scope="col" className="num">Monto</th>
                <th scope="col" className="num">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="gasto-vacio">
                  <EmptyState icon={ReceiptText} title={fecha === hoy ? 'No hay gastos registrados hoy' : 'No hay gastos en este día'}>
                    {fecha === hoy ? 'Registra el primero con la barra de arriba.' : 'Usa las flechas para ver otros días.'}
                  </EmptyState>
                </td></tr>
              ) : rows.map((g) => {
                const esHoy = soloFecha(g.gast_fecha) === hoy;
                return (
                  <tr key={g.gast_id}>
                    <td className="gasto-tabla__desc tt-titulo" data-label="Descripción">{g.gast_descripcion}</td>
                    <td className="gasto-tabla__suave" data-label="Categoría">{g.catgast_nombre ?? 'Sin categoría'}</td>
                    <td data-label="Método">
                      {(() => {
                        const m = METODOS.find((x) => x.value === g.gast_metodo_pago) ?? METODOS[0];
                        return <span className={`gasto-met-tag gasto-met--${m.value}`}><m.icono size={14} aria-hidden="true" /> {m.label}</span>;
                      })()}
                    </td>
                    <td className="nowrap" data-label="Registró">
                      {g.registrado_por_nombre || g.registrado_por_usuario
                        ? <Persona usuId={g.usu_id} nombre={(g.registrado_por_nombre || g.registrado_por_usuario).split(' ')[0]} colorDe={colorDe} />
                        : <span className="gasto-tabla__suave">—</span>}
                    </td>
                    <td className="gasto-tabla__suave nowrap" data-label="Fecha">{fmtDate(soloFecha(g.gast_fecha))}</td>
                    <td className="gasto-tabla__suave nowrap" data-label="Hora">{String(g.gast_hora ?? '').slice(0, 5) || '—'}</td>
                    <td className="num gasto-tabla__monto" data-label="Monto">−{d2(g.gast_monto)}</td>
                    <td className="num tt-acciones">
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

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Lock, Pencil, Save, Trash2, X } from 'lucide-react';
import { Catalogo, MenuDia } from '../api/client';
import { Alert, EmptyState, ErrorState, Field, Spinner, useAsync, useConfirm } from '../components/ui';
import { useCanal } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { addDays, fmtDate, fmtDateLong, parseDate, rangoMes, todayEc, fechaLocalISO } from '../utils/format';
import { fecha as validarFecha } from '../utils/validation';
import { MULTA_MENU_DIA, anteriorHabil, evitaMulta, menuEditable } from '../utils/multasMenu';
import { sinAcentos } from './negocio/comun';
import { CAMPOS_MENU, valorMenu } from './negocio/menuDia';
import './negocio/negocio.css';

const MAX_CAMPO = 80; // = MaxLength(80) de GuardarMenuDiaDto
const vacio = { sopa: '', platoFuerte: '', ensalada: '', jugo: '' };
const fechaDe = (f) => String(f?.mendia_fecha ?? '').slice(0, 10);

/** Lunes de la semana de una fecha AAAA-MM-DD. */
const lunesDe = (s) => {
  const d = parseDate(s);
  const dia = (d.getDay() + 6) % 7; // 0 = lunes
  return addDays(s, -dia);
};

export default function MenuDiaAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const hoy = todayEc();
  const [fecha, setFecha] = useState(hoy);
  const [campos, setCampos] = useState(vacio);
  const [editandoFecha, setEditandoFecha] = useState(null);
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const [mesOffset, setMesOffset] = useState(0);
  const [flash, setFlash] = useState(false);
  const editorRef = useRef(null);
  const primerCampo = useRef(null);

  // Mes que se muestra en el registro
  const [desde, hasta] = useMemo(() => {
    const base = parseDate(hoy);
    base.setDate(1);
    base.setMonth(base.getMonth() + mesOffset);
    return rangoMes(fechaLocalISO(base));
  }, [hoy, mesOffset]);
  const mesTexto = (() => { const t = parseDate(desde).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); })();

  const registro = useAsync(() => MenuDia.rango(desde, hasta), [desde, hasta], { clave: 'menudia:rango' });
  // Día hábil anterior: su menú todavía se puede registrar hoy; si falta, se avisa antes de que haya multa
  const ayerHabil = anteriorHabil(hoy);
  const ayer = useAsync(() => MenuDia.dia(ayerHabil), [ayerHabil]);
  useCanal('menu:changed', () => { registro.reload(); ayer.reload(); });

  // Datalists: platos activos; «Plato fuerte» solo de la categoría Almuerzos (05 §16.7)
  const [platos, setPlatos] = useState([]);
  useEffect(() => {
    Catalogo.platos().then((r) => setPlatos((r ?? []).filter((p) => p.plat_activo !== false))).catch(() => {});
  }, []);
  const nombres = useMemo(() => [...new Set(platos.map((p) => p.plat_nombre))].sort((a, b) => a.localeCompare(b, 'es')), [platos]);
  const almuerzos = useMemo(() => [...new Set(platos.filter((p) => sinAcentos(p.cat_nombre) === 'almuerzos').map((p) => p.plat_nombre))], [platos]);

  const filas = useMemo(() => [...(registro.data ?? [])].sort((a, b) => fechaDe(a).localeCompare(fechaDe(b))), [registro.data]);
  const semanas = useMemo(() => {
    const m = new Map();
    for (const f of filas) {
      const l = lunesDe(fechaDe(f));
      m.set(l, [...(m.get(l) ?? []), f]);
    }
    return [...m.entries()];
  }, [filas]);

  const limpiarEditor = () => { setCampos(vacio); setEditandoFecha(null); setErr({}); setFecha(hoy); };

  const cargarEnEditor = (fila) => {
    const f = fechaDe(fila);
    setFecha(f);
    setEditandoFecha(f);
    setErr({});
    setCampos(Object.fromEntries(CAMPOS_MENU.map((c) => [c.key, valorMenu(fila, c.col)])));
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setFlash(true);
    setTimeout(() => setFlash(false), 1300);
    setTimeout(() => primerCampo.current?.focus(), 250);
  };

  const guardar = async (e) => {
    e.preventDefault();
    const errs = {};
    const ef = validarFecha(fecha, { min: ayerHabil, que: 'La fecha' });
    if (ef) errs.fecha = ef;
    for (const c of CAMPOS_MENU) if (campos[c.key].trim().length > MAX_CAMPO) errs[c.key] = `Máximo ${MAX_CAMPO} caracteres`;
    if (CAMPOS_MENU.every((c) => !campos[c.key].trim())) errs.api = 'Completa al menos un campo del menú.';
    setErr(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await MenuDia.guardar({ fecha, ...Object.fromEntries(CAMPOS_MENU.map((c) => [c.key, campos[c.key].trim() || null])) });
      toast(`Menú del ${fmtDateLong(fecha)} guardado.`, 'success');
      // Igual que el estático: tras guardar se vacía el formulario
      limpiarEditor();
      // Si se guardó en otro mes, se salta a ese mes para verlo en el registro
      const [d] = rangoMes(fecha);
      if (d !== desde) {
        const a = parseDate(hoy);
        const b = parseDate(fecha);
        setMesOffset((b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()));
      } else registro.reload();
      ayer.reload();
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (fila) => {
    const f = fechaDe(fila);
    const ok = await confirm({
      title: '¿Eliminar el menú de este día?',
      message: <>Se borrará el menú del <strong>{fmtDateLong(f)}</strong>. La pantalla del menú y el inicio dejarán de mostrarlo.</>,
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    try {
      await MenuDia.eliminar(f);
      if (editandoFecha === f) limpiarEditor();
      registro.reload();
      ayer.reload();
      toast('Menú eliminado.', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  // Solo si registrarlo todavía evita la multa (una vez aplicada, se mantiene)
  const faltaAyer = evitaMulta(ayerHabil, hoy) && !ayer.loading && !ayer.error && ayer.data == null;

  return (
    <>
      {faltaAyer && (
        <div className="md-falta" role="alert">
          <AlertTriangle size={20} aria-hidden="true" />
          <p>
            <strong>Falta el menú del {fmtDateLong(ayerHabil)}.</strong> Regístralo hoy: si no, cada empleado que trabajó ese día
            tendrá una multa de ${MULTA_MENU_DIA.toFixed(2)}.
          </p>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => { setFecha(ayerHabil); setEditandoFecha(null); setCampos(vacio); primerCampo.current?.focus(); }}>
            Registrarlo ahora
          </button>
        </div>
      )}
      <div className="adm-split">
        <section ref={editorRef} className={`card sc-md-editor ${flash ? 'flash' : ''}`} aria-labelledby="md-editor-title">
          {/* Encabezado oscuro como las tablas del registro mensual: el título se distingue del formulario */}
          <header className="sc-md-editor__head">
            <span className="sc-md-editor__icono" aria-hidden="true">{editandoFecha ? <Pencil size={20} /> : <CalendarDays size={20} />}</span>
            <div>
              <h2 id="md-editor-title">{editandoFecha ? 'Editar menú' : 'Registrar menú'}</h2>
            </div>
          </header>
          <form onSubmit={guardar} className="stack sc-md-editor__body" noValidate>
            {err.api && <Alert tone="danger">{err.api}</Alert>}
            <Field label="Fecha" required error={err.fecha} hint={fmtDateLong(fecha)}>
              {(p) => (
                <input {...p} type="date" className="input" min={ayerHabil} value={fecha}
                  onChange={(e) => { setFecha(e.target.value); if (editandoFecha && e.target.value !== editandoFecha) setEditandoFecha(null); }} />
              )}
            </Field>
            {CAMPOS_MENU.map((c, i) => (
              <div key={c.key} className="sc-md-campo">
                <c.icon size={20} aria-hidden="true" />
                <Field label={c.label} error={err[c.key]} hint={c.soloAlmuerzos ? 'Sugerencias: platos de Almuerzos' : undefined}>
                  {(p) => (
                    <input
                      {...p}
                      ref={i === 0 ? primerCampo : undefined}
                      className="input"
                      list={`md-${c.key}`}
                      maxLength={MAX_CAMPO}
                      placeholder={c.placeholder}
                      value={campos[c.key]}
                      onChange={(e) => setCampos((s) => ({ ...s, [c.key]: e.target.value }))}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <datalist id={`md-${c.key}`}>
                  {(c.soloAlmuerzos ? almuerzos : nombres).map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>
            ))}
            {/* Acciones parejas: Cancelar (con borde) y Guardar (principal) en una fila del mismo alto */}
            <div className="md-acciones">
              {(editandoFecha || CAMPOS_MENU.some((c) => campos[c.key])) && (
                <button type="button" className="md-acciones__cancelar" onClick={limpiarEditor}><X size={17} aria-hidden="true" /> Cancelar</button>
              )}
              <button className="md-acciones__guardar" disabled={saving}>{saving ? <Spinner /> : <Save size={17} aria-hidden="true" />} Guardar menú</button>
            </div>
          </form>
        </section>

        <section aria-labelledby="md-registro-title">
          <div className="row-between" style={{ marginBottom: 14 }}>
            <h3 id="md-registro-title" className="adm-section-title" style={{ margin: 0 }}>Registro mensual</h3>
            <div className="date-nav" role="group" aria-label="Cambiar de mes">
              <button type="button" className="icon-btn" onClick={() => setMesOffset((m) => m - 1)} aria-label="Mes anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
              <span aria-live="polite">{mesTexto}</span>
              <button type="button" className="icon-btn" onClick={() => setMesOffset((m) => m + 1)} disabled={mesOffset >= 1} aria-label="Mes siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          </div>

          {registro.error ? (
            <ErrorState error={registro.error} onRetry={registro.reload} />
          ) : registro.loading && !registro.data ? (
            <div className="skeleton" style={{ height: 320, borderRadius: 14 }} aria-busy="true" />
          ) : filas.length === 0 ? (
            <EmptyState icon={CalendarDays} title={`Sin menús registrados en ${mesTexto.toLowerCase()}`}>
              {mesOffset === 0 ? 'Registra el menú de hoy con el formulario.' : 'Usa las flechas para ver otro mes.'}
            </EmptyState>
          ) : (
            semanas.map(([lunes, dias]) => (
              <div key={lunes} className="sc-semana">
                <h3 className="sc-semana-title">
                  <CalendarDays size={16} aria-hidden="true" />
                  Semana del {fmtDate(lunes, { day: '2-digit', month: 'short' })} al {fmtDate(addDays(lunes, 5), { day: '2-digit', month: 'short' })}
                </h3>
                <div className="table-wrap" tabIndex={0} role="region" aria-label={`Tabla desplazable: menús de la semana del ${fmtDate(lunes, { day: '2-digit', month: 'short' })}`}>
                  <table className="table tabla-tarjetas md-tabla">
                    <caption className="sr-only">Menús de la semana del {fmtDateLong(lunes)}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Día</th>
                        {CAMPOS_MENU.map((c) => <th key={c.key} scope="col">{c.label}</th>)}
                        <th scope="col"><span className="sr-only">Acciones</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {dias.map((fila) => {
                        const f = fechaDe(fila);
                        const pasado = !menuEditable(f, hoy);
                        const t = parseDate(f).toLocaleDateString('es-EC', { weekday: 'long' });
                        return (
                          <tr key={f} className={f === hoy ? 'sc-hoy' : ''}>
                            <td className="nowrap tt-titulo">
                              <strong style={{ display: 'block' }}>
                                {t.charAt(0).toUpperCase() + t.slice(1)} {f === hoy && <span className="badge badge-primary">Hoy</span>}
                              </strong>
                              <span className="muted tiny">{fmtDate(f)}</span>
                            </td>
                            {CAMPOS_MENU.map((c) => {
                              const val = valorMenu(fila, c.col);
                              return <td key={c.key} data-label={c.label}>{val || <span className="sc-sin-definir">Sin definir</span>}</td>;
                            })}
                            <td className="tt-acciones">
                              {pasado ? (
                                <span className="sc-registrado"><Lock size={14} aria-hidden="true" /> Registrado</span>
                              ) : (
                                <div className="actions">
                                  <button type="button" className="icon-btn sm" onClick={() => cargarEnEditor(fila)} aria-label={`Editar el menú del ${fmtDateLong(f)}`} data-tip="Editar">
                                    <Pencil size={16} aria-hidden="true" />
                                  </button>
                                  <button type="button" className="icon-btn sm" onClick={() => eliminar(fila)} aria-label={`Eliminar el menú del ${fmtDateLong(f)}`} data-tip="Eliminar">
                                    <Trash2 size={16} aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}

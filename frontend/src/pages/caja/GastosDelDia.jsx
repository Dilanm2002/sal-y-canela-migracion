import { useState } from 'react';
import { Lock, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { METODOS_GASTO } from '../../components/staff/metodosGasto';
import { Persona } from '../../components/staff/TomadoPor';
import { useColorPersonal } from '../../components/staff/coloresPersonal';
import '../../components/staff/gastoForm.css';
import { Gastos } from '../../api/client';
import { Alert, EmptyState, ErrorState, Field, Spinner, useAsync, useConfirm } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { GASTO_METODO, dinero, fmtDateLong, fmtHora, num, round2 } from '../../utils/format';
import { GASTO_MAX, LIMITES, descripcionGasto, limpiar, mascaraDescripcionGasto, mascaraNumero, numero } from '../../utils/validation';

const VACIO = { descripcion: '', monto: '', categoriaId: '', metodoPago: 'efectivo' };

/**
 * Gastos del día desde Caja: registrar (descripción, monto ≤ $999.99, categoría, método) y
 * eliminar (solo los de hoy). Los pagados en efectivo se descuentan del cierre de caja.
 * `soloLectura` (día anterior, vista-cajero.js): sin formulario ni eliminar, cada gasto «Registrado».
 */
export default function GastosDelDia({ fecha, query, onCambio, soloLectura = false }) {
  const toast = useToast();
  const confirm = useConfirm();
  const categorias = useAsync(() => Gastos.categorias(), [], { clave: 'gastos:categorias' });
  const [f, setF] = useState(VACIO);
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const [borrando, setBorrando] = useState(null);

  const { data, loading, error, reload } = query;
  const lista = (data ?? []).filter((g) => String(g.gast_fecha ?? '').slice(0, 10) === fecha);
  const total = round2(lista.reduce((s, g) => s + num(g.gast_monto), 0));
  const deCaja = round2(lista.filter((g) => g.gast_metodo_pago === 'efectivo').reduce((s, g) => s + num(g.gast_monto), 0));
  const set = (k) => (v) => {
    setF((x) => ({ ...x, [k]: v }));
    // Un error se va apenas el campo queda bien (la descripción se revisa en vivo)
    setErr((e) => ({ ...e, [k]: k === 'descripcion' && e.descripcion ? descripcionGasto(v) ?? undefined : undefined, api: undefined }));
  };
  const colorDe = useColorPersonal();

  const registrar = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const e = limpiar({
      descripcion: descripcionGasto(f.descripcion),
      monto: numero(f.monto, { min: 0.01, max: GASTO_MAX, que: 'El monto' }),
    });
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await Gastos.create({
        descripcion: f.descripcion.trim(),
        monto: round2(f.monto),
        fecha,
        categoriaId: f.categoriaId || undefined,
        metodoPago: f.metodoPago,
      });
      toast(`Gasto de ${dinero(f.monto)} registrado`, 'success');
      setF(VACIO);
      reload();
      onCambio?.();
    } catch (ex) {
      setErr({ ...(ex.fieldErrors ?? {}), api: ex.message });
    } finally {
      setBusy(false);
    }
  };

  const eliminar = async (g) => {
    const ok = await confirm({
      title: '¿Eliminar gasto?',
      message: <>Se eliminará «{g.gast_descripcion}» por <strong>{dinero(g.gast_monto)}</strong>.</>,
      confirmText: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    setBorrando(g.gast_id);
    try {
      await Gastos.remove(g.gast_id);
      toast('Gasto eliminado', 'success');
      reload();
      onCambio?.();
    } catch (ex) {
      toast(ex.message, 'error');
    } finally {
      setBorrando(null);
    }
  };

  return (
    <div className={soloLectura ? '' : 'cierre-grid'}>
      {!soloLectura && (
      <form className="gasto-form2 gasto-form2--caja" onSubmit={registrar} noValidate aria-labelledby="titulo-nuevo-gasto">
        <header className="gasto-form2__head">
          <span className="gasto-form2__ico" aria-hidden="true"><ReceiptText size={18} /></span>
          <div>
            <h2 id="titulo-nuevo-gasto">Registrar gasto</h2>
            <p>Queda con la fecha y hora actuales</p>
          </div>
        </header>
        <div className="gasto-form2__body">
          {err.api && <Alert tone="danger">{err.api}</Alert>}
          <Field label="Descripción" required error={err.descripcion}>
            {(p) => (
              <input {...p} className="input" maxLength={LIMITES.descripcionGasto} value={f.descripcion} onChange={(e) => set('descripcion')(mascaraDescripcionGasto(e.target.value))}
                onBlur={() => f.descripcion.trim() && setErr((x) => ({ ...x, descripcion: descripcionGasto(f.descripcion) ?? undefined }))}
                placeholder="Ej: Gas, ingredientes, mantenimiento…" autoComplete="off" />
            )}
          </Field>
          <div className="gasto-form2__fila">
            <Field label="Monto" required hint={`Máximo ${dinero(GASTO_MAX)}`} error={err.monto}>
              {(p) => (
                <div className="gasto-form2__dinero">
                  <span aria-hidden="true">$</span>
                  <input {...p} className="input" inputMode="decimal" autoComplete="off" placeholder="0.00" value={f.monto} onChange={(e) => set('monto')(mascaraNumero(e.target.value, { enteros: 3 }))} />
                </div>
              )}
            </Field>
            <Field label="Categoría">
              {(p) => (
                <select {...p} className="select" value={f.categoriaId} onChange={(e) => set('categoriaId')(e.target.value)} disabled={categorias.loading && !categorias.data}>
                  <option value="">Sin categoría</option>
                  {(categorias.data ?? []).map((c) => <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>)}
                </select>
              )}
            </Field>
          </div>
          <fieldset className="gasto-form2__metodos">
            <legend>Método de pago</legend>
            <div className="gasto-form2__met-grid">
              {METODOS_GASTO.map(({ value, label, desc, icono: Icono }) => (
                <label key={value} className={`gasto-met gasto-met--${value}${f.metodoPago === value ? ' on' : ''}`}>
                  <input type="radio" name="caja-gasto-metodo" className="sr-only" value={value} checked={f.metodoPago === value} onChange={() => set('metodoPago')(value)} />
                  <span className="gasto-met__ico" aria-hidden="true"><Icono size={18} /></span>
                  <span className="gasto-met__txt"><strong>{label}</strong><span>{desc}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="gasto-form2__pie">
            <span className="gasto-form2__resumen" aria-live="polite">
              {Number(f.monto) > 0 ? <>Se registrará <strong>{dinero(f.monto)}</strong> en {METODOS_GASTO.find((m) => m.value === f.metodoPago)?.label.toLowerCase()}</> : 'Completa la descripción y el monto'}
            </span>
            <button type="submit" className="btn btn-primary gasto-form2__btn" disabled={busy}>
              <Plus size={18} aria-hidden="true" /> {busy ? 'Registrando…' : 'Registrar gasto'}
            </button>
          </div>
        </div>
      </form>
      )}

      <section className="card card-pad" aria-labelledby="titulo-gastos-hoy">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <h2 id="titulo-gastos-hoy" className="panel-title" style={{ margin: 0 }}>{soloLectura ? `Gastos · ${fmtDateLong(fecha)}` : 'Gastos de hoy'}</h2>
          <span className="small muted">Total <strong>{dinero(total)}</strong> · de la caja {dinero(deCaja)}</span>
        </div>
        {error && !data ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Spinner label="Cargando gastos…" />
        ) : !lista.length ? (
          soloLectura
            ? <EmptyState icon={ReceiptText} title="Sin gastos ese día">No se registraron gastos el {fmtDateLong(fecha).toLowerCase()}.</EmptyState>
            : <EmptyState icon={ReceiptText} title="Sin gastos hoy">Registra aquí las compras pagadas durante el día.</EmptyState>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {lista.map((g) => {
              const met = GASTO_METODO[g.gast_metodo_pago] ?? GASTO_METODO.efectivo;
              return (
                <li key={g.gast_id} className="gasto-fila">
                  <div style={{ minWidth: 0 }}>
                    <div className="staff-linea-nombre">{g.gast_descripcion}</div>
                    <div className="tiny muted">
                      {fmtHora(g.gast_hora)}{g.catgast_nombre ? ` · ${g.catgast_nombre}` : ''} ·{' '}
                      <span style={{ borderLeft: `3px solid ${met.color}`, paddingLeft: 4, fontWeight: 700, color: 'var(--text-2)' }}>{met.label}</span>
                      {(g.registrado_por_nombre || g.registrado_por_usuario) && (
                        <> · <Persona usuId={g.usu_id} nombre={(g.registrado_por_nombre || g.registrado_por_usuario).split(' ')[0]} colorDe={colorDe} /></>
                      )}
                    </div>
                  </div>
                  <span className="gasto-monto">{dinero(g.gast_monto)}</span>
                  {soloLectura ? (
                    <span className="tiny muted nowrap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Lock size={13} aria-hidden="true" /> Registrado
                    </span>
                  ) : (
                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => eliminar(g)}
                    disabled={borrando === g.gast_id}
                    aria-label={`Eliminar gasto ${g.gast_descripcion}`}
                    data-tip="Eliminar"
                  >
                    {borrando === g.gast_id ? <Spinner /> : <Trash2 size={16} aria-hidden="true" />}
                  </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

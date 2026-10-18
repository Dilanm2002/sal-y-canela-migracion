import { useState } from 'react';
import { Lock, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { Gastos } from '../../api/client';
import { Alert, EmptyState, ErrorState, Field, Segmented, Spinner, useAsync, useConfirm } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { GASTO_METODO, dinero, fmtDateLong, fmtHora, num, round2 } from '../../utils/format';
import { GASTO_MAX, LIMITES, limpiar, mascaraNumero, numero, texto } from '../../utils/validation';

const METODOS = Object.entries(GASTO_METODO).map(([value, { label }]) => ({ value, label }));
const VACIO = { descripcion: '', monto: '', categoriaId: '', metodoPago: 'efectivo' };

/**
 * Gastos del día desde Caja: registrar (descripción, monto ≤ $999.99, categoría, método) y
 * eliminar (solo los de hoy). Los pagados en efectivo se descuentan del cierre de caja.
 * `soloLectura` (día anterior, vista-cajero.js): sin formulario ni eliminar, cada gasto «Registrado».
 */
const AYUDA_METODO = {
  efectivo: 'Sale de la caja: se descuenta del efectivo esperado del cierre.',
  transferencia: 'Pagado por transferencia: no se descuenta de la caja.',
  externo: 'Pagado fuera de la caja (otra cuenta o persona): no se descuenta.',
};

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
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const registrar = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const e = limpiar({
      descripcion: texto(f.descripcion, { min: 2, max: LIMITES.descripcionGasto, que: 'La descripción' }),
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
      <section className="card card-pad" aria-labelledby="titulo-nuevo-gasto">
        <h2 id="titulo-nuevo-gasto" className="panel-title"><Plus size={18} aria-hidden="true" /> Registrar gasto</h2>
        <form onSubmit={registrar} noValidate className="stack">
          {err.api && <Alert tone="danger">{err.api}</Alert>}
          <Field label="Descripción" required error={err.descripcion}>
            {(p) => <input {...p} className="input" maxLength={LIMITES.descripcionGasto} value={f.descripcion} onChange={(e) => set('descripcion')(e.target.value)} placeholder="Ej. Compra de gas" autoComplete="off" />}
          </Field>
          <Field label="Monto" required hint={`Máximo ${dinero(GASTO_MAX)}`} error={err.monto}>
            {(p) => <input {...p} className="input" inputMode="decimal" autoComplete="off" placeholder="0.00" value={f.monto} onChange={(e) => set('monto')(mascaraNumero(e.target.value, { enteros: 3 }))} />}
          </Field>
          <Field label="Categoría (opcional)">
            {(p) => (
              <select {...p} className="select" value={f.categoriaId} onChange={(e) => set('categoriaId')(e.target.value)} disabled={categorias.loading && !categorias.data}>
                <option value="">Sin categoría</option>
                {(categorias.data ?? []).map((c) => <option key={c.catgast_id} value={c.catgast_id}>{c.catgast_nombre}</option>)}
              </select>
            )}
          </Field>
          {/* Método + su explicación en un bloque fijo: al cambiar de método nada se mueve */}
          <div className="gasto-metodo">
            <Segmented label="Pagado con" options={METODOS} value={f.metodoPago} onChange={set('metodoPago')} />
            <p className="hint">{AYUDA_METODO[f.metodoPago]}</p>
          </div>
          <button type="submit" className="btn btn-primary gasto-registrar" disabled={busy}>
            {busy ? <Spinner /> : <Plus size={16} aria-hidden="true" />} Registrar gasto
          </button>
        </form>
      </section>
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

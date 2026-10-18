import { useEffect, useRef, useState } from 'react';
import { Banknote, CheckCircle2, Coins, Lock, Pencil, Save, Wallet } from 'lucide-react';
import { Caja, descartarClaveIdem, newIdempotencyKey } from '../../api/client';
import { Alert, ErrorState, Field, Spinner, useAsync, useConfirm } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { addDays, dinero, fmtDateLong, fmtHora, num, round2 } from '../../utils/format';
import '../../components/staff/gastoForm.css';
import { CAJA_MAX, LIMITES, mascaraNumero, numero } from '../../utils/validation';

// localStorage (no sessionStorage) a propósito: el fondo con que se abrió la caja debe seguir ahí
// si el cajero cierra la pestaña, recarga o vuelve más tarde el mismo día en ese equipo. Se guarda
// junto con la fecha y se ignora al día siguiente (leerFondoGuardado). No es dato sensible.
const LS_FONDO = 'sc_fondo_inicial_hoy';

function leerFondoGuardado(fecha) {
  try {
    const v = JSON.parse(localStorage.getItem(LS_FONDO) ?? 'null');
    return v && v.fecha === fecha && Number.isFinite(Number(v.monto)) ? String(v.monto) : null;
  } catch {
    return null;
  }
}

function guardarFondo(fecha, monto) {
  try {
    localStorage.setItem(LS_FONDO, JSON.stringify({ fecha, monto: Number(monto) }));
    return true;
  } catch {
    return false;
  }
}

/** «+$X» / «-$X» / «$0.00». */
const conSigno = (n) => (Math.abs(n) < 0.005 ? dinero(0) : `${n > 0 ? '+' : '-'}${dinero(Math.abs(n))}`);

/**
 * Cierre de caja del día (05 §7.5): efectivo esperado = fondo + ventas en efectivo − gastos pagados
 * desde la caja. Si ya existe el cierre de hoy muestra la vista «Cerrado» con «Editar cierre».
 * `resumen` viene de GET /cash/summary (lo comparte con los KPIs de Caja y se recarga en vivo).
 * `verCuadre` (solo administrador): con false es un cierre «a ciegas»: el cajero registra el fondo y
 * el efectivo contado sin ver ventas, efectivo esperado ni diferencia (la API tampoco se los envía).
 */
export default function CierreCaja({ fecha, resumen, onCerrado, verCuadre = false }) {
  const toast = useToast();
  const confirm = useConfirm();
  const cierreQ = useAsync(() => Caja.cierre(fecha), [fecha]);
  const previoQ = useAsync(() => Caja.cierre(addDays(fecha, -1)).catch(() => null), [fecha]);
  const [editando, setEditando] = useState(false);
  const [fondo, setFondo] = useState(() => leerFondoGuardado(fecha) ?? '');
  const [contado, setContado] = useState('');
  const [notas, setNotas] = useState('');
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const idem = useRef(null);
  const tocado = useRef(false);

  const cierre = cierreQ.data;

  // Prefill del fondo: lo guardado hoy en este equipo, si no el del último cierre
  useEffect(() => {
    if (tocado.current || fondo !== '') return;
    const previo = cierre?.cierre_fondo_inicial ?? previoQ.data?.cierre_fondo_inicial;
    if (previo != null) setFondo(String(round2(previo)));
  }, [cierre, previoQ.data, fondo]);

  const efectivoVentas = round2(resumen?.ventas?.efectivo_neto);
  const gastosCaja = round2(resumen?.gastos?.efectivo);
  const fondoN = fondo === '' ? 0 : num(fondo);
  const esperado = round2(fondoN + efectivoVentas - gastosCaja);
  const diferencia = contado === '' ? null : round2(num(contado) - esperado);

  const abrirEdicion = () => {
    setFondo(String(round2(cierre.cierre_fondo_inicial)));
    setContado(String(round2(cierre.cierre_efectivo_contado)));
    setNotas(cierre.cierre_notas ?? '');
    setErr({});
    setEditando(true);
  };

  const guardarFondoLocal = () => {
    const m = numero(fondo, { min: 0, max: CAJA_MAX, que: 'El fondo inicial' });
    if (m) return setErr((e) => ({ ...e, fondo: m }));
    setErr((e) => ({ ...e, fondo: undefined }));
    if (guardarFondo(fecha, fondo)) toast('Fondo inicial guardado en este equipo', 'success');
    else toast('No se pudo guardar en este navegador', 'warning');
  };

  const cerrar = async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const e = {};
    const mf = numero(fondo, { min: 0, max: CAJA_MAX, que: 'El fondo inicial' });
    const mc = numero(contado, { min: 0, max: CAJA_MAX, que: 'El efectivo contado' });
    if (mf) e.fondo = mf;
    if (mc) e.contado = mc;
    setErr(e);
    if (Object.keys(e).length) return;

    const ok = await confirm({
      title: cierre ? '¿Actualizar el cierre de caja?' : '¿Cerrar la caja de hoy?',
      message: verCuadre ? (
        <>
          Efectivo esperado <strong>{dinero(esperado)}</strong>, contado <strong>{dinero(contado)}</strong>.{' '}
          Diferencia: <strong className={Math.abs(diferencia) < 0.005 ? 'dif-ok' : 'dif-mal'}>{conSigno(diferencia)}</strong>.
        </>
      ) : (
        <>Se registrará un fondo inicial de <strong>{dinero(fondo)}</strong> y un efectivo contado de <strong>{dinero(contado)}</strong>. El administrador revisa el cuadre.</>
      ),
      confirmText: cierre ? 'Actualizar cierre' : 'Cerrar caja',
    });
    if (!ok) return;

    setBusy(true);
    idem.current ??= newIdempotencyKey();
    try {
      await Caja.cerrar({ fecha, fondoInicial: round2(fondo), efectivoContado: round2(contado), notas: notas.trim() || undefined }, idem.current);
      idem.current = null;
      guardarFondo(fecha, fondo);
      toast('Cierre de caja guardado', 'success');
      setEditando(false);
      cierreQ.reload();
      onCerrado?.();
    } catch (ex) {
      if (descartarClaveIdem(ex)) idem.current = null;
      setErr({ ...(ex.fieldErrors ?? {}), api: ex.message });
    } finally {
      setBusy(false);
    }
  };

  if (cierreQ.error && !cierreQ.data) return <ErrorState error={cierreQ.error} onRetry={cierreQ.reload} />;
  if (cierreQ.loading && cierreQ.data == null && !cierreQ.error) return <div className="card skeleton" style={{ height: 260 }} aria-busy="true" />;

  // ── Vista «CERRADO» ──
  if (cierre && !editando) {
    const dif = num(cierre.cierre_diferencia);
    const hora = cierre.cierre_actualizado_en ?? cierre.cierre_updated_at ?? cierre.cierre_created_at;
    return (
      <section className="gasto-form2 cierre2 cierre2--cerrada" aria-labelledby="titulo-cierre">
        <header className="gasto-form2__head">
          <span className="gasto-form2__ico cierre2__ico-ok" aria-hidden="true"><CheckCircle2 size={18} /></span>
          <div>
            <h2 id="titulo-cierre">Caja cerrada</h2>
            <p>{fmtDateLong(fecha)}{hora ? ` · a las ${fmtHora(hora)}` : ''}{cierre.cerrado_por_nombre ? ` · por ${cierre.cerrado_por_nombre}` : ''}</p>
          </div>
          <span className="cierre2__estado">Cerrado</span>
        </header>
        <div className="gasto-form2__body">
        <dl className="cierre-resumen">
          <dt>Fondo inicial</dt><dd>{dinero(cierre.cierre_fondo_inicial)}</dd>
          {verCuadre && <><dt>Ventas en efectivo</dt><dd>{dinero(cierre.cierre_efectivo_ventas)}</dd></>}
          {num(cierre.cierre_gastos_caja) > 0 && (<><dt>Gastos pagados desde la caja</dt><dd>-{dinero(cierre.cierre_gastos_caja)}</dd></>)}
          {verCuadre && <><dt className="total">Efectivo esperado</dt><dd className="total">{dinero(cierre.cierre_efectivo_esperado)}</dd></>}
          <dt>Efectivo contado</dt><dd>{dinero(cierre.cierre_efectivo_contado)}</dd>
          {verCuadre && <><dt>Diferencia</dt><dd className={Math.abs(dif) < 0.005 ? 'dif-ok' : 'dif-mal'}>{conSigno(dif)}</dd></>}
        </dl>
        {cierre.cierre_notas && <p className="cierre2__nota">«{cierre.cierre_notas}»</p>}
        {verCuadre && (round2(cierre.cierre_efectivo_ventas) !== efectivoVentas || round2(cierre.cierre_gastos_caja) !== gastosCaja) && resumen && (
          <Alert tone="warning" title="Hubo movimientos después del cierre">
            Las ventas o los gastos en efectivo cambiaron. Edita el cierre para recalcularlo.
          </Alert>
        )}
        <div className="gasto-form2__pie">
          <span className="gasto-form2__resumen">Si te equivocaste al contar, puedes corregirlo.</span>
          <button type="button" className="btn" onClick={abrirEdicion}>
            <Pencil size={16} aria-hidden="true" /> Editar cierre
          </button>
        </div>
        </div>
      </section>
    );
  }

  // ── Formulario ──
  return (
    <div className={verCuadre ? 'cierre-grid' : 'cierre-grid cierre-grid--ciego'}>
      <form className="gasto-form2 cierre2" onSubmit={cerrar} noValidate aria-labelledby="titulo-cierre-form">
        <header className="gasto-form2__head">
          <span className="gasto-form2__ico" aria-hidden="true"><Wallet size={18} /></span>
          <div>
            <h2 id="titulo-cierre-form">{cierre ? 'Editar cierre de caja' : 'Cierre de caja'}</h2>
            <p>{fmtDateLong(fecha)}</p>
          </div>
        </header>
        <div className="gasto-form2__body">
          {err.api && <Alert tone="danger">{err.api}</Alert>}
          {/* Los dos montos del cierre, lado a lado y en grande */}
          <div className="cierre2__montos">
            <div className="cierre2__monto">
              <span className="cierre2__monto-ico" aria-hidden="true"><Coins size={18} /></span>
              <Field label="Fondo inicial" required hint="Lo que había en la caja al abrir." error={err.fondo}>
                {(p) => (
                  <div className="cierre2__fila">
                    <div className="gasto-form2__dinero">
                      <span aria-hidden="true">$</span>
                      <input
                        {...p}
                        className="input"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.00"
                        value={fondo}
                        onChange={(e) => { tocado.current = true; setFondo(mascaraNumero(e.target.value, { enteros: 4 })); setErr((x) => ({ ...x, fondo: undefined })); }}
                      />
                    </div>
                    <button type="button" className="icon-btn cierre2__guardar" onClick={guardarFondoLocal} aria-label="Guardar fondo inicial en este equipo" data-tip="Guardar fondo">
                      <Save size={18} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </Field>
            </div>
            <div className="cierre2__monto cierre2__monto--contado">
              <span className="cierre2__monto-ico" aria-hidden="true"><Banknote size={18} /></span>
              <Field label="Efectivo contado" required hint="Cuenta los billetes y monedas de la caja." error={err.contado}>
                {(p) => (
                  <div className="gasto-form2__dinero">
                    <span aria-hidden="true">$</span>
                    <input
                      {...p}
                      className="input"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={contado}
                      onChange={(e) => { setContado(mascaraNumero(e.target.value, { enteros: 4 })); setErr((x) => ({ ...x, contado: undefined })); }}
                    />
                  </div>
                )}
              </Field>
            </div>
          </div>
          <Field label="Notas (opcional)" hint={`${notas.length}/${LIMITES.notas}`}>
            {(p) => <textarea {...p} className="textarea" rows={2} maxLength={LIMITES.notas} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. faltó cambio de $1" />}
          </Field>
          <div className="gasto-form2__pie">
            <span className="gasto-form2__resumen" aria-live="polite">
              {contado !== '' ? <>Fondo <strong className="cierre2__res">{dinero(fondoN)}</strong> · contado <strong className="cierre2__res">{dinero(contado)}</strong></> : 'Escribe el fondo inicial y el efectivo contado'}
            </span>
            <div className="row" style={{ gap: 8 }}>
              {cierre && <button type="button" className="btn" onClick={() => setEditando(false)} disabled={busy}>Cancelar</button>}
              <button type="submit" className="btn btn-primary gasto-form2__btn" disabled={busy}>
                <Lock size={16} aria-hidden="true" /> {busy ? 'Guardando…' : cierre ? 'Guardar cierre' : 'Cerrar caja'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {verCuadre && (
      <section className="card card-pad" aria-labelledby="titulo-cuadre" aria-live="polite">
        <h2 id="titulo-cuadre" className="panel-title">Cuadre en vivo</h2>
        {!resumen ? (
          <Spinner label="Calculando…" />
        ) : (
          <>
            <dl className="cierre-resumen">
              <dt>Fondo inicial</dt><dd>{dinero(fondoN)}</dd>
              <dt>Ventas en efectivo</dt><dd>+{dinero(efectivoVentas)}</dd>
              <dt>Gastos pagados desde la caja</dt><dd>-{dinero(gastosCaja)}</dd>
              <dt className="total">Efectivo esperado</dt><dd className="total cierre-esperado">{dinero(esperado)}</dd>
              {diferencia != null && (
                <>
                  <dt>Diferencia</dt>
                  <dd className={Math.abs(diferencia) < 0.005 ? 'dif-ok' : 'dif-mal'}>{conSigno(diferencia)}</dd>
                </>
              )}
            </dl>
            {gastosCaja > 0 && <p className="hint" style={{ marginTop: 10 }}>Ya descuenta {dinero(gastosCaja)} en gastos pagados desde la caja hoy.</p>}
          </>
        )}
      </section>
      )}
    </div>
  );
}

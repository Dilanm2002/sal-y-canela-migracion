import { useMemo, useRef, useState } from 'react';
import { Banknote, CalendarRange, CheckCircle2, HandCoins, Info, Landmark, MinusCircle, PiggyBank, Wallet } from 'lucide-react';
import { Rrhh, descartarClaveIdem, newIdempotencyKey } from '../../../api/client';
import { Alert, EmptyState, ErrorState, Field, Modal, RequiredLegend, Segmented, Spinner, useAsync, useConfirm } from '../../../components/ui';
import { useToast } from '../../../context/ToastContext';
import { addDays, dinero, fmtDate, initials, num, round2, todayEc } from '../../../utils/format';
import { mascaraNumero, numero } from '../../../utils/validation';
import { Kpi, RangoFechas, SkeletonBloque, lunesDeSemana, nombreCompleto } from '../comunes';
import MovimientoModal from './MovimientoModal';

const PAGO_MAX = 99999.99;

/**
 * Cálculo de la nómina de un empleado a partir del payroll-preview (03 §17.9).
 * Igual que el estático: el adelanto a descontar no puede pasar de lo que se le debe
 * después de los descuentos (subtotal - descuentos).
 */
export function calcularNomina(emp, p) {
  const dias = num(p?.dias);
  const subtotal = round2(p?.subtotal);
  const descuentos = round2(p?.descuentos);
  const saldoAnterior = round2(p?.saldoAnterior);
  const adelantoPendiente = round2(p?.adelanto);
  const adelanto = round2(Math.min(adelantoPendiente, Math.max(subtotal - descuentos, 0)));
  const total = round2(subtotal + saldoAnterior - descuentos - adelanto);
  return {
    emp,
    dias,
    pagoDia: emp.emp_pago_dia != null ? num(emp.emp_pago_dia) : null,
    subtotal,
    descuentos,
    adelanto,
    adelantoPendiente,
    saldoAnterior,
    total,
    hayQuePagar: dias > 0 || saldoAnterior > 0.004,
  };
}

/** De qué es cada descuento de la nómina: fecha, motivo y monto. */
function DetalleDescuentos({ lista }) {
  if (!lista?.length) return null;
  return (
    <ul className="nom-descuentos" aria-label="Detalle de los descuentos">
      {lista.map((d) => (
        <li key={d.desc_id}>
          <span>{fmtDate(d.desc_fecha, { day: '2-digit', month: '2-digit' })} · {d.desc_motivo || 'Sin motivo'}</span>
          <span className="neg">-{dinero(d.desc_monto)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Pestaña Nómina: cálculo del período por empleado + registro del pago. */
export default function TabNomina({ empleados, colorDe, rango, setRango, onPagado }) {
  const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
  const { data, loading, error, reload } = useAsync(
    () =>
      valido
        // Cada empleado por separado: si uno falla (p. ej. se dio de baja mientras se cargaba) no se cae toda la nómina
        ? Promise.all([Rrhh.descuentos(rango.desde, rango.hasta).catch(() => []), ...empleados.map((e) => Rrhh.preview(e.usu_id, rango.desde, rango.hasta).then((p) => calcularNomina(e, p)).catch(() => ({ emp: e, fallo: true })))])
          // El porqué de cada descuento por pagar (multas incluidas)
          .then(([descs, ...filasNom]) => filasNom.map((f) => ({ ...f, detalleDescuentos: (descs ?? []).filter((d) => d.usu_id === f.emp.usu_id && !d.desc_aplicado) })))
        : Promise.resolve([]),
    [rango.desde, rango.hasta, empleados],
  );
  const [pagar, setPagar] = useState(null);
  const [mov, setMov] = useState(null); // { tipo, usuId }

  const filas = useMemo(() => (data ?? []).filter((f) => !f.fallo), [data]);
  const fallidos = useMemo(() => (data ?? []).filter((f) => f.fallo).map((f) => nombreCompleto(f.emp)), [data]);
  const totales = useMemo(
    () => filas.reduce((t, f) => ({ dias: t.dias + f.dias, total: t.total + (f.hayQuePagar ? f.total : 0), porPagar: t.porPagar + (f.hayQuePagar ? 1 : 0) }), { dias: 0, total: 0, porPagar: 0 }),
    [filas],
  );

  const semana = lunesDeSemana();
  const atajos = [
    { label: 'Esta semana', desde: semana, hasta: todayEc() },
    { label: 'Semana pasada', desde: addDays(semana, -7), hasta: addDays(semana, -1) },
  ];

  return (
    <>
      <div className="nom-barra">
        <div className="nom-periodo">
          <span className="nom-periodo__lbl"><CalendarRange size={16} aria-hidden="true" /> Período a pagar</span>
          <RangoFechas desde={rango.desde} hasta={rango.hasta} onChange={setRango} />
          <div className="nom-atajos" role="group" aria-label="Períodos rápidos">
            {atajos.map((a) => (
              <button key={a.label} type="button" aria-pressed={rango.desde === a.desde && rango.hasta === a.hasta} onClick={() => setRango({ desde: a.desde, hasta: a.hasta })}>{a.label}</button>
            ))}
          </div>
        </div>
        <div className="nom-acciones" role="group" aria-label="Registrar movimiento">
          <button type="button" className="nom-mov mov-descuento" onClick={() => setMov({ tipo: 'descuento', usuId: '' })}>
            <MinusCircle size={18} aria-hidden="true" /> Descuento
          </button>
          <button type="button" className="nom-mov mov-adelanto" onClick={() => setMov({ tipo: 'adelanto', usuId: '' })}>
            <HandCoins size={18} aria-hidden="true" /> Adelanto
          </button>
          <button type="button" className="nom-mov mov-saldo" onClick={() => setMov({ tipo: 'saldo', usuId: '' })}>
            <PiggyBank size={18} aria-hidden="true" /> Saldo a favor
          </button>
        </div>
      </div>

      <p className="nom-nota"><Info size={15} aria-hidden="true" /> Cuenta como día trabajado con solo marcar la entrada. Lo ya pagado (días, descuentos, adelantos) no se vuelve a sumar.</p>

      {data && filas.length > 0 && (
        <div className="pa-kpis">
          <Kpi icon={Wallet} tone="cta" value={dinero(totales.total)} label="Total a pagar" />
          <Kpi icon={Banknote} tone="brand" value={totales.porPagar} label="Empleados por pagar" />
          <Kpi icon={HandCoins} tone="info" value={totales.dias} label="Días trabajados sin pagar" />
        </div>
      )}
      {fallidos.length > 0 && (
        <Alert tone="warning">No se pudo calcular la nómina de {fallidos.join(', ')}. <button type="button" className="link-btn" onClick={reload}>Reintentar</button></Alert>
      )}

      {!valido ? null : error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={Banknote} title="No hay empleados activos">Registra empleados en el módulo Empleados para calcular su nómina.</EmptyState>
      ) : (
        <ul className="nom-grid" aria-label={`Nómina del ${fmtDate(rango.desde)} al ${fmtDate(rango.hasta)}`}>
          {filas.map((f) => (
            <li key={f.emp.usu_id} className={`nom-card${f.hayQuePagar ? '' : ' al-dia'}`}>
              <div className="nom-card__head">
                <span className="nom-card__avatar" style={colorDe ? { background: colorDe(f.emp.usu_id), color: '#fff' } : undefined} aria-hidden="true">{initials(nombreCompleto(f.emp))}</span>
                <div className="nom-card__quien">
                  <h3>{nombreCompleto(f.emp)}</h3>
                  <span>{f.emp.emp_cargo || (f.emp.roles ?? []).map((r) => r[0].toUpperCase() + r.slice(1)).join(' + ') || 'Empleado'}</span>
                </div>
                {!f.hayQuePagar && <span className="nom-card__aldia"><CheckCircle2 size={14} aria-hidden="true" /> Al día</span>}
              </div>
              <dl className="nom-card__det">
                <div><dt>Días trabajados</dt><dd>{f.dias}{f.pagoDia != null ? <span className="muted"> × {dinero(f.pagoDia)}</span> : <span className="nom-sin-pago"> · sin pago/día</span>}</dd></div>
                <div><dt>Subtotal</dt><dd>{dinero(f.subtotal)}</dd></div>
                {f.descuentos > 0 && <div><dt>Descuentos</dt><dd className="neg">−{dinero(f.descuentos)}</dd></div>}
                {f.adelanto > 0 && <div><dt>Adelanto</dt><dd className="neg">−{dinero(f.adelanto)}</dd></div>}
                {f.saldoAnterior > 0 && <div><dt>Saldo a favor</dt><dd className="pos">+{dinero(f.saldoAnterior)}</dd></div>}
              </dl>
              <DetalleDescuentos lista={f.detalleDescuentos} />
              <div className="nom-card__total"><span>Total a pagar</span><strong>{dinero(f.total)}</strong></div>
              {f.hayQuePagar ? (
                <button type="button" className="nom-card__pagar" onClick={() => setPagar(f)}>
                  <Banknote size={17} aria-hidden="true" /> Registrar pago
                </button>
              ) : (
                <p className="nom-card__nada">Nada por pagar en este período</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {pagar && (
        <PagoModal
          fila={pagar}
          rango={rango}
          onClose={() => setPagar(null)}
          onPagado={() => { setPagar(null); reload(); onPagado?.(); }}
        />
      )}
      {mov && (
        <MovimientoModal
          tipo={mov.tipo}
          empleados={empleados}
          usuIdInicial={mov.usuId}
          onClose={() => setMov(null)}
          onSaved={() => { setMov(null); reload(); }}
        />
      )}
    </>
  );
}

/** Modal «Registrar pago de nómina» con cálculo en vivo de lo que queda pendiente. */
function PagoModal({ fila, rango, onClose, onPagado }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [monto, setMonto] = useState(fila.total > 0 ? fila.total.toFixed(2) : '0.00');
  const [metodo, setMetodo] = useState('efectivo');
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const idem = useRef(null);
  const nombre = nombreCompleto(fila.emp);

  const entregado = round2(monto);
  const diferencia = round2(fila.total - entregado);

  const submit = async (e) => {
    e.preventDefault();
    const m = numero(monto, { min: 0, max: PAGO_MAX, que: 'El monto entregado' });
    if (m) { setErr({ monto: m }); return; }
    setErr({});
    const ok = await confirm({
      title: 'Registrar pago de nómina',
      message: (
        <>
          ¿Registrar el pago de <strong>{dinero(entregado)}</strong> a <strong>{nombre}</strong> por el período del {fmtDate(rango.desde)} al {fmtDate(rango.hasta)}?
          {diferencia > 0.004 && <> Quedarán <strong>{dinero(diferencia)}</strong> como saldo a favor del empleado.</>}
          {entregado > 0 && <> Se registrará como gasto «Pago empleados» pagado por <strong>{metodo}</strong>.</>}
        </>
      ),
      confirmText: 'Registrar pago',
    });
    if (!ok) return;
    idem.current ??= newIdempotencyKey();
    setSaving(true);
    try {
      await Rrhh.pagar(
        fila.emp.usu_id,
        {
          desde: rango.desde,
          hasta: rango.hasta,
          dias: fila.dias,
          subtotal: fila.subtotal,
          descuentos: fila.descuentos,
          adelanto: fila.adelanto,
          saldoAnterior: fila.saldoAnterior,
          montoEntregado: entregado,
          metodoPago: metodo,
        },
        idem.current,
      );
      idem.current = null;
      toast(entregado > 0 ? 'Pago registrado y anotado en Gastos' : 'Pago de nómina registrado', 'success');
      onPagado();
    } catch (e2) {
      if (descartarClaveIdem(e2)) idem.current = null;
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Registrar pago de nómina"
      description={`${nombre} · del ${fmtDate(rango.desde)} al ${fmtDate(rango.hasta)}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="pago-nomina-form" disabled={saving}>
            {saving ? <Spinner /> : <Banknote size={16} aria-hidden="true" />} Registrar pago
          </button>
        </>
      }
    >
      <form id="pago-nomina-form" className="stack" onSubmit={submit} noValidate>
        <RequiredLegend />
        {err.api && <Alert tone="danger">{err.api}</Alert>}
        <div className="nomina-resumen" aria-label="Resumen del cálculo">
          <div className="row-between"><span>Días trabajados</span><span>{fila.dias}{fila.pagoDia != null ? ` × ${dinero(fila.pagoDia)}` : ''}</span></div>
          <div className="row-between"><span>Subtotal</span><span>{dinero(fila.subtotal)}</span></div>
          {fila.descuentos > 0 && <div className="row-between"><span>Descuentos</span><span className="neg">-{dinero(fila.descuentos)}</span></div>}
          <DetalleDescuentos lista={fila.detalleDescuentos} />
          {fila.adelanto > 0 && (
            <div className="row-between">
              <span>Adelanto{fila.adelantoPendiente > fila.adelanto + 0.004 ? ` (de ${dinero(fila.adelantoPendiente)} pendiente)` : ''}</span>
              <span className="neg">-{dinero(fila.adelanto)}</span>
            </div>
          )}
          {fila.saldoAnterior > 0 && <div className="row-between"><span>Saldo anterior a favor</span><span className="pos">+{dinero(fila.saldoAnterior)}</span></div>}
          <div className="row-between total"><span>Total a pagar</span><span>{dinero(fila.total)}</span></div>
        </div>
        <Field label="Monto entregado (USD)" required error={err.monto ?? err.montoEntregado} hint="Si entregas menos, la diferencia queda como saldo a favor del empleado.">
          {(p) => (
            <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={monto}
              onChange={(e) => { setMonto(mascaraNumero(e.target.value, { enteros: 5 })); setErr((x) => ({ ...x, monto: null })); }} />
          )}
        </Field>
        <div className="nom-metodo">
          <span className="nom-metodo__lbl">Método de pago</span>
          <Segmented
            label="Método de pago"
            value={metodo}
            onChange={setMetodo}
            options={[
              { value: 'efectivo', label: <span className="pago-met"><Banknote size={16} aria-hidden="true" /> Efectivo</span> },
              { value: 'transferencia', label: <span className="pago-met"><Landmark size={16} aria-hidden="true" /> Transferencia</span> },
            ]}
          />
          <span className="nom-metodo__nota">Se anota en Gastos como «Pago empleados»{metodo === 'efectivo' ? ' y sale de la caja del día' : ''}.</span>
        </div>
        <p className="small" aria-live="polite">
          {diferencia > 0.004 ? (
            <span className="nomina-dif-mal">Quedará pendiente: {dinero(diferencia)}</span>
          ) : diferencia < -0.004 ? (
            <span className="nomina-dif-ok">Se entrega {dinero(-diferencia)} más de lo calculado.</span>
          ) : (
            <span className="nomina-dif-ok">Pago completo.</span>
          )}
        </p>
      </form>
    </Modal>
  );
}

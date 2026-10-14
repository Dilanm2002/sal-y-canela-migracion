import { useMemo, useRef, useState } from 'react';
import { Banknote, HandCoins, MinusCircle, PiggyBank, Wallet } from 'lucide-react';
import { Rrhh, descartarClaveIdem, newIdempotencyKey } from '../../../api/client';
import { Alert, EmptyState, ErrorState, Field, Modal, RequiredLegend, Spinner, useAsync, useConfirm } from '../../../components/ui';
import { useToast } from '../../../context/ToastContext';
import { dinero, fmtDate, num, round2 } from '../../../utils/format';
import { mascaraNumero, numero } from '../../../utils/validation';
import { Kpi, RangoFechas, SkeletonBloque, Tabla, nombreCompleto } from '../comunes';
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

/** Pestaña Nómina: cálculo del período por empleado + registro del pago. */
export default function TabNomina({ empleados, rango, setRango, onPagado }) {
  const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
  const { data, loading, error, reload } = useAsync(
    () =>
      valido
        ? Promise.all(empleados.map((e) => Rrhh.preview(e.usu_id, rango.desde, rango.hasta).then((p) => calcularNomina(e, p))))
        : Promise.resolve([]),
    [rango.desde, rango.hasta, empleados],
  );
  const [pagar, setPagar] = useState(null);
  const [mov, setMov] = useState(null); // { tipo, usuId }

  const filas = useMemo(() => data ?? [], [data]);
  const totales = useMemo(
    () => filas.reduce((t, f) => ({ dias: t.dias + f.dias, total: t.total + (f.hayQuePagar ? f.total : 0), porPagar: t.porPagar + (f.hayQuePagar ? 1 : 0) }), { dias: 0, total: 0, porPagar: 0 }),
    [filas],
  );

  return (
    <>
      <div className="adm-toolbar" style={{ alignItems: 'flex-end' }}>
        <RangoFechas desde={rango.desde} hasta={rango.hasta} onChange={setRango} />
        <div className="row pa-toolbar-end" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setMov({ tipo: 'descuento', usuId: '' })}>
            <MinusCircle size={16} aria-hidden="true" /> Descuento
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setMov({ tipo: 'adelanto', usuId: '' })}>
            <HandCoins size={16} aria-hidden="true" /> Adelanto
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setMov({ tipo: 'saldo', usuId: '' })}>
            <PiggyBank size={16} aria-hidden="true" /> Saldo a favor
          </button>
        </div>
      </div>

      <Alert tone="info">
        Cuenta como día trabajado con solo marcar la entrada. Los días, descuentos y adelantos ya pagados no se vuelven a sumar aunque el período los incluya.
      </Alert>

      {data && (
        <div className="pa-kpis" style={{ marginTop: 16 }}>
          <Kpi icon={Wallet} tone="cta" value={dinero(totales.total)} label="Total a pagar" />
          <Kpi icon={Banknote} tone="brand" value={totales.porPagar} label="Empleados por pagar" />
          <Kpi icon={HandCoins} tone="info" value={totales.dias} label="Días trabajados sin pagar" />
        </div>
      )}

      {!valido ? null : error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={Banknote} title="No hay empleados activos">Registra empleados en el módulo Empleados para calcular su nómina.</EmptyState>
      ) : (
        <Tabla caption={`Nómina del ${fmtDate(rango.desde)} al ${fmtDate(rango.hasta)}`}>
          <thead>
            <tr>
              <th scope="col">Empleado</th>
              <th scope="col" className="num">Días</th>
              <th scope="col" className="num">Pago/día</th>
              <th scope="col" className="num">Subtotal</th>
              <th scope="col" className="num">Descuentos</th>
              <th scope="col" className="num">Adelanto</th>
              <th scope="col" className="num">Saldo a favor</th>
              <th scope="col" className="num">Total a pagar</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.emp.usu_id}>
                <td><strong>{nombreCompleto(f.emp)}</strong></td>
                <td className="num">{f.dias}</td>
                <td className="num">{f.pagoDia != null ? dinero(f.pagoDia) : <span className="muted">Sin definir</span>}</td>
                <td className="num">{dinero(f.subtotal)}</td>
                <td className="num pa-money-neg">{f.descuentos > 0 ? `-${dinero(f.descuentos)}` : <span className="muted">—</span>}</td>
                <td className="num pa-money-neg">{f.adelanto > 0 ? `-${dinero(f.adelanto)}` : <span className="muted">—</span>}</td>
                <td className="num pa-money-pos">{f.saldoAnterior > 0 ? `+${dinero(f.saldoAnterior)}` : <span className="muted">—</span>}</td>
                <td className="num"><strong className="nomina-dif-ok">{dinero(f.total)}</strong></td>
                <td>
                  {f.hayQuePagar ? (
                    <button type="button" className="btn btn-sm btn-primary nowrap" onClick={() => setPagar(f)}>
                      <Banknote size={16} aria-hidden="true" /> Registrar pago
                    </button>
                  ) : (
                    <span className="muted small">Nada por pagar</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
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
        },
        idem.current,
      );
      idem.current = null;
      toast('Pago de nómina registrado', 'success');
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

import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, History } from 'lucide-react';
import { Asistencia, Rrhh } from '../../../api/client';
import { EmptyState, ErrorState, Spinner, useAsync } from '../../../components/ui';
import { dinero, fmtDate, fmtHora, num, todayEc } from '../../../utils/format';
import { BotonBuscar, EmpleadoSelect, mismosFiltros, RangoFechas, SkeletonBloque, Tabla, fmtFechaTs } from '../comunes';
import { fmtDiaCorto, horasTrabajadas } from './Asistencia';

const COLS = 11;

/** Pestaña Historial de pagos: lo que ya se pagó, con la asistencia del período al expandir. */
export default function TabPagos({ empleados, nombreDe, version }) {
  const hoy = todayEc();
  // Lo que se está eligiendo (borrador) y lo que se aplicó con «Buscar»
  const [borrador, setBorrador] = useState({ usuId: '', desde: hoy, hasta: hoy });
  const [aplicado, setAplicado] = useState(borrador);
  const rango = aplicado;
  const usuId = aplicado.usuId;
  const validoB = borrador.desde && borrador.hasta && borrador.desde <= borrador.hasta;
  const buscar = () => validoB && setAplicado(borrador);
  const [abierto, setAbierto] = useState(null);
  const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
  const { data, loading, error, reload } = useAsync(
    () => (valido ? Rrhh.pagos(rango.desde, rango.hasta) : Promise.resolve([])),
    [rango.desde, rango.hasta, version],
  );

  const filas = useMemo(() => (data ?? []).filter((p) => !usuId || p.usu_id === usuId), [data, usuId]);
  const totalEntregado = filas.reduce((s, p) => s + num(p.pago_monto_entregado), 0);
  const totalPendiente = filas.reduce((s, p) => s + num(p.pago_diferencia), 0);

  return (
    <>
      <div className="adm-toolbar pa-filtros" style={{ alignItems: 'flex-end' }} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') buscar(); }}>
        <div className="pa-emp">
          <EmpleadoSelect empleados={empleados} value={borrador.usuId} onChange={(v) => setBorrador((b) => ({ ...b, usuId: v }))} todos />
        </div>
        <RangoFechas desde={borrador.desde} hasta={borrador.hasta} onChange={(r) => setBorrador((b) => ({ ...b, ...r }))} />
        <BotonBuscar onClick={buscar} pendiente={!mismosFiltros(borrador, aplicado)} disabled={!validoB} />
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={History} title="Sin pagos en ese período">Todavía no se ha registrado ningún pago de nómina en esas fechas.</EmptyState>
      ) : (
        <Tabla caption="Historial de pagos de nómina" className="tabla-tarjetas">
          <thead>
            <tr>
              <th scope="col">Registrado</th>
              <th scope="col">Empleado</th>
              <th scope="col">Período pagado</th>
              <th scope="col" className="num">Días</th>
              <th scope="col" className="num">Subtotal</th>
              <th scope="col" className="num">Descuentos</th>
              <th scope="col" className="num">Adelanto</th>
              <th scope="col" className="num">Saldo anterior</th>
              <th scope="col" className="num">Total calculado</th>
              <th scope="col" className="num">Entregado</th>
              <th scope="col" className="num">Quedó pendiente</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((p) => {
              const abiertoAqui = abierto === p.pago_id;
              const desc = num(p.pago_descuentos);
              const adel = num(p.pago_adelanto);
              const ant = num(p.pago_saldo_anterior);
              const dif = num(p.pago_diferencia);
              const detalleId = `pago-det-${p.pago_id}`;
              return (
                <Fragment key={p.pago_id}>
                  <tr>
                    <td className="nowrap" data-label="Registrado">{fmtFechaTs(p.created_at ?? p.pago_fecha) || fmtDate(p.pago_hasta)}</td>
                    <td className="tt-titulo" data-label="Empleado">{nombreDe(p.usu_id, p)}</td>
                    <td className="nowrap" data-label="Período pagado">{fmtDate(p.pago_desde)} – {fmtDate(p.pago_hasta)}</td>
                    <td className="num" data-label="Días">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-expanded={abiertoAqui}
                        aria-controls={detalleId}
                        aria-label={`${p.pago_dias} días: ${abiertoAqui ? 'ocultar' : 'ver'} asistencia del período`}
                        data-tip="Ver asistencia del período"
                        onClick={() => setAbierto(abiertoAqui ? null : p.pago_id)}
                      >
                        {p.pago_dias} {abiertoAqui ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                      </button>
                    </td>
                    <td className="num" data-label="Subtotal">{dinero(p.pago_subtotal)}</td>
                    <td className="num pa-money-neg" data-label="Descuentos">{desc > 0 ? `-${dinero(desc)}` : '—'}</td>
                    <td className="num pa-money-neg" data-label="Adelanto">{adel > 0 ? `-${dinero(adel)}` : '—'}</td>
                    <td className="num pa-money-pos" data-label="Saldo anterior">{ant > 0 ? `+${dinero(ant)}` : '—'}</td>
                    <td className="num" data-label="Total calculado">{dinero(p.pago_total_calculado)}</td>
                    <td className="num" data-label="Entregado"><strong className="nomina-dif-ok">{dinero(p.pago_monto_entregado)}</strong></td>
                    <td className={`num${dif > 0.004 ? ' pa-money-neg' : ''}`} data-label="Quedó pendiente">{dif > 0.004 ? dinero(dif) : '—'}</td>
                  </tr>
                  {abiertoAqui && (
                    <tr id={detalleId}>
                      <td colSpan={COLS} className="tt-detalle" style={{ background: 'var(--cream)' }}>
                        <AsistenciaPeriodo usuId={p.usu_id} desde={p.pago_desde} hasta={p.pago_hasta} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={9} className="tt-titulo">Totales del período</td>
              <td className="num" data-label="Entregado">{dinero(totalEntregado)}</td>
              <td className="num" data-label="Quedó pendiente">{totalPendiente > 0.004 ? dinero(totalPendiente) : '—'}</td>
            </tr>
          </tfoot>
        </Tabla>
      )}
    </>
  );
}

/** Asistencia de un empleado en el período de un pago (se carga al expandir la fila). */
function AsistenciaPeriodo({ usuId, desde, hasta }) {
  const { data, loading, error } = useAsync(() => Asistencia.list(String(desde).slice(0, 10), String(hasta).slice(0, 10)), [usuId, desde, hasta]);
  if (error) return <p className="small pa-money-neg" style={{ margin: 0 }}>No se pudo cargar la asistencia.</p>;
  if (loading && !data) return <Spinner label="Cargando asistencia…" />;
  const regs = (data ?? []).filter((a) => a.usu_id === usuId && a.asis_entrada).sort((a, b) => String(a.asis_fecha).localeCompare(String(b.asis_fecha)));
  if (!regs.length) return <p className="small muted" style={{ margin: 0 }}>Sin registros de asistencia en este período.</p>;
  return (
    <div>
      <strong className="small">Asistencia de este período</strong>
      <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {regs.map((r) => (
          <li key={r.asis_id}>
            {fmtDiaCorto(r.asis_fecha)}: {fmtHora(r.asis_entrada)} – {r.asis_salida ? fmtHora(r.asis_salida) : 'sin salida'}
            {horasTrabajadas(r.asis_entrada, r.asis_salida) ? ` (${horasTrabajadas(r.asis_entrada, r.asis_salida)})` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

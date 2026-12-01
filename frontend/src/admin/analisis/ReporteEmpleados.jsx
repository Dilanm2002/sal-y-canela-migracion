/**
 * Admin › Reportes › Empleados: días trabajados y horas por empleado en un rango de fechas,
 * con el total de horas al final y exportable a Excel (mismo estilo de marca que los demás reportes).
 * Usa GET /attendance?desde&hasta (rrhh:gestionar) y la lista de empleados.
 */
import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, Clock, Download, FileText, MinusCircle, Timer, UserRound, Users } from 'lucide-react';
import { Asistencia, Empleados, Rrhh } from '../../api/client';
import { EmptyState, ErrorState, useAsync } from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { dinero, fmtDate, fmtHora, num, todayEc } from '../../utils/format';
import { BotonBuscar, EmpleadoSelect, Kpi, RangoFechas, SkeletonBloque, Tabla, esEmpleadoActivo, mismosFiltros, nombreCompleto, useIdsEmpleados } from '../personas/comunes';
import { exportarEmpleadosExcel } from './empleadosExcel';
import { exportarEmpleadosPdf } from './empleadosPdf';

/** Minutos trabajados de un registro (null si falta la entrada o la salida). */
export const minutosDe = (a) => {
  if (!a?.asis_entrada || !a?.asis_salida) return null;
  return Math.max(Math.round((new Date(a.asis_salida) - new Date(a.asis_entrada)) / 60000), 0);
};
/** «8 h 05 min» / «45 min». */
export const textoHoras = (min) => {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};
const primeroDeMes = (hoy = todayEc()) => `${hoy.slice(0, 8)}01`;
// «jue 01/10/2026»: corto y exacto para leerlo como tabla también en el celular
const fmtDia = (s) => `${fmtDate(s, { weekday: 'short' }).replace('.', '')} ${fmtDate(s, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;

export default function ReporteEmpleados() {
  const toast = useToast();
  const emp = useAsync(() => Empleados.list(), [], { clave: 'empleados' });
  const todos = useMemo(() => emp.data ?? [], [emp.data]);
  // El administrador no marca asistencia: solo el personal
  const empleados = useMemo(
    () => todos.filter(esEmpleadoActivo),
    [todos],
  );
  const activos = useIdsEmpleados(empleados);
  const nombres = useMemo(() => new Map(todos.map((e) => [e.usu_id, nombreCompleto(e)])), [todos]);
  const nombreDe = useCallback((usuId, fila) => nombres.get(usuId) || nombreCompleto(fila) || 'Empleado eliminado', [nombres]);

  // Filtros: se editan en el borrador y se aplican con «Buscar» (como en Recursos Humanos)
  const inicial = { usuId: '', desde: primeroDeMes(), hasta: todayEc() };
  const [borrador, setBorrador] = useState(inicial);
  const [aplicado, setAplicado] = useState(inicial);
  const validoB = borrador.desde && borrador.hasta && borrador.desde <= borrador.hasta;
  const buscar = () => { if (validoB) setAplicado(borrador); };

  const { data, loading, error, reload } = useAsync(
    () => Asistencia.list(aplicado.desde, aplicado.hasta),
    [aplicado.desde, aplicado.hasta],
  );

  // Multas y descuentos del período, con su motivo
  const desc = useAsync(() => Rrhh.descuentos(aplicado.desde, aplicado.hasta, aplicado.usuId || undefined), [aplicado.desde, aplicado.hasta, aplicado.usuId]);
  const descuentos = useMemo(
    () => (desc.data ?? [])
      .filter((d) => activos.has(d.usu_id))
      .map((d) => ({ ...d, nombre: nombreDe(d.usu_id, d) }))
      .sort((a, b) => String(b.desc_fecha).localeCompare(String(a.desc_fecha))),
    [desc.data, activos, nombreDe],
  );
  const totalDescuentos = descuentos.reduce((s, d) => s + num(d.desc_monto), 0);

  const filas = useMemo(
    () => (data ?? [])
      // Solo empleados activos
      .filter((a) => a.asis_entrada && activos.has(a.usu_id) && (!aplicado.usuId || a.usu_id === aplicado.usuId))
      .map((a) => ({ ...a, nombre: nombreDe(a.usu_id, a), minutos: minutosDe(a) }))
      .sort((a, b) => String(a.asis_fecha).localeCompare(String(b.asis_fecha)) || a.nombre.localeCompare(b.nombre, 'es')),
    [data, aplicado.usuId, nombreDe, activos],
  );
  const totalMin = filas.reduce((s, a) => s + (a.minutos ?? 0), 0);
  const completos = filas.filter((a) => a.minutos != null);
  const sinSalida = filas.length - completos.length;
  const promedio = completos.length ? Math.round(totalMin / completos.length) : 0;
  // Con «Todos»: resumen por empleado (días y horas de cada uno)
  const porEmpleado = useMemo(() => {
    if (aplicado.usuId) return [];
    const m = new Map();
    for (const a of filas) {
      const r = m.get(a.usu_id) ?? { usuId: a.usu_id, nombre: a.nombre, dias: 0, minutos: 0, sinSalida: 0 };
      r.dias += 1;
      r.minutos += a.minutos ?? 0;
      if (a.minutos == null) r.sinSalida += 1;
      m.set(a.usu_id, r);
    }
    return [...m.values()].sort((a, b) => b.minutos - a.minutos || a.nombre.localeCompare(b.nombre, 'es'));
  }, [filas, aplicado.usuId]);

  const elegido = aplicado.usuId ? nombreDe(aplicado.usuId) : 'Todos los empleados';
  const [exportando, setExportando] = useState(false);
  const exportar = async () => {
    setExportando(true);
    try {
      await exportarEmpleadosExcel({ empleado: elegido, todos: !aplicado.usuId, desde: aplicado.desde, hasta: aplicado.hasta, filas, porEmpleado, totalMin, sinSalida, descuentos });
      toast('Excel descargado', 'success');
    } catch (e) {
      toast(e?.message || 'No se pudo generar el Excel', 'error');
    } finally {
      setExportando(false);
    }
  };

  // PDF: se genera aquí mismo y baja directo a «Descargas» (sin pestañas ni diálogo de impresión)
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const exportarPdf = async () => {
    setGenerandoPdf(true);
    try {
      await exportarEmpleadosPdf({ empleado: elegido, todos: !aplicado.usuId, desde: aplicado.desde, hasta: aplicado.hasta, filas, porEmpleado, totalMin, sinSalida, descuentos });
      toast('PDF descargado', 'success');
    } catch (e) {
      toast(e?.message || 'No se pudo generar el PDF', 'error');
    } finally {
      setGenerandoPdf(false);
    }
  };

  return (
    <section className="rep-emp" aria-labelledby="rep-emp-titulo">
      <h2 id="rep-emp-titulo" className="sr-only">Reporte de empleados</h2>

      <div className="rep-emp__filtros" onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') buscar(); }}>
        <div className="rep-emp__emp">
          <EmpleadoSelect empleados={empleados} value={borrador.usuId} onChange={(v) => setBorrador((b) => ({ ...b, usuId: v }))} todos />
        </div>
        <RangoFechas desde={borrador.desde} hasta={borrador.hasta} max={todayEc()} onChange={(r) => setBorrador((b) => ({ ...b, ...r }))} />
        <div className="rep-emp__botones">
          <BotonBuscar onClick={buscar} pendiente={!mismosFiltros(borrador, aplicado)} disabled={!validoB} />
          <button type="button" className="btn rep-emp__excel" onClick={exportar} disabled={(!filas.length && !descuentos.length) || exportando}>
            <Download size={16} aria-hidden="true" /> {exportando ? 'Generando…' : 'Exportar Excel'}
          </button>
          <button type="button" className="btn rep-emp__excel" onClick={exportarPdf} disabled={(!filas.length && !descuentos.length) || generandoPdf}>
            <FileText size={16} aria-hidden="true" /> {generandoPdf ? 'Generando…' : 'Descargar PDF'}
          </button>
        </div>
      </div>

      <p className="rep-emp__contexto">
        <UserRound size={15} aria-hidden="true" /> <strong>{elegido}</strong> · del {fmtDate(aplicado.desde)} al {fmtDate(aplicado.hasta)}
      </p>

      {(error && !data) || (emp.error && !emp.data) ? (
        <ErrorState error={error || emp.error} onRetry={() => { reload(); emp.reload(); }} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={CalendarCheck} title="Sin días trabajados en ese período">
          Elige otro empleado o amplía las fechas. Los días se registran cuando el empleado marca su entrada.
        </EmptyState>
      ) : (
        <>
          <div className="adm-kpi-grid rep-emp__kpis">
            <Kpi icon={CalendarCheck} tone="brand" value={filas.length} label="Días trabajados" />
            <Kpi icon={Timer} tone="cin" value={textoHoras(totalMin) || '0 min'} label="Total de horas" note={`${(totalMin / 60).toFixed(2)} h`} />
            <Kpi icon={Clock} tone="ok" value={textoHoras(promedio) || '—'} label="Promedio por día" note="Días con salida marcada" />
            {sinSalida > 0 && <Kpi icon={AlertTriangle} tone="warn" value={sinSalida} label="Sin salida marcada" note="No suman horas" />}
          </div>

          {porEmpleado.length > 1 && (
            <div className="rep-emp__bloque">
              <h3><Users size={17} aria-hidden="true" /> Resumen por empleado</h3>
              <Tabla caption="Días y horas por empleado" className="rep-emp__tabla">
                <thead>
                  <tr>
                    <th scope="col">Empleado</th>
                    <th scope="col" className="num">Días</th>
                    <th scope="col" className="num">Horas</th>
                    <th scope="col" className="num">Sin salida</th>
                  </tr>
                </thead>
                <tbody>
                  {porEmpleado.map((r) => (
                    <tr key={r.usuId}>
                      <td><strong>{r.nombre}</strong></td>
                      <td data-label="Días" className="num">{r.dias}</td>
                      <td data-label="Horas" className="num rep-emp__horas">{textoHoras(r.minutos) || '0 min'}</td>
                      <td data-label="Sin salida" className="num">{r.sinSalida || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </Tabla>
            </div>
          )}

          <div className="rep-emp__bloque">
            <h3><CalendarCheck size={17} aria-hidden="true" /> Días trabajados</h3>
            <Tabla caption={`Días trabajados de ${elegido}`} className="rep-emp__tabla">
              <thead>
                <tr>
                  {!aplicado.usuId && <th scope="col">Empleado</th>}
                  <th scope="col">Día</th>
                  <th scope="col">Entrada</th>
                  <th scope="col">Salida</th>
                  <th scope="col" className="num">Horas</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((a) => (
                  <tr key={a.asis_id}>
                    {!aplicado.usuId && <td><strong>{a.nombre}</strong></td>}
                    <td className="nowrap rep-emp__dia">{fmtDia(a.asis_fecha)}</td>
                    <td data-label="Entrada" className="nowrap">{fmtHora(a.asis_entrada)}</td>
                    <td data-label="Salida" className="nowrap">{a.asis_salida ? fmtHora(a.asis_salida) : <span className="badge badge-warning">Sin salida</span>}</td>
                    <td data-label="Horas" className="num nowrap rep-emp__horas">{a.minutos != null ? textoHoras(a.minutos) : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="rep-emp__total">
                  <th scope="row" colSpan={aplicado.usuId ? 3 : 4}>Total · {filas.length} {filas.length === 1 ? 'día' : 'días'}</th>
                  <td data-label="Total de horas" className="num nowrap">{textoHoras(totalMin) || '0 min'}</td>
                </tr>
              </tfoot>
            </Tabla>
          </div>
        </>
      )}

      {descuentos.length > 0 && (
        <div className="rep-emp__bloque">
          <h3><MinusCircle size={17} aria-hidden="true" /> Multas y descuentos</h3>
          <Tabla caption={`Multas y descuentos de ${elegido}`} className="rep-emp__tabla">
            <thead>
              <tr>
                <th scope="col">Día</th>
                {!aplicado.usuId && <th scope="col">Empleado</th>}
                <th scope="col">Motivo</th>
                <th scope="col">En nómina</th>
                <th scope="col" className="num">Monto</th>
              </tr>
            </thead>
            <tbody>
              {descuentos.map((d) => (
                <tr key={d.desc_id}>
                  <td className="nowrap rep-emp__dia">{fmtDia(d.desc_fecha)}</td>
                  {!aplicado.usuId && <td><strong>{d.nombre}</strong></td>}
                  <td>{d.desc_motivo || <span className="muted">Sin motivo</span>}</td>
                  <td className="nowrap">{d.desc_aplicado ? 'Descontado' : 'Por descontar'}</td>
                  <td className="num nowrap">-{dinero(d.desc_monto)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="rep-emp__total">
                <th scope="row" colSpan={aplicado.usuId ? 3 : 4}>Total · {descuentos.length} {descuentos.length === 1 ? 'registro' : 'registros'}</th>
                <td className="num nowrap">-{dinero(totalDescuentos)}</td>
              </tr>
            </tfoot>
          </Tabla>
        </div>
      )}
    </section>
  );
}

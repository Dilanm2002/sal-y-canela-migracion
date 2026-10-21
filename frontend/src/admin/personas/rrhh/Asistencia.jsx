import { useMemo, useState } from 'react';
import { CalendarCheck, CalendarDays, Clock, UserCheck } from 'lucide-react';
import { Asistencia } from '../../../api/client';
import { EmptyState, ErrorState, useAsync } from '../../../components/ui';
import { fmtDate, fmtHora } from '../../../utils/format';
import { BotonBuscar, EmpleadoSelect, Kpi, RangoFechas, SkeletonBloque, Tabla, mismosFiltros } from '../comunes';

/** «8 h 15 min» entre dos timestamps ISO; vacío si falta la salida. */
export function horasTrabajadas(entrada, salida) {
  if (!entrada || !salida) return '';
  const min = Math.max(Math.round((new Date(salida) - new Date(entrada)) / 60000), 0);
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
}

export const fmtDiaCorto = (s) => fmtDate(s, { weekday: 'short', day: '2-digit', month: '2-digit' });

/** Pestaña Asistencia: registros de entrada y salida del período (por defecto la semana laboral actual). */
export default function TabAsistencia({ empleados, nombreDe, rango, setRango }) {
  // Solo empleados activos
  const activos = useMemo(() => new Set((empleados ?? []).map((e) => e.usu_id)), [empleados]);
  const [usuId, setUsuId] = useState('');
  const [borrador, setBorrador] = useState({ usuId: '', desde: rango.desde, hasta: rango.hasta });
  const aplicado = { usuId, desde: rango.desde, hasta: rango.hasta };
  const validoB = borrador.desde && borrador.hasta && borrador.desde <= borrador.hasta;
  const buscar = () => {
    if (!validoB) return;
    setUsuId(borrador.usuId);
    setRango({ desde: borrador.desde, hasta: borrador.hasta });
  };
  const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
  const { data, loading, error, reload } = useAsync(
    () => (valido ? Asistencia.list(rango.desde, rango.hasta) : Promise.resolve([])),
    [rango.desde, rango.hasta],
  );

  const filas = useMemo(
    () =>
      (data ?? [])
        .filter((a) => activos.has(a.usu_id) && (!usuId || a.usu_id === usuId))
        .sort((a, b) => String(b.asis_fecha).localeCompare(String(a.asis_fecha)) || nombreDe(a.usu_id, a).localeCompare(nombreDe(b.usu_id, b), 'es')),
    [data, usuId, nombreDe, activos],
  );
  const conEntrada = filas.filter((a) => a.asis_entrada);
  const sinSalida = conEntrada.filter((a) => !a.asis_salida).length;
  const porPagar = conEntrada.filter((a) => !a.asis_pagado).length;
  const personas = new Set(conEntrada.map((a) => a.usu_id)).size;

  return (
    <>
      <div className="adm-toolbar pa-filtros" style={{ alignItems: 'flex-end' }} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') buscar(); }}>
        <div className="pa-emp">
          <EmpleadoSelect empleados={empleados} value={borrador.usuId} onChange={(v) => setBorrador((b) => ({ ...b, usuId: v }))} todos />
        </div>
        <RangoFechas desde={borrador.desde} hasta={borrador.hasta} onChange={(r) => setBorrador((b) => ({ ...b, ...r }))} />
        <BotonBuscar onClick={buscar} pendiente={!mismosFiltros(borrador, aplicado)} disabled={!validoB} />
      </div>

      {data && (
        <div className="pa-kpis">
          <Kpi icon={CalendarCheck} tone="brand" value={conEntrada.length} label="Días registrados" />
          <Kpi icon={UserCheck} tone="ok" value={personas} label="Empleados con asistencia" />
          <Kpi icon={Clock} tone="warn" value={sinSalida} label="Sin salida marcada" />
          <Kpi icon={CalendarDays} tone="cta" value={porPagar} label="Días por pagar" />
        </div>
      )}

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={CalendarCheck} title="Sin asistencia en ese período">
          Los empleados marcan su entrada y salida desde el botón «Marcar asistencia» del encabezado.
        </EmptyState>
      ) : (
        <Tabla caption="Asistencia de los empleados">
          <thead>
            <tr>
              <th scope="col">Empleado</th>
              <th scope="col">Día</th>
              <th scope="col">Entrada</th>
              <th scope="col">Salida</th>
              <th scope="col">Tiempo</th>
              <th scope="col">Pago</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((a) => (
              <tr key={a.asis_id}>
                <td>{nombreDe(a.usu_id, a)}</td>
                <td className="nowrap">{fmtDiaCorto(a.asis_fecha)}</td>
                <td className="nowrap">{fmtHora(a.asis_entrada) || <span className="muted">—</span>}</td>
                <td className="nowrap">
                  {a.asis_salida ? fmtHora(a.asis_salida) : a.asis_entrada ? <span className="badge badge-warning">Sin salida</span> : <span className="muted">—</span>}
                </td>
                <td className="nowrap">{horasTrabajadas(a.asis_entrada, a.asis_salida) || <span className="muted">—</span>}</td>
                <td>
                  <span className={`badge ${a.asis_pagado ? 'badge-success' : 'badge-warning'}`}>{a.asis_pagado ? 'Pagado' : 'Pendiente'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </>
  );
}

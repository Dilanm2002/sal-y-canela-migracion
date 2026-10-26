import { useMemo } from 'react';
import { Field } from '../../components/ui';
import { TZ, addDays, parseDate, todayEc } from '../../utils/format';
import { Search } from 'lucide-react';
import EmpleadoPicker from './EmpleadoPicker';
import './personas.css';

/** "Nombre Apellido" de una fila con usu_nombre / usu_apellido. */
export const nombreCompleto = (r) => `${r?.usu_nombre ?? ''}${r?.usu_apellido ? ` ${r.usu_apellido}` : ''}`.trim();

/** Lunes de la semana de una fecha AAAA-MM-DD (como _lunesDeSemana del estático). */
export function lunesDeSemana(s = todayEc()) {
  const dia = parseDate(s).getDay(); // 0 = domingo
  return addDays(s, dia === 0 ? -6 : 1 - dia);
}

/** Fecha (en hora de Ecuador) de un timestamp ISO: «13 oct 2026». */
export const fmtFechaTs = (iso) =>
  iso ? new Date(iso).toLocaleDateString('es-EC', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }) : '';

/** Normaliza texto para búsquedas sin tildes ni mayúsculas. */
export { sinAcentos as normalizar } from '../../utils/format';

// Kpi, Tabla y SkeletonBloque viven en admin/kit.jsx (compartidos por todo el panel)
export { Kpi, SkeletonBloque, Tabla } from '../kit';

/** Par de fechas Desde / Hasta. Si desde > hasta se marca el error en «Hasta». */
export function RangoFechas({ desde, hasta, onChange, max }) {
  const error = desde && hasta && desde > hasta ? '«Hasta» no puede ser anterior a «Desde»' : null;
  return (
    <div className="pa-rango">
      <Field label="Desde">
        {(p) => <input {...p} type="date" className="input" value={desde} max={max} onChange={(e) => onChange({ desde: e.target.value, hasta })} />}
      </Field>
      <Field label="Hasta" error={error}>
        {(p) => <input {...p} type="date" className="input" value={hasta} max={max} onChange={(e) => onChange({ desde, hasta: e.target.value })} />}
      </Field>
    </div>
  );
}

/**
 * «Buscar»: los filtros (empleado, fechas) se aplican al tocarlo, no al cambiar cada uno.
 * `pendiente`: hay cambios sin aplicar (el botón se destaca para que se note).
 */
export function BotonBuscar({ onClick, pendiente, disabled }) {
  return (
    <button type="button" className={`btn btn-primary pa-buscar${pendiente ? ' pendiente' : ''}`} onClick={onClick} disabled={disabled}>
      <Search size={18} aria-hidden="true" /> Buscar
    </button>
  );
}

/** Igualdad simple de filtros { usuId, desde, hasta }. */
export const mismosFiltros = (a, b) => a.usuId === b.usuId && a.desde === b.desde && a.hasta === b.hasta;

/** Selector de empleado (usu_id). `todos` agrega la opción «Todos los empleados». */
export function EmpleadoSelect({ empleados, value, onChange, todos = false, label = 'Empleado', required, error }) {
  return (
    <Field label={label} required={required} error={error}>
      {(p) => (
        <EmpleadoPicker
          empleados={empleados}
          value={value}
          onChange={onChange}
          todos={todos}
          id={p.id}
          invalid={p['aria-invalid']}
          describedBy={p['aria-describedby']}
          required={required}
        />
      )}
    </Field>
  );
}

/** Empleado que se gestiona en RRHH y reportes: activo y no administrador. */
export const esEmpleadoActivo = (e) => e.emp_activo !== false && e.usu_activo !== false && !(e.roles ?? []).includes('administrador');

/** Conjunto de usu_id de una lista de empleados (para filtrar filas de asistencia, saldos, etc.). */
export function useIdsEmpleados(empleados) {
  return useMemo(() => new Set((empleados ?? []).map((e) => e.usu_id)), [empleados]);
}

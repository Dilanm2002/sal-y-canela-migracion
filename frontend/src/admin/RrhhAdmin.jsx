/**
 * Admin › Recursos Humanos (04 §7.11, 03 §17.9, plantilla 02 §8.2).
 * Pestañas: Asistencia, Adelantos, Saldos pendientes, Descuentos, Nómina (preview + pago) e Historial de pagos.
 * Ojo: RRHH trabaja con usu_id (no emp_id).
 */
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banknote, CalendarCheck, HandCoins, History, MinusCircle, PiggyBank } from 'lucide-react';
import { Empleados } from '../api/client';
import { ErrorState, useAsync } from '../components/ui';
import { addDays, coloresPorPersona, todayEc } from '../utils/format';
import { SkeletonBloque, lunesDeSemana, nombreCompleto } from './personas/comunes';
import TabAsistencia from './personas/rrhh/Asistencia';
import { TabDescuentos, TabSaldos } from './personas/rrhh/Movimientos';
import TabNomina from './personas/rrhh/Nomina';
import TabPagos from './personas/rrhh/Pagos';

const TABS = [
  { value: 'asistencia', label: 'Asistencia', icon: CalendarCheck },
  { value: 'adelantos', label: 'Adelantos', icon: HandCoins },
  { value: 'saldos', label: 'Saldos pendientes', icon: PiggyBank },
  { value: 'descuentos', label: 'Descuentos', icon: MinusCircle },
  { value: 'nomina', label: 'Nómina', icon: Banknote },
  { value: 'pagos', label: 'Historial de pagos', icon: History },
];

/** Semana laboral actual (lunes a viernes), igual que el estático. */
const semanaLaboral = () => {
  const lunes = lunesDeSemana();
  return { desde: lunes, hasta: addDays(lunes, 4) };
};

export default function RrhhAdmin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'asistencia';
  const cambiarTab = (v) => setParams(v === 'asistencia' ? {} : { tab: v }, { replace: true });
  const { data, loading, error, reload } = useAsync(() => Empleados.list(), [], { clave: 'empleados' });
  // Asistencia arranca en hoy-hoy (como los demás filtros); Nómina en la semana laboral, que es lo que se paga
  const [rangoAsis, setRangoAsis] = useState(() => ({ desde: todayEc(), hasta: todayEc() }));
  const [rango, setRango] = useState(semanaLaboral);
  const [version, setVersion] = useState(0);

  const todos = useMemo(() => data ?? [], [data]);
  // Mismo color por persona que en Empleados (repartido sobre todos, no solo los activos)
  const colorDe = useMemo(() => coloresPorPersona((data ?? []).map((e) => e.usu_id)), [data]);
  const activos = useMemo(
    () => todos.filter((e) => e.emp_activo !== false && e.usu_activo !== false && !(e.roles ?? []).includes('administrador')),
    [todos],
  );
  const nombres = useMemo(() => new Map(todos.map((e) => [e.usu_id, nombreCompleto(e)])), [todos]);
  const nombreDe = useCallback(
    (usuId, fila) => nombres.get(usuId) || nombreCompleto(fila) || 'Empleado eliminado',
    [nombres],
  );

  return (
    <>
      <div className="tabs pa-tabs" role="group" aria-label="Secciones de Recursos Humanos">
        {TABS.map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" className="tab" aria-pressed={tab === value} onClick={() => cambiarTab(value)}>
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : tab === 'asistencia' ? (
        <TabAsistencia empleados={activos} nombreDe={nombreDe} rango={rangoAsis} setRango={setRangoAsis} />
      ) : tab === 'adelantos' ? (
        <TabSaldos key="adelanto" tipo="adelanto" empleados={activos} nombreDe={nombreDe} />
      ) : tab === 'saldos' ? (
        <TabSaldos key="saldo" tipo="saldo" empleados={activos} nombreDe={nombreDe} />
      ) : tab === 'descuentos' ? (
        <TabDescuentos empleados={activos} nombreDe={nombreDe} />
      ) : tab === 'nomina' ? (
        <TabNomina empleados={activos} colorDe={colorDe} rango={rango} setRango={setRango} onPagado={() => setVersion((v) => v + 1)} />
      ) : (
        <TabPagos empleados={todos} nombreDe={nombreDe} version={version} />
      )}
    </>
  );
}

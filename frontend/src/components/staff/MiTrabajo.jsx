import { useMemo, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, Clock, HandCoins, MinusCircle } from 'lucide-react';
import { Asistencia } from '../../api/client';
import { EmptyState, ErrorState, useAsync } from '../ui';
import { dinero, fechaLocalISO, fmtDate, fmtHora, num, parseDate, rangoMes, todayEc } from '../../utils/format';
import './mi-trabajo.css';

/** Minutos entre entrada y salida (null si falta la salida). */
const minutos = (a) => (a.entrada && a.salida ? Math.max(0, Math.round((new Date(a.salida) - new Date(a.entrada)) / 60000)) : null);
const textoHoras = (min) => (min == null ? '—' : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
/** «jue 05/11»: corto y sin ambigüedad en el celular. */
const dia = (s) => `${fmtDate(s, { weekday: 'short' }).replace('.', '')} ${fmtDate(s, { day: '2-digit', month: '2-digit' })}`;

/**
 * Perfil del empleado › Mi trabajo: lo que la persona puede ver de sí misma en un mes: días trabajados
 * con entrada y salida, multas y descuentos con su motivo, y montos a favor. A propósito NO muestra
 * su pago por día ni cuánto gana (eso es del administrador).
 */
export default function MiTrabajo() {
  const hoy = todayEc();
  const [mes, setMes] = useState(0); // 0 = este mes, -1 = el anterior…
  const [desde, hasta] = useMemo(() => {
    const d = parseDate(hoy);
    d.setDate(1);
    d.setMonth(d.getMonth() + mes);
    return rangoMes(fechaLocalISO(d));
  }, [hoy, mes]);
  const titulo = (() => { const t = parseDate(desde).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); })();

  const { data, loading, error, reload } = useAsync(() => Asistencia.mia(desde, hasta > hoy ? hoy : hasta), [desde, hasta]);
  const asistencias = data?.asistencias ?? [];
  const descuentos = data?.descuentos ?? [];
  const aFavor = data?.aFavor ?? [];
  const totalMin = asistencias.reduce((t, a) => t + (minutos(a) ?? 0), 0);
  const porDescontar = descuentos.filter((d) => !d.descontado).reduce((t, d) => t + num(d.monto), 0);
  const pendienteFavor = aFavor.reduce((t, s) => t + num(s.pendiente), 0);

  return (
    <section className="mt" aria-labelledby="mt-titulo">
      <header className="mt__head">
        <h2 id="mt-titulo">Mi trabajo</h2>
        <div className="mt__mes" role="group" aria-label="Mes">
          <button type="button" onClick={() => setMes((m) => m - 1)} aria-label="Mes anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <span aria-live="polite">{titulo}</span>
          <button type="button" onClick={() => setMes((m) => m + 1)} disabled={mes >= 0} aria-label="Mes siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
      </header>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="mt__skel" aria-busy="true" aria-label="Cargando tu información" />
      ) : (
        <>
          <dl className="mt__kpis">
            <div className="mt__kpi"><dt><CalendarCheck size={16} aria-hidden="true" /> Días trabajados</dt><dd>{asistencias.length}</dd></div>
            <div className="mt__kpi"><dt><Clock size={16} aria-hidden="true" /> Horas</dt><dd>{textoHoras(totalMin)}</dd></div>
            <div className={`mt__kpi${porDescontar > 0 ? ' mt__kpi--neg' : ''}`}><dt><MinusCircle size={16} aria-hidden="true" /> Multas por descontar</dt><dd>{dinero(porDescontar)}</dd></div>
            <div className={`mt__kpi${pendienteFavor > 0 ? ' mt__kpi--pos' : ''}`}><dt><HandCoins size={16} aria-hidden="true" /> A tu favor</dt><dd>{dinero(pendienteFavor)}</dd></div>
          </dl>

          <div className="mt__bloque">
            <h3>Días trabajados</h3>
            {asistencias.length ? (
              <table className="mt__tabla">
                <caption className="sr-only">Días trabajados en {titulo}</caption>
                <thead><tr><th scope="col">Día</th><th scope="col">Entrada</th><th scope="col">Salida</th><th scope="col" className="num">Horas</th></tr></thead>
                <tbody>
                  {asistencias.map((a) => (
                    <tr key={a.fecha}>
                      <td className="nowrap">{dia(a.fecha)}</td>
                      <td className="nowrap">{fmtHora(a.entrada)}</td>
                      <td className="nowrap">{a.salida ? fmtHora(a.salida) : <span className="mt__falta">Sin marcar</span>}</td>
                      <td className="num nowrap">{textoHoras(minutos(a))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <EmptyState icon={CalendarCheck} title="Sin días trabajados este mes">Los días aparecen cuando marcas tu entrada.</EmptyState>
            )}
          </div>

          <div className="mt__dos">
          <div className="mt__bloque">
            <h3>Multas y descuentos</h3>
            {descuentos.length ? (
              <table className="mt__tabla">
                <caption className="sr-only">Multas y descuentos de {titulo}</caption>
                <thead><tr><th scope="col">Día</th><th scope="col">Motivo</th><th scope="col" className="num">Monto</th></tr></thead>
                <tbody>
                  {descuentos.map((d) => (
                    <tr key={d.id}>
                      <td className="nowrap">{dia(d.fecha)}</td>
                      <td>
                        {d.motivo || 'Sin motivo'}
                        <span className={`mt__estado ${d.descontado ? 'hecho' : ''}`}>{d.descontado ? 'Ya descontado' : 'Por descontar'}</span>
                      </td>
                      <td className="num nowrap mt__neg">-{dinero(d.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt__vacio">Sin multas ni descuentos este mes.</p>
            )}
          </div>

          <div className="mt__bloque">
            <h3>Montos a favor</h3>
            {aFavor.length ? (
              <table className="mt__tabla">
                <caption className="sr-only">Montos a tu favor</caption>
                <thead><tr><th scope="col">Día</th><th scope="col">Motivo</th><th scope="col" className="num">Monto</th></tr></thead>
                <tbody>
                  {aFavor.map((s) => (
                    <tr key={s.id}>
                      <td className="nowrap">{dia(s.fecha)}</td>
                      <td>
                        {s.motivo || 'Saldo a favor'}
                        <span className={`mt__estado ${num(s.pendiente) > 0 ? 'favor' : 'hecho'}`}>
                          {num(s.pendiente) > 0 ? `Por cobrar ${dinero(s.pendiente)}` : 'Ya cobrado'}
                        </span>
                      </td>
                      <td className="num nowrap mt__pos">+{dinero(s.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="mt__vacio">No tienes montos a favor.</p>
            )}
          </div>
          </div>
        </>
      )}
    </section>
  );
}

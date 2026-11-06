import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { Asistencia } from '../../api/client';
import { useCanal } from '../../context/RealtimeContext';
import { EVENTO_ASISTENCIA } from '../../utils/avisos';
import { ErrorState, useAsync } from '../ui';
import { addDays, dinero, fechaLocalISO, fmtDate, fmtHora, num, parseDate, rangoMes, todayEc, TZ } from '../../utils/format';
import './mi-trabajo.css';

/** Minutos entre entrada y salida (null si falta la salida). */
const minutos = (a) => (a.entrada && a.salida ? Math.max(0, Math.round((new Date(a.salida) - new Date(a.entrada)) / 60000)) : null);
const horas = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
/** «jue 5»: corto y sin ambigüedad dentro del mes que se está viendo. */
const diaCorto = (s) => `${fmtDate(s, { weekday: 'short' }).replace('.', '')} ${Number(s.slice(8, 10))}`;
const LETRAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const diaMes = (s) => fmtDate(s, { day: 'numeric', month: 'short' }).replace('.', '');
/** «del 2 al 6 nov» (o «del 30 oct al 3 nov»). */
const periodo = (d, h) => `del ${d.slice(5, 7) === h.slice(5, 7) ? Number(d.slice(8, 10)) : diaMes(d)} al ${diaMes(h)}`;

/**
 * La semana de pago: los días trabajados que faltan por pagar. Cuando el administrador paga la nómina
 * queda «Semana pagada» y el contador vuelve a cero para la siguiente. Nunca muestra montos.
 */
function SemanaPago({ semana, ultimoPago }) {
  const dias = semana?.dias ?? 0;
  if (dias > 0) {
    return (
      <div className="mt-semana" role="status">
        <Clock size={22} aria-hidden="true" />
        <p>
          <strong>Semana en curso</strong>
          {dias} {dias === 1 ? 'día trabajado' : 'días trabajados'} por pagar{semana.desde ? `, desde el ${fmtDate(semana.desde, { weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '')}` : ''}.
          {ultimoPago && <small>Última semana pagada: {periodo(ultimoPago.desde, ultimoPago.hasta)}.</small>}
        </p>
      </div>
    );
  }
  if (ultimoPago) {
    const pagadaEl = new Date(ultimoPago.fecha).toLocaleDateString('es-EC', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short' }).replace('.', '');
    return (
      <div className="mt-semana pagada" role="status">
        <CheckCircle2 size={22} aria-hidden="true" />
        <p>
          <strong>Semana pagada</strong>
          Tu semana {periodo(ultimoPago.desde, ultimoPago.hasta)} se pagó el {pagadaEl}. La nueva semana empieza con tu próxima entrada.
        </p>
      </div>
    );
  }
  return (
    <div className="mt-semana" role="status">
      <Clock size={22} aria-hidden="true" />
      <p><strong>Semana en curso</strong>Todavía no tienes días por pagar. Se cuentan desde tu próxima entrada.</p>
    </div>
  );
}

/**
 * Perfil del empleado › Mi trabajo. Lo que la persona ve de sí misma en un mes:
 * - la tarjeta de asistencia (el mes como la tarjeta que se marca en el reloj): días trabajados llenos,
 *   días con multa marcados; al tocar un día se resalta su entrada y salida en la lista;
 * - los días con entrada, salida y horas;
 * - un estado de cuenta con multas (−) y montos a favor (+), con su motivo y fecha.
 * A propósito no muestra su pago por día ni cuánto gana (eso es del administrador).
 */
export default function MiTrabajo({ nombre, rol }) {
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
  useCanal('notifications:new', reload); // p. ej. le pagaron la semana o le llegó una multa
  useCanal('attendance:mine', reload); // marcó entrada o salida en otro dispositivo
  useEffect(() => {
    window.addEventListener(EVENTO_ASISTENCIA, reload);
    return () => window.removeEventListener(EVENTO_ASISTENCIA, reload);
  }, [reload]);
  const asistencias = useMemo(() => data?.asistencias ?? [], [data]);
  const porDia = useMemo(() => new Map(asistencias.map((a) => [String(a.fecha).slice(0, 10), a])), [asistencias]);
  const multasPorDia = useMemo(() => new Set((data?.descuentos ?? []).map((d) => String(d.fecha).slice(0, 10))), [data]);
  const totalMin = asistencias.reduce((t, a) => t + (minutos(a) ?? 0), 0);

  // Estado de cuenta: multas (−) y montos a favor (+), del más reciente al más antiguo
  const movimientos = useMemo(() => [
    ...(data?.descuentos ?? []).map((d) => ({ id: `d${d.id}`, fecha: String(d.fecha).slice(0, 10), motivo: d.motivo || 'Descuento', monto: -num(d.monto), estado: d.descontado ? 'Ya descontado' : 'Por descontar', abierto: !d.descontado })),
    ...(data?.aFavor ?? []).map((s) => ({ id: `s${s.id}`, fecha: String(s.fecha).slice(0, 10), motivo: s.motivo || 'Saldo a favor', monto: num(s.monto), estado: num(s.pendiente) > 0 ? `Por cobrar ${dinero(s.pendiente)}` : 'Ya cobrado', abierto: num(s.pendiente) > 0 })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha)), [data]);
  const porDescontar = movimientos.filter((m) => m.monto < 0 && m.abierto).reduce((t, m) => t - m.monto, 0);
  const aFavor = (data?.aFavor ?? []).reduce((t, s) => t + num(s.pendiente), 0);

  // Celdas del mes, empezando en lunes
  const celdas = useMemo(() => {
    const inicio = (parseDate(desde).getDay() + 6) % 7;
    const lista = Array.from({ length: inicio }, () => null);
    for (let f = desde; f <= hasta; f = addDays(f, 1)) lista.push(f);
    return lista;
  }, [desde, hasta]);

  const [marcado, setMarcado] = useState(null);
  const filas = useRef({});
  const verDia = (f) => {
    setMarcado(f);
    filas.current[f]?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  };

  return (
    <section className="mt" aria-labelledby="mt-titulo">
      <header className="mt__cab">
        <div>
          <h1 id="mt-titulo">Mi trabajo</h1>
          <p className="mt__quien">{nombre}{rol ? `, ${rol.toLowerCase()}` : ''}</p>
        </div>
        <div className="mt__mes" role="group" aria-label="Mes">
          <button type="button" onClick={() => { setMes((m) => m - 1); setMarcado(null); }} aria-label="Mes anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
          <span aria-live="polite">{titulo}</span>
          <button type="button" onClick={() => { setMes((m) => m + 1); setMarcado(null); }} disabled={mes >= 0} aria-label="Mes siguiente"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
      </header>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <div className="mt__skel" aria-busy="true" aria-label="Cargando tu información" />
      ) : (
        <>
          <SemanaPago semana={data?.semana} ultimoPago={data?.ultimoPago} />

          {/* Tarjeta de asistencia */}
          <div className="mt-tarjeta">
            <div className="mt-tarjeta__resumen">
              <p><strong>{asistencias.length}</strong> {asistencias.length === 1 ? 'día trabajado' : 'días trabajados'}</p>
              <p><strong>{horas(totalMin)}</strong> en total</p>
            </div>
            <div className="mt-tarjeta__grid" role="group" aria-label={`Días de ${titulo}`}>
              {LETRAS.map((l, i) => <span key={`l${i}`} className="mt-tarjeta__letra" aria-hidden="true">{l}</span>)}
              {celdas.map((f, i) => {
                if (!f) return <span key={`v${i}`} aria-hidden="true" />;
                const a = porDia.get(f);
                const multa = multasPorDia.has(f);
                const etiqueta = `${fmtDate(f, { weekday: 'long', day: 'numeric' })}: ${a ? `entrada ${fmtHora(a.entrada)}${a.salida ? `, salida ${fmtHora(a.salida)}` : ', sin salida'}${a.pagado ? ', pagado' : ', por pagar'}` : 'no trabajado'}${multa ? ', con multa' : ''}`;
                const clase = `mt-tarjeta__dia${a ? ' trabajado' : ''}${a?.pagado ? ' pagado' : ''}${f === hoy ? ' hoy' : ''}${f > hoy ? ' futuro' : ''}${marcado === f ? ' marcado' : ''}`;
                return a ? (
                  <button key={f} type="button" className={clase} onClick={() => verDia(f)} aria-label={etiqueta}>
                    {Number(f.slice(8, 10))}{multa && <span className="mt-tarjeta__multa" aria-hidden="true" />}
                  </button>
                ) : (
                  <span key={f} className={clase} aria-label={etiqueta} role="img">
                    {Number(f.slice(8, 10))}{multa && <span className="mt-tarjeta__multa" aria-hidden="true" />}
                  </span>
                );
              })}
            </div>
            <p className="mt-tarjeta__leyenda">
              <span><i className="trabajado" aria-hidden="true" /> Por pagar</span>
              <span><i className="pagado" aria-hidden="true" /> Pagado</span>
              <span><i className="multa" aria-hidden="true" /> Con multa</span>
            </p>
          </div>

          {/* Días con entrada y salida */}
          <div className="mt-bloque">
            <h2>Entradas y salidas</h2>
            {asistencias.length ? (
              <table className="mt-tabla">
                <caption className="sr-only">Entradas y salidas de {titulo}</caption>
                <thead><tr><th scope="col">Día</th><th scope="col">Entrada</th><th scope="col">Salida</th><th scope="col" className="num">Horas</th></tr></thead>
                <tbody>
                  {asistencias.map((a) => {
                    const f = String(a.fecha).slice(0, 10);
                    const min = minutos(a);
                    return (
                      <tr key={f} ref={(el) => { filas.current[f] = el; }} className={marcado === f ? 'marcado' : ''}>
                        <td className="nowrap">{diaCorto(f)}</td>
                        <td className="nowrap">{fmtHora(a.entrada)}</td>
                        <td className="nowrap">{a.salida ? fmtHora(a.salida) : <span className="mt-falta">Sin marcar</span>}</td>
                        <td className="num nowrap">{min == null ? '—' : horas(min)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="mt-vacio"><CalendarCheck size={18} aria-hidden="true" /> Este mes todavía no marcaste entrada. Tus días aparecen aquí al marcarla.</p>
            )}
          </div>

          {/* Estado de cuenta: multas y montos a favor */}
          <div className="mt-bloque">
            <h2>Multas y montos a favor</h2>
            {movimientos.length ? (
              <>
                <ul className="mt-cuenta">
                  {movimientos.map((m) => (
                    <li key={m.id} className={m.monto < 0 ? 'menos' : 'mas'}>
                      <span className="mt-cuenta__fecha">{diaCorto(m.fecha)}<small>{fmtDate(m.fecha, { month: 'short' }).replace('.', '')}</small></span>
                      <span className="mt-cuenta__motivo">
                        {m.motivo}
                        <span className={`mt-cuenta__estado${m.abierto ? '' : ' cerrado'}`}>{m.estado}</span>
                      </span>
                      <span className="mt-cuenta__monto">{m.monto < 0 ? '−' : '+'}{dinero(Math.abs(m.monto))}</span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-cuenta__totales">
                  <div><dt>Por descontar</dt><dd className="menos">{porDescontar > 0 ? `−${dinero(porDescontar)}` : dinero(0)}</dd></div>
                  <div><dt>A tu favor</dt><dd className="mas">{dinero(aFavor)}</dd></div>
                </dl>
              </>
            ) : (
              <p className="mt-vacio">No tienes multas ni montos a favor este mes.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

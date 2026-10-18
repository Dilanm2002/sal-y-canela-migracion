/**
 * Control de Caja del día seleccionado (05 §8.9, `_renderCuadreCaja`). Solo pestaña «Hoy».
 * GET /reports/cuadre?fecha= → { pedidos[], gastos[], cierre } (ver comentario de normalizar()).
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownUp, Ban, Check, CheckCircle2, Clock, Lock, Monitor, X } from 'lucide-react';
import { Caja, Reportes } from '../../api/client';
import { ErrorState } from '../../components/ui';
import { METODO_COLOR, fmtHora, num } from '../../utils/format';
import { desglosePorMetodo, dineroSigno, mesaDe, metodoDePedido, pagosDe, metodoNombre } from './comun';

const ROL_CUADRE = { cajero: 'Caja', mesero: 'Mesero', usuario: 'Cliente', administrador: 'Admin', cocinero: 'Cocina', invitado: 'Invitado' };
const ORDEN_METODOS = ['Efectivo', 'Transferencia', 'Tarjeta de crédito', 'Tarjeta de débito'];
const PRIORIDAD = { Efectivo: 0, Transferencia: 1, 'Tarjeta de crédito': 2, 'Tarjeta de débito': 3 };
const prioridadMetodo = (m) => (m?.startsWith('Mixto') ? 4 : PRIORIDAD[m] ?? 99);

/**
 * Acepta la forma acordada `{ pedidos, gastos, cierre }` y, por tolerancia, un arreglo plano de pedidos.
 * `cierre === undefined` significa que el endpoint no lo trae: se pide a GET /cash/close.
 */
function normalizar(data) {
  if (Array.isArray(data)) return { pedidos: data, gastos: [], cierre: undefined };
  return {
    pedidos: data?.pedidos ?? [],
    gastos: Array.isArray(data?.gastos) ? data.gastos : [],
    cierre: data && 'cierre' in data ? data.cierre : undefined,
  };
}

function RolPill({ rol, nombre }) {
  if (!nombre && !rol) return '—';
  const r = rol || 'usuario';
  return (
    <span className="nowrap">
      <span className={`rol-pill ${r}`}>{ROL_CUADRE[r] ?? r}</span> {nombre ?? ''}
    </span>
  );
}

function Estado({ estado }) {
  if (estado === 'cobrado') return <span className="cuadre-estado cobrado"><Check size={15} aria-hidden="true" /> Cobrado</span>;
  if (estado === 'anulado') return <span className="cuadre-estado anulado"><X size={15} aria-hidden="true" /> Anulado</span>;
  return <span className="cuadre-estado pendiente"><Clock size={15} className="reloj-vivo" aria-hidden="true" /> Pendiente</span>;
}

function CierreEstado({ cierre, labelDia }) {
  if (!cierre) {
    return (
      <div className="cierre-estado">
        <h4><Lock size={16} aria-hidden="true" /> Cierre de caja — {labelDia}</h4>
        <p className="muted small" style={{ margin: 0 }}>Todavía no se ha cerrado la caja de este día. El cierre lo hace el cajero desde su panel.</p>
      </div>
    );
  }
  const dif = num(cierre.cierre_diferencia);
  const gastos = num(cierre.cierre_gastos_caja);
  // cierres_caja solo tiene `cierre_created_at` (BASE-DATOS-COMPLETA.sql); el resto son formas toleradas
  const hora = cierre.cierre_created_at ?? cierre.cierre_hora ?? cierre.cierre_actualizado_en ?? cierre.cierre_creado_en ?? cierre.created_at;
  const cuadra = Math.abs(dif) < 0.005;
  return (
    <div className="cierre-estado cerrado">
      <h4><CheckCircle2 size={16} aria-hidden="true" style={{ color: 'var(--success)' }} /> CERRADO — {labelDia}</h4>
      <dl className="cuadre-datos">
        <div><dt>Fondo inicial</dt><dd>${num(cierre.cierre_fondo_inicial).toFixed(2)}</dd></div>
        <div><dt>Ventas en efectivo</dt><dd>${num(cierre.cierre_efectivo_ventas).toFixed(2)}</dd></div>
        {gastos > 0 && <div><dt>Gastos de caja</dt><dd>−${gastos.toFixed(2)}</dd></div>}
        <div><dt>Efectivo esperado</dt><dd>${num(cierre.cierre_efectivo_esperado).toFixed(2)}</dd></div>
        <div><dt>Efectivo contado</dt><dd>${num(cierre.cierre_efectivo_contado).toFixed(2)}</dd></div>
        <div>
          <dt>Diferencia</dt>
          <dd className={`cierre-dif ${cuadra ? 'an-ok' : 'an-bad'}`}>
            {cuadra ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            {dif > 0 ? '+' : dif < 0 ? '-' : ''}${Math.abs(dif).toFixed(2)}
            <small>{cuadra ? 'cuadra' : dif > 0 ? 'sobrante' : 'faltante'}</small>
          </dd>
        </div>
      </dl>
      <p className="cierre-pie">
        Cerrado por <strong>{cierre.cerrado_por_nombre ?? '—'}</strong>{hora ? ` a las ${fmtHora(hora)}` : ''}
        {cierre.cierre_notas ? ` — "${cierre.cierre_notas}"` : ''}
      </p>
    </div>
  );
}

export default function CuadreCaja({ fecha, labelDia, cobrados, version }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [agrupado, setAgrupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setError(null);
    (async () => {
      try {
        const d = normalizar(await Reportes.cuadre(fecha));
        if (d.cierre === undefined) d.cierre = await Caja.cierre(fecha).catch(() => null);
        if (vivo) setData(d);
      } catch (e) {
        if (vivo) setError(e);
      }
    })();
    return () => { vivo = false; };
  }, [fecha, version]);

  const calc = useMemo(() => {
    if (!data) return null;
    const todos = data.pedidos;
    const cobr = todos.filter((p) => p.ped_estado === 'cobrado');
    const pend = todos.filter((p) => p.ped_estado === 'pendiente' || p.ped_estado === 'en_proceso');
    const anul = todos.filter((p) => p.ped_estado === 'anulado');
    const diferencia = todos.length - cobr.length - anul.length;
    // Método por pedido: de sus pagos; si el cuadre no los trae, de los cobrados del período
    const metodoPeriodo = new Map((cobrados ?? []).map((p) => [p.ped_id, metodoDePedido(p)]));
    const metodoDe = (p) => (pagosDe(p).length ? metodoDePedido(p) : metodoPeriodo.get(p.ped_id));
    const pm = desglosePorMetodo(cobrados ?? []);
    const gpm = { efectivo: { total: 0, cantidad: 0 }, transferencia: { total: 0, cantidad: 0 } };
    for (const g of data.gastos) {
      const b = gpm[g.gast_metodo_pago];
      if (b) { b.total += num(g.gast_monto); b.cantidad += 1; }
    }
    const tarjetas = {
      total: (pm['Tarjeta de crédito']?.total || 0) + (pm['Tarjeta de débito']?.total || 0),
      cantidad: (pm['Tarjeta de crédito']?.cantidad || 0) + (pm['Tarjeta de débito']?.cantidad || 0),
    };
    const otros = Object.entries(pm).filter(([m]) => !ORDEN_METODOS.includes(m) && m !== 'Mixto');
    const pills = [
      { lbl: 'Efectivo en caja', color: METODO_COLOR.Efectivo, ...pm.Efectivo },
      { lbl: 'Transferencia', color: METODO_COLOR.Transferencia, ...pm.Transferencia },
      { lbl: 'Tarjetas', color: 'var(--brown-dark)', ...tarjetas },
      ...(pm.Mixto ? [{ lbl: 'Mixto (informativo)', color: '#a8441a', ...pm.Mixto }] : []),
      ...otros.map(([m, info]) => ({ lbl: m, color: 'var(--muted)', ...info })),
      ...(gpm.efectivo.cantidad ? [{ lbl: 'Gastos de caja', color: 'var(--danger)', total: -gpm.efectivo.total, cantidad: gpm.efectivo.cantidad }] : []),
      ...(gpm.transferencia.cantidad ? [{ lbl: 'Gastos por transferencia', color: 'var(--danger)', total: -gpm.transferencia.total, cantidad: gpm.transferencia.cantidad }] : []),
    ];
    const filas = agrupado
      ? [...todos].sort((a, b) => prioridadMetodo(metodoDe(a)) - prioridadMetodo(metodoDe(b)) || String(a.ped_hora ?? '').localeCompare(String(b.ped_hora ?? '')))
      : todos;
    return { todos, cobr, pend, anul, diferencia, pills, filas, metodoDe };
  }, [data, cobrados, agrupado]);

  if (error) return <section className="card cuadre"><ErrorState error={error} /></section>;
  if (!calc) return <div className="skeleton" style={{ height: 260, marginBottom: 22 }} />;

  const { todos, cobr, pend, anul, diferencia, pills, filas, metodoDe } = calc;
  return (
    <section className="card cuadre an-section" aria-labelledby="cuadre-titulo">
      <h3 className="cuadre-header" id="cuadre-titulo"><Monitor size={18} aria-hidden="true" /> Control de Caja — {labelDia}</h3>
      <div className="cuadre-kpis">
        <div className="cuadre-kpi"><div className="cuadre-kpi__val">{todos.length}</div><div className="cuadre-kpi__lbl">Pedidos creados</div></div>
        <div className="cuadre-kpi"><div className="cuadre-kpi__val an-ok"><CheckCircle2 size={18} aria-hidden="true" /> {cobr.length}</div><div className="cuadre-kpi__lbl">Cobrados por caja</div></div>
        <div className="cuadre-kpi"><div className={`cuadre-kpi__val ${pend.length > 0 ? 'an-bad' : 'an-ok'}`}>{pend.length > 0 ? <AlertTriangle size={18} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />} {pend.length}</div><div className="cuadre-kpi__lbl">Pendientes de cobro</div></div>
        <div className="cuadre-kpi"><div className="cuadre-kpi__val" style={{ color: 'var(--muted)' }}>{anul.length}</div><div className="cuadre-kpi__lbl">Anulados</div></div>
        <div className="cuadre-kpi">
          <div className={`cuadre-kpi__val ${diferencia > 0 ? 'an-bad' : 'an-ok'}`}>
            {diferencia > 0 ? <><AlertTriangle size={18} aria-hidden="true" /> {diferencia}</> : <><Check size={18} aria-hidden="true" /> 0</>}
          </div>
          <div className="cuadre-kpi__lbl">Diferencia{diferencia > 0 ? ' · sin cerrar' : ' · cuadra'}</div>
        </div>
      </div>

      <div className="cuadre-metodos-strip">
        {pills.map((p) => (
          <span key={p.lbl} className="cuadre-metodo-pill" style={{ '--pill-c': p.color }}>
            {p.lbl}: <strong>{dineroSigno(p.total || 0)}</strong> <small>({p.cantidad || 0})</small>
          </span>
        ))}
      </div>

      {todos.length ? (
        <div className="table-wrap table-wrap-alta" tabIndex={0} role="region" aria-label="Tabla desplazable: cobros del día">
          <table className="table">
            <caption className="sr-only">Pedidos del día con su recorrido: quién los creó, cobró o anuló</caption>
            <thead>
              <tr>
                <th scope="col">Pedido</th>
                <th scope="col" className="num">Monto</th>
                <th scope="col">Creado por</th>
                <th scope="col" style={{ textAlign: 'center' }}>Estado</th>
                <th scope="col">Cobrado por</th>
                <th scope="col" aria-sort={agrupado ? 'other' : 'none'}>
                  <button
                    type="button"
                    className="th-btn"
                    onClick={() => setAgrupado((v) => !v)}
                    title={agrupado ? 'Volver al orden por hora' : 'Agrupar por método de pago'}
                    aria-pressed={agrupado}
                  >
                    Método de pago <ArrowDownUp size={13} aria-hidden="true" /> {agrupado ? 'agrupado' : ''}
                  </button>
                </th>
                <th scope="col" style={{ textAlign: 'center' }}>Recibido en efectivo</th>
                <th scope="col">Anulado por</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => {
                const metodo = metodoDe(p);
                const mixto = metodo?.startsWith('Mixto');
                const efectivo = p.ped_estado === 'cobrado'
                  ? pagosDe(p).filter((pg) => metodoNombre(pg) === 'Efectivo').reduce((s, pg) => s + num(pg.pago_monto), 0)
                  : 0;
                return (
                  <tr key={p.ped_id}>
                    <td className="nowrap">{mesaDe(p)} {p.ped_hora && <small className="muted">{String(p.ped_hora).slice(0, 5)}</small>}</td>
                    <td className="num">${num(p.ped_total).toFixed(2)}</td>
                    <td>{p.usu_id ? <RolPill rol={p.ped_creado_rol ?? p.creador_rol} nombre={p.creador_nombre ?? p.nombre_usuario} /> : <span className="rol-pill invitado">Invitado</span>}</td>
                    <td style={{ textAlign: 'center' }}><Estado estado={p.ped_estado} /></td>
                    <td>{p.ped_estado === 'cobrado' ? <RolPill rol={p.cobrado_por_rol ?? 'cajero'} nombre={p.cobrado_por_nombre ?? p.ped_cobrado_por} /> : '—'}</td>
                    <td>
                      {p.ped_estado === 'cobrado' && metodo ? (
                        <strong style={{ color: mixto ? 'var(--metodo-mixto)' : METODO_COLOR[metodo] ?? 'var(--muted)' }} title={metodo}>
                          {mixto ? 'Mixto' : metodo}
                        </strong>
                      ) : '—'}
                    </td>
                    <td style={{ textAlign: 'center' }}>{efectivo > 0 ? `$${efectivo.toFixed(2)}` : '—'}</td>
                    <td>
                      {p.ped_estado === 'anulado'
                        ? <RolPill rol={p.anulado_por_rol ?? 'cajero'} nombre={p.anulado_por_nombre ?? p.ped_anulado_por} />
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="an-empty-row" style={{ margin: 0 }}><Ban size={15} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> No hay pedidos registrados este día.</p>
      )}

      <CierreEstado cierre={data.cierre} labelDia={labelDia} />
    </section>
  );
}

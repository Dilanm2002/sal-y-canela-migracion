import { useMemo, useState } from 'react';
import { HandCoins, MinusCircle, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { Rrhh } from '../../../api/client';
import { EmptyState, ErrorState, Segmented, useAsync, useConfirm } from '../../../components/ui';
import { useToast } from '../../../context/ToastContext';
import { dinero, fmtDate, num, round2, todayEc } from '../../../utils/format';
import { BotonBuscar, EmpleadoSelect, RangoFechas, SkeletonBloque, Tabla, mismosFiltros, useIdsEmpleados } from '../comunes';
import MovimientoModal from './MovimientoModal';

const FILTRO_SALDO = [
  { value: 'pendientes', label: 'Con saldo' },
  { value: 'todos', label: 'Todos' },
];

/** Configuración de las dos pestañas con «monto / aplicado» (adelantos y saldos pendientes). */
const SALDOS = {
  adelanto: {
    cargar: () => Rrhh.adelantos(),
    id: (r) => r.adel_id,
    fecha: (r) => r.adel_fecha,
    monto: (r) => num(r.adel_monto),
    aplicado: (r) => num(r.adel_aplicado),
    motivo: (r) => r.adel_motivo,
    colAplicado: 'Descontado',
    colPendiente: 'Por descontar',
    estados: ['Por descontar', 'Parcial', 'Descontado'],
    boton: 'Registrar adelanto',
    icon: HandCoins,
    vacio: 'No hay adelantos registrados.',
    caption: 'Adelantos de sueldo',
  },
  saldo: {
    cargar: () => Rrhh.saldos(),
    id: (r) => r.sp_id,
    fecha: (r) => r.sp_fecha,
    monto: (r) => num(r.sp_monto),
    // sp_pagado es numeric (lo pagado hasta ahora); si llegara como boolean se interpreta como todo/nada
    aplicado: (r) => (typeof r.sp_pagado === 'boolean' ? (r.sp_pagado ? num(r.sp_monto) : 0) : num(r.sp_pagado)),
    motivo: (r) => r.sp_motivo,
    colAplicado: 'Pagado',
    colPendiente: 'Pendiente',
    estados: ['Pendiente', 'Parcial', 'Pagado'],
    boton: 'Saldo pendiente a favor',
    icon: PiggyBank,
    vacio: 'No hay saldos pendientes registrados.',
    caption: 'Saldos pendientes a favor de los empleados',
  },
};

/** Pestañas Adelantos y Saldos pendientes. */
export function TabSaldos({ tipo, empleados, nombreDe }) {
  const cfg = SALDOS[tipo];
  const { data, loading, error, reload } = useAsync(() => cfg.cargar(), [tipo]);
  const [usuId, setUsuId] = useState('');
  const [usuBorrador, setUsuBorrador] = useState('');
  const [filtro, setFiltro] = useState('pendientes');
  const [modal, setModal] = useState(false);
  const activos = useIdsEmpleados(empleados);

  const filas = useMemo(
    () =>
      (data ?? [])
        .map((r) => ({ r, monto: cfg.monto(r), aplicado: cfg.aplicado(r) }))
        .map((x) => ({ ...x, pendiente: round2(Math.max(x.monto - x.aplicado, 0)) }))
        // Solo empleados activos (los inactivos ya no se gestionan aquí)
        .filter((x) => activos.has(x.r.usu_id))
        .filter((x) => !usuId || x.r.usu_id === usuId)
        .filter((x) => filtro === 'todos' || x.pendiente > 0.004)
        .sort((a, b) => String(cfg.fecha(b.r)).localeCompare(String(cfg.fecha(a.r)))),
    [data, cfg, usuId, filtro, activos],
  );
  const totalPendiente = filas.reduce((s, x) => s + x.pendiente, 0);
  const estado = (x) => (x.pendiente <= 0.004 ? 2 : x.aplicado > 0.004 ? 1 : 0);
  const Icon = cfg.icon;

  return (
    <>
      <div className="adm-toolbar" style={{ alignItems: 'flex-end' }}>
        <div className="pa-emp">
          <EmpleadoSelect empleados={empleados} value={usuBorrador} onChange={setUsuBorrador} todos />
        </div>
        <BotonBuscar onClick={() => setUsuId(usuBorrador)} pendiente={usuBorrador !== usuId} />
        <Segmented options={FILTRO_SALDO} value={filtro} onChange={setFiltro} label="Filtrar por estado" />
        <button type="button" className={`nom-mov mov-${tipo} pa-toolbar-end`} onClick={() => setModal(true)}>
          <Plus size={18} aria-hidden="true" /> {cfg.boton}
        </button>
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={Icon} title={filtro === 'pendientes' && data?.length ? 'Nada pendiente' : cfg.vacio}>
          {filtro === 'pendientes' && data?.length ? 'Todo está saldado. Cambia a «Todos» para ver el historial.' : null}
        </EmptyState>
      ) : (
        <Tabla caption={cfg.caption}>
          <thead>
            <tr>
              <th scope="col">Empleado</th>
              <th scope="col">Fecha</th>
              <th scope="col" className="num">Monto</th>
              <th scope="col" className="num">{cfg.colAplicado}</th>
              <th scope="col" className="num">{cfg.colPendiente}</th>
              <th scope="col">Motivo</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((x) => {
              const e = estado(x);
              return (
                <tr key={cfg.id(x.r)}>
                  <td>{nombreDe(x.r.usu_id, x.r)}</td>
                  <td className="nowrap">{fmtDate(cfg.fecha(x.r))}</td>
                  <td className="num">{dinero(x.monto)}</td>
                  <td className="num">{dinero(x.aplicado)}</td>
                  <td className="num"><strong>{dinero(x.pendiente)}</strong></td>
                  <td>{cfg.motivo(x.r) || <span className="muted">—</span>}</td>
                  <td><span className={`badge ${['badge-warning', 'badge-info', 'badge-success'][e]}`}>{cfg.estados[e]}</span></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>Total {cfg.colPendiente.toLowerCase()}</td>
              <td className="num">{dinero(totalPendiente)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </Tabla>
      )}

      {modal && (
        <MovimientoModal
          tipo={tipo}
          empleados={empleados}
          usuIdInicial={usuId}
          onClose={() => setModal(false)}
          onSaved={() => { setModal(false); reload(); }}
        />
      )}
    </>
  );
}

/** Pestaña Descuentos: filtro por empleado y período, alta con «Registrar descuento». */
export function TabDescuentos({ empleados, nombreDe }) {
  const activos = useIdsEmpleados(empleados);
  const hoy = todayEc();
  const [borrador, setBorrador] = useState({ usuId: '', desde: hoy, hasta: hoy });
  const [aplicado, setAplicado] = useState(borrador);
  const rango = aplicado;
  const usuId = aplicado.usuId;
  const validoB = borrador.desde && borrador.hasta && borrador.desde <= borrador.hasta;
  const buscar = () => validoB && setAplicado(borrador);
  const [modal, setModal] = useState(false);
  const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
  const { data, loading, error, reload } = useAsync(
    () => (valido ? Rrhh.descuentos(rango.desde, rango.hasta, usuId || undefined) : Promise.resolve([])),
    [rango.desde, rango.hasta, usuId],
  );
  const filas = useMemo(
    () => (data ?? []).filter((d) => activos.has(d.usu_id) && (!usuId || d.usu_id === usuId)).sort((a, b) => String(b.desc_fecha).localeCompare(String(a.desc_fecha))),
    [data, usuId, activos],
  );
  const porAplicar = filas.filter((d) => !d.desc_aplicado).reduce((s, d) => s + num(d.desc_monto), 0);
  const confirm = useConfirm();
  const toast = useToast();
  // Para corregir una multa automática equivocada; uno ya pagado en nómina no se puede quitar
  const quitar = async (d) => {
    const ok = await confirm({ title: '¿Quitar este descuento?', message: <>{nombreDe(d.usu_id, d)}: {dinero(d.desc_monto)}. {d.desc_motivo}</>, confirmText: 'Quitar', danger: true });
    if (!ok) return;
    try {
      await Rrhh.eliminarDescuento(d.desc_id);
      toast('Descuento quitado', 'success');
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <>
      <div className="adm-toolbar pa-filtros" style={{ alignItems: 'flex-end' }} onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') buscar(); }}>
        <div className="pa-emp">
          <EmpleadoSelect empleados={empleados} value={borrador.usuId} onChange={(v) => setBorrador((b) => ({ ...b, usuId: v }))} todos />
        </div>
        <RangoFechas desde={borrador.desde} hasta={borrador.hasta} onChange={(r) => setBorrador((b) => ({ ...b, ...r }))} />
        <BotonBuscar onClick={buscar} pendiente={!mismosFiltros(borrador, aplicado)} disabled={!validoB} />
        <button type="button" className="nom-mov mov-descuento pa-toolbar-end" onClick={() => setModal(true)}>
          <MinusCircle size={18} aria-hidden="true" /> Registrar descuento
        </button>
      </div>

      {error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : loading && !data ? (
        <SkeletonBloque />
      ) : !filas.length ? (
        <EmptyState icon={MinusCircle} title="No hay descuentos en ese rango">Cambia el período o el empleado para ver otros.</EmptyState>
      ) : (
        <Tabla caption="Descuentos a empleados">
          <thead>
            <tr>
              <th scope="col">Empleado</th>
              <th scope="col">Fecha</th>
              <th scope="col" className="num">Monto</th>
              <th scope="col">Motivo</th>
              <th scope="col">Aplicado</th>
              <th scope="col"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((d) => (
              <tr key={d.desc_id}>
                <td>{nombreDe(d.usu_id, d)}</td>
                <td className="nowrap">{fmtDate(d.desc_fecha)}</td>
                <td className="num pa-money-neg">-{dinero(d.desc_monto)}</td>
                <td>{d.desc_motivo || <span className="muted">—</span>}</td>
                <td>
                  <span className={`badge ${d.desc_aplicado ? 'badge-success' : 'badge-warning'}`}>{d.desc_aplicado ? 'Sí' : 'No, por descontar'}</span>
                </td>
                <td>
                  {!d.desc_aplicado && (
                    <button type="button" className="icon-btn sm" onClick={() => quitar(d)} aria-label={`Quitar descuento de ${nombreDe(d.usu_id, d)}`} data-tip="Quitar">
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Por descontar en el período</td>
              <td className="num">{dinero(porAplicar)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </Tabla>
      )}

      {modal && (
        <MovimientoModal
          tipo="descuento"
          empleados={empleados}
          usuIdInicial={usuId}
          onClose={() => setModal(false)}
          onSaved={() => { setModal(false); reload(); }}
        />
      )}
    </>
  );
}

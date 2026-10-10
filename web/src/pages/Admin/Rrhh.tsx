import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, money, fecha } from './ui';

interface Empleado {
  emp_id: string;
  usu_id: string;
  usu_nombre: string;
  usu_apellido: string | null;
}

interface Asistencia {
  asis_id: string;
  usu_id: string;
  asis_fecha: string;
  asis_entrada: string | null;
  asis_salida: string | null;
  asis_pagado: boolean;
}

interface Adelanto {
  adel_id: string;
  usu_id: string;
  adel_fecha: string;
  adel_monto: string;
  adel_aplicado: string;
  adel_motivo: string | null;
}

interface SaldoPendiente {
  sp_id: string;
  usu_id: string;
  sp_fecha: string;
  sp_monto: string;
  sp_pagado: boolean;
  sp_motivo: string | null;
}

interface Descuento {
  desc_id: string;
  usu_id: string;
  desc_fecha: string;
  desc_monto: string;
  desc_motivo: string | null;
  desc_aplicado: boolean;
}

type Tab = 'asistencia' | 'adelantos' | 'saldos' | 'descuentos' | 'nomina';

function hoyMenos(dias: number) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}
function hoy() {
  return new Date().toISOString().slice(0, 10);
}

export function Rrhh() {
  const [tab, setTab] = useState<Tab>('asistencia');
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [errorEmpleados, setErrorEmpleados] = useState<string | null>(null);

  useEffect(() => {
    api.get<Empleado[]>('/employees')
      .then(setEmpleados)
      .catch((e) => setErrorEmpleados(e instanceof ApiError ? e.message : 'No se pudo cargar la lista de empleados.'));
  }, []);

  const nombrePorUsuId = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of empleados) map.set(e.usu_id, `${e.usu_nombre} ${e.usu_apellido ?? ''}`.trim());
    return map;
  }, [empleados]);

  const TABS: { id: Tab; label: string }[] = [
    { id: 'asistencia', label: 'Asistencia' },
    { id: 'adelantos', label: 'Adelantos' },
    { id: 'saldos', label: 'Saldos pendientes' },
    { id: 'descuentos', label: 'Descuentos' },
    { id: 'nomina', label: 'Nómina' },
  ];

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>🕐 Recursos Humanos</h1>

      {errorEmpleados && <p style={ui.error}>{errorEmpleados}</p>}

      <div style={ui.toolbar}>
        {TABS.map((t) => (
          <button key={t.id} style={tab === t.id ? ui.btn : ui.btnGhost} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'asistencia' && <TabAsistencia nombrePorUsuId={nombrePorUsuId} />}
      {tab === 'adelantos' && <TabAdelantos empleados={empleados} nombrePorUsuId={nombrePorUsuId} />}
      {tab === 'saldos' && <TabSaldos empleados={empleados} nombrePorUsuId={nombrePorUsuId} />}
      {tab === 'descuentos' && <TabDescuentos empleados={empleados} />}
      {tab === 'nomina' && <TabNomina empleados={empleados} />}
    </div>
  );
}

function TabAsistencia({ nombrePorUsuId }: { nombrePorUsuId: Map<string, string> }) {
  const [desde, setDesde] = useState(hoyMenos(7));
  const [hasta, setHasta] = useState(hoy());
  const [registros, setRegistros] = useState<Asistencia[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setRegistros(await api.get<Asistencia[]>(`/attendance?desde=${desde}&hasta=${hasta}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la asistencia.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  return (
    <div>
      <div style={ui.toolbar}>
        <label style={{ fontSize: '0.85rem' }}>
          Desde <input type="date" style={{ ...ui.input, marginLeft: '0.4rem' }} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label style={{ fontSize: '0.85rem' }}>
          Hasta <input type="date" style={{ ...ui.input, marginLeft: '0.4rem' }} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <button style={ui.btnGhost} onClick={cargar}>Filtrar</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : registros.length === 0 ? (
        <p style={ui.empty}>No hay registros de asistencia en ese rango.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Empleado</th>
              <th style={ui.th}>Fecha</th>
              <th style={ui.th}>Entrada</th>
              <th style={ui.th}>Salida</th>
              <th style={ui.th}>Pagado</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.asis_id}>
                <td style={ui.td}>{nombrePorUsuId.get(r.usu_id) ?? r.usu_id}</td>
                <td style={ui.td}>{fecha(r.asis_fecha)}</td>
                <td style={ui.td}>{r.asis_entrada ?? '—'}</td>
                <td style={ui.td}>{r.asis_salida ?? '—'}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: r.asis_pagado ? '#dcfce7' : '#fee2e2', color: r.asis_pagado ? '#15803d' : '#b91c1c' }}>
                    {r.asis_pagado ? 'Pagado' : 'Pendiente'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function TabAdelantos({ empleados, nombrePorUsuId }: { empleados: Empleado[]; nombrePorUsuId: Map<string, string> }) {
  const [registros, setRegistros] = useState<Adelanto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [usuId, setUsuId] = useState('');
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setRegistros(await api.get<Adelanto[]>('/employees/advances'));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los adelantos.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  function abrirModal() {
    setUsuId(empleados[0]?.usu_id ?? '');
    setMonto('');
    setMotivo('');
    setFormError(null);
    setModalAbierto(true);
  }

  async function guardar() {
    if (!usuId || !monto || Number(monto) <= 0) {
      setFormError('Selecciona un empleado e ingresa un monto válido.');
      return;
    }
    setEnviando(true);
    try {
      await api.post(`/employees/${usuId}/advances`, { monto: Number(monto), motivo: motivo || undefined });
      setModalAbierto(false);
      cargar();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'No se pudo registrar el adelanto.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div>
      <div style={ui.toolbar}>
        <button style={ui.btn} onClick={abrirModal}>+ Nuevo adelanto</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : registros.length === 0 ? (
        <p style={ui.empty}>No hay adelantos registrados.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Empleado</th>
              <th style={ui.th}>Fecha</th>
              <th style={ui.th}>Monto</th>
              <th style={ui.th}>Aplicado</th>
              <th style={ui.th}>Pendiente</th>
              <th style={ui.th}>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.adel_id}>
                <td style={ui.td}>{nombrePorUsuId.get(r.usu_id) ?? r.usu_id}</td>
                <td style={ui.td}>{fecha(r.adel_fecha)}</td>
                <td style={ui.td}>{money(r.adel_monto)}</td>
                <td style={ui.td}>{money(r.adel_aplicado)}</td>
                <td style={ui.td}>{money(Number(r.adel_monto) - Number(r.adel_aplicado))}</td>
                <td style={ui.td}>{r.adel_motivo ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {modalAbierto && (
        <div style={ui.modalOverlay}>
          <div style={ui.modalBackdrop} onClick={() => setModalAbierto(false)} />
          <div style={ui.modalBox}>
            <h2 style={ui.modalTitle}>Nuevo adelanto</h2>
            <label style={ui.label}>
              Empleado
              <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={usuId} onChange={(e) => setUsuId(e.target.value)}>
                {empleados.map((emp) => (
                  <option key={emp.usu_id} value={emp.usu_id}>{emp.usu_nombre} {emp.usu_apellido ?? ''}</option>
                ))}
              </select>
            </label>
            <label style={ui.label}>
              Monto
              <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={monto} onChange={(e) => setMonto(e.target.value)} />
            </label>
            <label style={ui.label}>
              Motivo
              <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </label>
            {formError && <p style={ui.error}>{formError}</p>}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
              <button style={{ ...ui.btnGhost, flex: 1 }} onClick={() => setModalAbierto(false)}>Cancelar</button>
              <button style={{ ...ui.btn, flex: 1 }} disabled={enviando} onClick={guardar}>{enviando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabSaldos({ empleados, nombrePorUsuId }: { empleados: Empleado[]; nombrePorUsuId: Map<string, string> }) {
  const [registros, setRegistros] = useState<SaldoPendiente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [usuId, setUsuId] = useState('');
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setRegistros(await api.get<SaldoPendiente[]>('/employees/pending-balances'));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los saldos pendientes.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  function abrirModal() {
    setUsuId(empleados[0]?.usu_id ?? '');
    setMonto('');
    setMotivo('');
    setFormError(null);
    setModalAbierto(true);
  }

  async function guardar() {
    if (!usuId || !monto || Number(monto) <= 0) {
      setFormError('Selecciona un empleado e ingresa un monto válido.');
      return;
    }
    setEnviando(true);
    try {
      await api.post(`/employees/${usuId}/pending-balances`, { monto: Number(monto), motivo: motivo || undefined });
      setModalAbierto(false);
      cargar();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'No se pudo registrar el saldo.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div>
      <div style={ui.toolbar}>
        <button style={ui.btn} onClick={abrirModal}>+ Nuevo saldo</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : registros.length === 0 ? (
        <p style={ui.empty}>No hay saldos pendientes registrados.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Empleado</th>
              <th style={ui.th}>Fecha</th>
              <th style={ui.th}>Monto</th>
              <th style={ui.th}>Pagado</th>
              <th style={ui.th}>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.sp_id}>
                <td style={ui.td}>{nombrePorUsuId.get(r.usu_id) ?? r.usu_id}</td>
                <td style={ui.td}>{fecha(r.sp_fecha)}</td>
                <td style={ui.td}>{money(r.sp_monto)}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: r.sp_pagado ? '#dcfce7' : '#fee2e2', color: r.sp_pagado ? '#15803d' : '#b91c1c' }}>
                    {r.sp_pagado ? 'Pagado' : 'Pendiente'}
                  </span>
                </td>
                <td style={ui.td}>{r.sp_motivo ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {modalAbierto && (
        <div style={ui.modalOverlay}>
          <div style={ui.modalBackdrop} onClick={() => setModalAbierto(false)} />
          <div style={ui.modalBox}>
            <h2 style={ui.modalTitle}>Nuevo saldo pendiente</h2>
            <label style={ui.label}>
              Empleado
              <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={usuId} onChange={(e) => setUsuId(e.target.value)}>
                {empleados.map((emp) => (
                  <option key={emp.usu_id} value={emp.usu_id}>{emp.usu_nombre} {emp.usu_apellido ?? ''}</option>
                ))}
              </select>
            </label>
            <label style={ui.label}>
              Monto
              <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={monto} onChange={(e) => setMonto(e.target.value)} />
            </label>
            <label style={ui.label}>
              Motivo
              <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </label>
            {formError && <p style={ui.error}>{formError}</p>}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
              <button style={{ ...ui.btnGhost, flex: 1 }} onClick={() => setModalAbierto(false)}>Cancelar</button>
              <button style={{ ...ui.btn, flex: 1 }} disabled={enviando} onClick={guardar}>{enviando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabDescuentos({ empleados }: { empleados: Empleado[] }) {
  const [usuId, setUsuId] = useState('');
  const [desde, setDesde] = useState(hoyMenos(30));
  const [hasta, setHasta] = useState(hoy());
  const [registros, setRegistros] = useState<Descuento[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!usuId && empleados.length > 0) setUsuId(empleados[0].usu_id);
  }, [empleados, usuId]);

  async function cargar() {
    if (!usuId) return;
    setCargando(true);
    try {
      setRegistros(await api.get<Descuento[]>(`/employees/${usuId}/discounts?desde=${desde}&hasta=${hasta}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar los descuentos.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { if (usuId) cargar(); }, [usuId]);

  return (
    <div>
      <div style={ui.toolbar}>
        <label style={{ fontSize: '0.85rem' }}>
          Empleado
          <select style={{ ...ui.select, marginLeft: '0.4rem' }} value={usuId} onChange={(e) => setUsuId(e.target.value)}>
            {empleados.map((emp) => (
              <option key={emp.usu_id} value={emp.usu_id}>{emp.usu_nombre} {emp.usu_apellido ?? ''}</option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: '0.85rem' }}>
          Desde <input type="date" style={{ ...ui.input, marginLeft: '0.4rem' }} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label style={{ fontSize: '0.85rem' }}>
          Hasta <input type="date" style={{ ...ui.input, marginLeft: '0.4rem' }} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <button style={ui.btnGhost} onClick={cargar}>Filtrar</button>
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : registros.length === 0 ? (
        <p style={ui.empty}>No hay descuentos en ese rango.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Fecha</th>
              <th style={ui.th}>Monto</th>
              <th style={ui.th}>Motivo</th>
              <th style={ui.th}>Aplicado</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.desc_id}>
                <td style={ui.td}>{fecha(r.desc_fecha)}</td>
                <td style={ui.td}>{money(r.desc_monto)}</td>
                <td style={ui.td}>{r.desc_motivo ?? '—'}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: r.desc_aplicado ? '#dcfce7' : '#fee2e2', color: r.desc_aplicado ? '#15803d' : '#b91c1c' }}>
                    {r.desc_aplicado ? 'Sí' : 'No'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const NOMINA_VACIA = {
  usuId: '', desde: '', hasta: '', dias: '', subtotal: '', descuentos: '0', adelanto: '0', saldoAnterior: '0', montoEntregado: '',
};

function TabNomina({ empleados }: { empleados: Empleado[] }) {
  const [form, setForm] = useState(NOMINA_VACIA);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);

  useEffect(() => {
    if (!form.usuId && empleados.length > 0) setForm((f) => ({ ...f, usuId: empleados[0].usu_id }));
  }, [empleados, form.usuId]);

  const subtotal = Number(form.subtotal || 0);
  const descuentos = Number(form.descuentos || 0);
  const adelanto = Number(form.adelanto || 0);
  const saldoAnterior = Number(form.saldoAnterior || 0);
  const montoEntregado = Number(form.montoEntregado || 0);
  const total = subtotal + saldoAnterior - descuentos - adelanto;
  const diferencia = montoEntregado - total;

  function campo<K extends keyof typeof NOMINA_VACIA>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function guardar() {
    setError(null);
    setExito(null);
    if (!form.usuId || !form.desde || !form.hasta || !form.dias || !form.subtotal || !form.montoEntregado) {
      setError('Completa empleado, periodo, días, subtotal y monto entregado.');
      return;
    }
    setEnviando(true);
    try {
      await api.post(`/employees/${form.usuId}/payroll`, {
        desde: form.desde,
        hasta: form.hasta,
        dias: Number(form.dias),
        subtotal,
        descuentos,
        adelanto,
        saldoAnterior,
        montoEntregado,
      });
      setExito('Pago de nómina registrado ✓');
      setForm({ ...NOMINA_VACIA, usuId: form.usuId });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo registrar el pago de nómina.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div style={{ ...ui.card, maxWidth: 560 }}>
      <label style={ui.label}>
        Empleado
        <select style={{ ...ui.select, width: '100%', marginTop: '0.3rem' }} value={form.usuId} onChange={(e) => campo('usuId', e.target.value)}>
          {empleados.map((emp) => (
            <option key={emp.usu_id} value={emp.usu_id}>{emp.usu_nombre} {emp.usu_apellido ?? ''}</option>
          ))}
        </select>
      </label>

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <label style={{ ...ui.label, flex: 1 }}>
          Desde
          <input type="date" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.desde} onChange={(e) => campo('desde', e.target.value)} />
        </label>
        <label style={{ ...ui.label, flex: 1 }}>
          Hasta
          <input type="date" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.hasta} onChange={(e) => campo('hasta', e.target.value)} />
        </label>
      </div>

      <label style={ui.label}>
        Días trabajados
        <input type="number" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.dias} onChange={(e) => campo('dias', e.target.value)} />
      </label>

      <label style={ui.label}>
        Subtotal
        <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.subtotal} onChange={(e) => campo('subtotal', e.target.value)} />
      </label>

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <label style={{ ...ui.label, flex: 1 }}>
          Descuentos
          <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.descuentos} onChange={(e) => campo('descuentos', e.target.value)} />
        </label>
        <label style={{ ...ui.label, flex: 1 }}>
          Adelanto
          <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.adelanto} onChange={(e) => campo('adelanto', e.target.value)} />
        </label>
      </div>

      <label style={ui.label}>
        Saldo anterior
        <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.saldoAnterior} onChange={(e) => campo('saldoAnterior', e.target.value)} />
      </label>

      <label style={ui.label}>
        Monto entregado
        <input type="number" step="0.01" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.montoEntregado} onChange={(e) => campo('montoEntregado', e.target.value)} />
      </label>

      <div style={{ background: 'var(--cream-dk)', borderRadius: 'var(--radius-sm)', padding: '0.8rem 1rem', margin: '0.5rem 0 1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>Total a pagar</span>
          <span style={{ color: 'var(--brown-dark)' }}>{money(total)}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.3rem' }}>
          <span>Diferencia</span>
          <span style={{ color: diferencia < 0 ? '#dc2626' : 'var(--cinnamon)', fontWeight: 600 }}>{money(diferencia)}</span>
        </div>
      </div>

      {error && <p style={ui.error}>{error}</p>}
      {exito && <p style={ui.success}>{exito}</p>}

      <button style={ui.btn} disabled={enviando} onClick={guardar}>
        {enviando ? 'Registrando…' : 'Registrar pago de nómina'}
      </button>
    </div>
  );
}

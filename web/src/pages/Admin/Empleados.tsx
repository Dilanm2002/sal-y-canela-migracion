import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { ui, fecha } from './ui';

interface Empleado {
  emp_id: string;
  usu_id: string;
  emp_cargo: string | null;
  emp_fecha_ingreso: string | null;
  emp_activo: boolean;
  emp_observaciones: string | null;
  emp_pago_dia: number | null;
  usu_nombre: string;
  usu_apellido: string | null;
  usu_email: string | null;
  usu_usuario: string;
  usu_telefono: string | null;
  usu_activo: boolean;
  roles: string[];
}

const ROLES_DISPONIBLES = ['cajero', 'mesero', 'cocinero', 'administrador'];

const ROL_COLOR: Record<string, { bg: string; fg: string }> = {
  cajero: { bg: '#fde8d7', fg: '#b45309' },
  mesero: { bg: '#dcfce7', fg: '#15803d' },
  cocinero: { bg: '#fee2e2', fg: '#b91c1c' },
  administrador: { bg: '#ede9fe', fg: '#6d28d9' },
};

interface FormState {
  usuario: string;
  password: string;
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  cargo: string;
  fechaIngreso: string;
  pagoDia: string;
  observaciones: string;
  roles: string[];
  activo: boolean;
}

const FORM_VACIO: FormState = {
  usuario: '', password: '', nombre: '', apellido: '', email: '', telefono: '',
  cargo: '', fechaIngreso: '', pagoDia: '', observaciones: '', roles: [], activo: true,
};

export function Empleados() {
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<Empleado | null>(null);
  const [form, setForm] = useState<FormState>(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function cargar() {
    setCargando(true);
    try {
      setEmpleados(await api.get<Empleado[]>('/employees'));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la lista de empleados.');
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { cargar(); }, []);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return empleados;
    return empleados.filter((e) => {
      const nombreCompleto = `${e.usu_nombre} ${e.usu_apellido ?? ''}`.toLowerCase();
      return nombreCompleto.includes(q) || e.usu_usuario.toLowerCase().includes(q);
    });
  }, [empleados, busqueda]);

  function abrirNuevo() {
    setEditando(null);
    setForm(FORM_VACIO);
    setFormError(null);
    setModalAbierto(true);
  }

  function abrirEditar(e: Empleado) {
    setEditando(e);
    setForm({
      usuario: e.usu_usuario,
      password: '',
      nombre: e.usu_nombre,
      apellido: e.usu_apellido ?? '',
      email: e.usu_email ?? '',
      telefono: e.usu_telefono ?? '',
      cargo: e.emp_cargo ?? '',
      fechaIngreso: e.emp_fecha_ingreso ? e.emp_fecha_ingreso.slice(0, 10) : '',
      pagoDia: e.emp_pago_dia != null ? String(e.emp_pago_dia) : '',
      observaciones: e.emp_observaciones ?? '',
      roles: e.roles,
      activo: e.emp_activo,
    });
    setFormError(null);
    setModalAbierto(true);
  }

  function cerrarModal() {
    setModalAbierto(false);
    setEditando(null);
    setFormError(null);
  }

  function alternarRol(rol: string) {
    setForm((f) => {
      const tiene = f.roles.includes(rol);
      if (tiene) return { ...f, roles: f.roles.filter((r) => r !== rol) };
      // cocinero es excluyente: no puede combinarse con otros roles
      if (rol === 'cocinero') return { ...f, roles: ['cocinero'] };
      const sinCocinero = f.roles.filter((r) => r !== 'cocinero');
      return { ...f, roles: [...sinCocinero, rol] };
    });
  }

  async function guardar() {
    setFormError(null);
    if (!editando) {
      if (!form.usuario.trim() || !form.nombre.trim()) {
        setFormError('Usuario y nombre son obligatorios.');
        return;
      }
      if (form.password.length < 4) {
        setFormError('La contraseña debe tener al menos 4 caracteres.');
        return;
      }
      if (form.roles.length === 0) {
        setFormError('Selecciona al menos un rol.');
        return;
      }
    }
    setEnviando(true);
    try {
      if (editando) {
        await api.patch(`/employees/${editando.emp_id}`, {
          cargo: form.cargo || undefined,
          observaciones: form.observaciones || undefined,
          pagoDia: form.pagoDia ? Number(form.pagoDia) : undefined,
          nombre: form.nombre || undefined,
          apellido: form.apellido || undefined,
          roles: form.roles.length ? form.roles : undefined,
          activo: form.activo,
        });
      } else {
        await api.post('/employees', {
          usuario: form.usuario,
          password: form.password,
          nombre: form.nombre,
          apellido: form.apellido || undefined,
          email: form.email || undefined,
          telefono: form.telefono || undefined,
          roles: form.roles,
          cargo: form.cargo || undefined,
          fechaIngreso: form.fechaIngreso || undefined,
          observaciones: form.observaciones || undefined,
          pagoDia: form.pagoDia ? Number(form.pagoDia) : undefined,
        });
      }
      cerrarModal();
      cargar();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'No se pudo guardar el empleado.');
    } finally {
      setEnviando(false);
    }
  }

  async function eliminar(e: Empleado) {
    const nombreCompleto = `${e.usu_nombre} ${e.usu_apellido ?? ''}`.trim();
    if (!window.confirm(`¿Eliminar al empleado "${nombreCompleto}"? Si tiene historial asociado, quedará inactivo en su lugar.`)) return;
    try {
      await api.delete(`/employees/${e.emp_id}`);
      cargar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar el empleado.');
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>👥 Empleados</h1>

      <div style={ui.toolbar}>
        <button style={ui.btn} onClick={abrirNuevo}>+ Nuevo empleado</button>
        <input
          style={{ ...ui.input, minWidth: 240 }}
          placeholder="Buscar por nombre o usuario…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>

      {error && <p style={ui.error}>{error}</p>}

      {cargando ? (
        <p style={{ color: 'var(--text-muted)' }}>Cargando…</p>
      ) : filtrados.length === 0 ? (
        <p style={ui.empty}>No hay empleados que coincidan.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Nombre</th>
              <th style={ui.th}>Usuario</th>
              <th style={ui.th}>Cargo</th>
              <th style={ui.th}>Roles</th>
              <th style={ui.th}>Teléfono</th>
              <th style={ui.th}>Estado</th>
              <th style={ui.th}>Ingreso</th>
              <th style={ui.th}></th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((e) => (
              <tr key={e.emp_id}>
                <td style={ui.td}>{e.usu_nombre} {e.usu_apellido ?? ''}</td>
                <td style={ui.td}>{e.usu_usuario}</td>
                <td style={ui.td}>{e.emp_cargo ?? '—'}</td>
                <td style={ui.td}>
                  {e.roles.map((r) => (
                    <span
                      key={r}
                      style={{ ...ui.badge, background: ROL_COLOR[r]?.bg ?? '#eee', color: ROL_COLOR[r]?.fg ?? '#333', marginRight: '0.3rem' }}
                    >
                      {r}
                    </span>
                  ))}
                </td>
                <td style={ui.td}>{e.usu_telefono ?? '—'}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, background: e.emp_activo ? '#dcfce7' : '#fee2e2', color: e.emp_activo ? '#15803d' : '#b91c1c' }}>
                    {e.emp_activo ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
                <td style={ui.td}>{fecha(e.emp_fecha_ingreso)}</td>
                <td style={ui.td}>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button style={ui.btnSm} onClick={() => abrirEditar(e)}>Editar</button>
                    <button style={ui.btnDanger} onClick={() => eliminar(e)}>Eliminar</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {modalAbierto && (
        <div style={ui.modalOverlay}>
          <div style={ui.modalBackdrop} onClick={cerrarModal} />
          <div style={ui.modalBox}>
            <h2 style={ui.modalTitle}>{editando ? 'Editar empleado' : 'Nuevo empleado'}</h2>

            {!editando && (
              <>
                <label style={ui.label}>
                  Usuario
                  <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.usuario} onChange={(e) => setForm({ ...form, usuario: e.target.value })} />
                </label>
                <label style={ui.label}>
                  Contraseña (mín. 4 caracteres)
                  <input type="password" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </label>
              </>
            )}

            <label style={ui.label}>
              Nombre
              <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
            </label>
            <label style={ui.label}>
              Apellido
              <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.apellido} onChange={(e) => setForm({ ...form, apellido: e.target.value })} />
            </label>

            {!editando && (
              <>
                <label style={ui.label}>
                  Email
                  <input type="email" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </label>
                <label style={ui.label}>
                  Teléfono
                  <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
                </label>
              </>
            )}

            <label style={ui.label}>
              Cargo
              <input style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} />
            </label>
            <label style={ui.label}>
              Fecha de ingreso
              <input type="date" style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.fechaIngreso} onChange={(e) => setForm({ ...form, fechaIngreso: e.target.value })} />
            </label>
            <label style={ui.label}>
              Día de pago (1-31)
              <input type="number" min={1} max={31} style={{ ...ui.input, width: '100%', marginTop: '0.3rem' }} value={form.pagoDia} onChange={(e) => setForm({ ...form, pagoDia: e.target.value })} />
            </label>
            <label style={ui.label}>
              Observaciones
              <textarea style={{ ...ui.input, width: '100%', marginTop: '0.3rem', minHeight: 70, fontFamily: 'inherit' }} value={form.observaciones} onChange={(e) => setForm({ ...form, observaciones: e.target.value })} />
            </label>

            <div style={ui.label}>
              Roles {form.roles.includes('cocinero') && <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(cocinero es excluyente)</span>}
              <div style={{ display: 'flex', gap: '0.9rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                {ROLES_DISPONIBLES.map((rol) => {
                  const disabled = (rol !== 'cocinero' && form.roles.includes('cocinero')) || (rol === 'cocinero' && form.roles.length > 0 && !form.roles.includes('cocinero'));
                  return (
                    <label key={rol} style={{ fontWeight: 400, display: 'flex', alignItems: 'center', gap: '0.3rem', opacity: disabled ? 0.45 : 1 }}>
                      <input type="checkbox" checked={form.roles.includes(rol)} disabled={disabled} onChange={() => alternarRol(rol)} />
                      {rol}
                    </label>
                  );
                })}
              </div>
            </div>

            {editando && (
              <label style={{ ...ui.label, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
                Activo
              </label>
            )}

            {formError && <p style={ui.error}>{formError}</p>}

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1.25rem' }}>
              <button style={{ ...ui.btnGhost, flex: 1 }} onClick={cerrarModal}>Cancelar</button>
              <button style={{ ...ui.btn, flex: 1 }} disabled={enviando} onClick={guardar}>
                {enviando ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Save } from 'lucide-react';
import { Empleados } from '../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner, Switch } from '../../components/ui';
import { ROL_LABEL } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { todayEc } from '../../utils/format';
import {
  LIMITES, correo, fecha, limpiar, mascaraCorreo, mascaraNumero, mascaraUsuario, nombrePersona, numero, password, soloDigitos, soloNombre,
  PASSWORD_MIN, telefono, usuario,
} from '../../utils/validation';

/** Roles que se asignan desde Empleados (04 §7.9). `cocinero` es excluyente. */
export const ROLES_EMPLEADO = ['cajero', 'mesero', 'cocinero', 'administrador'];
const ROL_TEXTO = { ...ROL_LABEL, cocinero: 'Cocinero' };
export const rolTexto = (r) => ROL_TEXTO[r] ?? r;

/** Regla de roles: marcar cocinero deja solo ['cocinero']; marcar otro rol quita cocinero. */
export function alternarRol(roles, rol, marcado) {
  if (!marcado) return roles.filter((r) => r !== rol);
  if (rol === 'cocinero') return ['cocinero'];
  return [...roles.filter((r) => r !== 'cocinero' && r !== rol), rol];
}

const vacio = (emp) => ({
  usuario: '',
  password: '',
  nombre: emp?.usu_nombre ?? '',
  apellido: emp?.usu_apellido ?? '',
  email: emp?.usu_email ?? '',
  telefono: emp?.usu_telefono ?? '',
  cargo: emp?.emp_cargo ?? '',
  fechaIngreso: emp?.emp_fecha_ingreso?.slice(0, 10) ?? todayEc(),
  pagoDia: emp?.emp_pago_dia != null ? String(emp.emp_pago_dia) : '',
  observaciones: emp?.emp_observaciones ?? '',
  roles: emp?.roles?.filter((r) => ROLES_EMPLEADO.includes(r)) ?? ['cajero'],
  activo: emp ? emp.emp_activo !== false && emp.usu_activo !== false : true,
});

/** Alta (POST /employees) y edición (PATCH /employees/:emp_id) de un empleado. */
export default function EmpleadoModal({ empleado, esSelf, onClose, onSaved }) {
  const toast = useToast();
  const editando = !!empleado;
  const [f, setF] = useState(() => vacio(empleado));
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => {
    setF((x) => ({ ...x, [k]: v }));
    if (err[k]) setErr((e) => ({ ...e, [k]: null }));
  };

  const validar = () =>
    limpiar({
      usuario: editando ? null : usuario(f.usuario),
      password: editando ? null : password(f.password),
      nombre: nombrePersona(f.nombre),
      apellido: nombrePersona(f.apellido, { que: 'El apellido', requerido: false }),
      email: editando ? null : correo(f.email, { requerido: false }),
      telefono: editando ? null : telefono(f.telefono),
      cargo: f.cargo.trim().length > LIMITES.cargo ? `El cargo puede tener hasta ${LIMITES.cargo} caracteres` : null,
      fechaIngreso: editando ? null : fecha(f.fechaIngreso, { max: todayEc(), que: 'La fecha de ingreso' }),
      pagoDia: numero(f.pagoDia, { min: 0, max: 999.99, requerido: false, que: 'El pago por día' }),
      roles: f.roles.length ? null : 'Selecciona al menos un rol.',
    });

  const submit = async (e) => {
    e.preventDefault();
    const errs = validar();
    setErr(errs);
    if (Object.keys(errs).length) return;
    const cargo = f.cargo.trim() || f.roles.map(rolTexto).join(' + ');
    const comun = {
      nombre: f.nombre.trim(),
      apellido: f.apellido.trim() || undefined,
      cargo,
      // Al editar, '' / null limpian el valor (JSON.stringify omitiría un undefined y el PATCH no lo tocaría)
      observaciones: editando ? f.observaciones.trim() : (f.observaciones.trim() || undefined),
      pagoDia: f.pagoDia === '' ? (editando ? null : undefined) : Number(f.pagoDia),
      roles: f.roles,
    };
    setSaving(true);
    try {
      if (editando) {
        await Empleados.update(empleado.emp_id, { ...comun, ...(esSelf ? {} : { activo: f.activo }) });
        toast('Empleado actualizado', 'success');
      } else {
        await Empleados.create({
          ...comun,
          usuario: f.usuario.trim(),
          password: f.password,
          email: f.email.trim() || undefined,
          telefono: f.telefono.trim() || undefined,
          fechaIngreso: f.fechaIngreso,
        });
        toast('Empleado creado', 'success');
      }
      onSaved();
    } catch (e2) {
      setErr({ ...e2.fieldErrors, api: e2.message });
    } finally {
      setSaving(false);
    }
  };

  const hayCocinero = f.roles.includes('cocinero');
  const hayOtros = f.roles.some((r) => r !== 'cocinero');

  return (
    <Modal
      open
      onClose={onClose}
      size="modal-lg"
      title={editando ? 'Editar empleado' : 'Nuevo empleado'}
      description={editando ? `@${empleado.usu_usuario}` : 'Crea la cuenta con la que el empleado iniciará sesión.'}
      closeOnBackdrop={false}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" form="empleado-form" disabled={saving}>
            {saving ? <Spinner /> : <Save size={16} aria-hidden="true" />} Guardar empleado
          </button>
        </>
      }
    >
      <form id="empleado-form" onSubmit={submit} noValidate className="stack">
        <RequiredLegend />
        {err.api && <Alert tone="danger">{err.api}</Alert>}

        {!editando && (
          <div className="form-section">
            <h3>Cuenta de acceso</h3>
            <div className="form-grid">
              <Field label="Usuario" required error={err.usuario} hint="3-30 caracteres: letras, números, punto o guion">
                {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.usuario} value={f.usuario} onChange={(e) => set('usuario')(mascaraUsuario(e.target.value))} />}
              </Field>
              <Field label="Contraseña" required error={err.password} hint={`Mínimo ${PASSWORD_MIN} caracteres, con letras y números`}>
                {(p) => <input {...p} type="password" className="input" autoComplete="new-password" maxLength={LIMITES.password} value={f.password} onChange={(e) => set('password')(e.target.value)} />}
              </Field>
            </div>
          </div>
        )}

        <div className="form-section">
          <h3>Datos personales</h3>
          <div className="form-grid">
            <Field label="Nombre" required error={err.nombre}>
              {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.nombrePersona} value={f.nombre} onChange={(e) => set('nombre')(soloNombre(e.target.value))} />}
            </Field>
            <Field label="Apellido" error={err.apellido}>
              {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.nombrePersona} value={f.apellido} onChange={(e) => set('apellido')(soloNombre(e.target.value))} />}
            </Field>
            {!editando && (
              <>
                <Field label="Correo" error={err.email}>
                  {(p) => <input {...p} type="email" inputMode="email" className="input" autoComplete="off" maxLength={LIMITES.correo} value={f.email} onChange={(e) => set('email')(mascaraCorreo(e.target.value))} />}
                </Field>
                <Field label="Teléfono" error={err.telefono} hint="Celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX">
                  {(p) => <input {...p} type="tel" inputMode="numeric" className="input" autoComplete="off" maxLength={LIMITES.telefono} value={f.telefono} onChange={(e) => set('telefono')(soloDigitos(e.target.value))} />}
                </Field>
              </>
            )}
          </div>
        </div>

        <div className="form-section">
          <h3>Trabajo</h3>
          <div className="stack">
            <fieldset className="roles-picker" aria-describedby="roles-nota">
              <legend>Roles <span className="req" aria-hidden="true">*</span></legend>
              {ROLES_EMPLEADO.map((r) => (
                <label key={r} className="check">
                  <input
                    type="checkbox"
                    checked={f.roles.includes(r)}
                    disabled={r === 'cocinero' ? hayOtros : hayCocinero}
                    onChange={(e) => set('roles')(alternarRol(f.roles, r, e.target.checked))}
                  />
                  <span>{rolTexto(r)}</span>
                </label>
              ))}
            </fieldset>
            <p id="roles-nota" className="hint" style={{ margin: 0 }}>El rol cocinero es excluyente: no se combina con otros roles.</p>
            {err.roles && <span className="error-text" role="alert">{err.roles}</span>}
          </div>
          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label="Cargo" error={err.cargo} hint="Si lo dejas vacío se usan los roles (ej. Cajero + Mesero)">
              {(p) => <input {...p} className="input" maxLength={LIMITES.cargo} value={f.cargo} onChange={(e) => set('cargo')(e.target.value)} />}
            </Field>
            <Field label="Pago por día (USD)" error={err.pagoDia} hint="Se usa para calcular la nómina">
              {(p) => <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={f.pagoDia} onChange={(e) => set('pagoDia')(mascaraNumero(e.target.value, { enteros: 3 }))} />}
            </Field>
            {!editando && (
              <Field label="Fecha de ingreso" required error={err.fechaIngreso}>
                {(p) => <input {...p} type="date" className="input" max={todayEc()} value={f.fechaIngreso} onChange={(e) => set('fechaIngreso')(e.target.value)} />}
              </Field>
            )}
            <Field label="Observaciones" className="span-2" error={err.observaciones} hint={`Hasta ${LIMITES.notas} caracteres`}>
              {(p) => <textarea {...p} className="textarea" rows={2} maxLength={LIMITES.notas} value={f.observaciones} onChange={(e) => set('observaciones')(e.target.value)} />}
            </Field>
          </div>
          {editando && !esSelf && (
            <div style={{ marginTop: 14 }}>
              <Switch checked={f.activo} onChange={set('activo')} label={f.activo ? 'Activo: puede iniciar sesión' : 'Inactivo: no puede iniciar sesión'} />
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

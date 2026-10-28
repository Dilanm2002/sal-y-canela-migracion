import { useState } from 'react';
import { BriefcaseBusiness, Check, ChefHat, Copy, Eye, EyeOff, KeyRound, Receipt, RefreshCw, Save, ShieldCheck, UserRound, UtensilsCrossed, X } from 'lucide-react';
import { Empleados } from '../../api/client';
import { Alert, Field, Modal, RequiredLegend, Spinner, Switch, useConfirm } from '../../components/ui';
import { ROL_LABEL } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { todayEc } from '../../utils/format';
import {
  LIMITES, correo, fecha, limpiar, mascaraCorreo, mascaraNumero, mascaraUsuario, nombrePersona, numero, password, soloDigitos, soloNombre,
  PASSWORD_MIN, passwordGenerica, requisitosPassword, telefono, usuario,
} from '../../utils/validation';

/** Roles que se asignan desde Empleados (04 §7.9). `cocinero` es excluyente. */
export const ROLES_EMPLEADO = ['cajero', 'mesero', 'cocinero', 'administrador'];
const ROL_TEXTO = { ...ROL_LABEL, cocinero: 'Cocinero' };
export const rolTexto = (r) => ROL_TEXTO[r] ?? r;
/** Tarjeta de cada rol: ícono y qué puede hacer (para elegir sin dudar). */
const ROL_INFO = {
  cajero: { icono: Receipt, desc: 'Cobra, registra gastos, productos y stock' },
  mesero: { icono: UtensilsCrossed, desc: 'Toma y edita pedidos de las mesas' },
  cocinero: { icono: ChefHat, desc: 'Ve las comandas en cocina (rol único)' },
  administrador: { icono: ShieldCheck, desc: 'Acceso completo al panel del negocio' },
};

/** Regla de roles: marcar cocinero deja solo ['cocinero']; marcar otro rol quita cocinero. */
export function alternarRol(roles, rol, marcado) {
  if (!marcado) return roles.filter((r) => r !== rol);
  if (rol === 'cocinero') return ['cocinero'];
  return [...roles.filter((r) => r !== 'cocinero' && r !== rol), rol];
}

const vacio = (emp) => ({
  usuario: emp?.usu_usuario ?? '',
  password: '',
  nombre: emp?.usu_nombre ?? '',
  apellido: emp?.usu_apellido ?? '',
  email: emp?.usu_email ?? '',
  telefono: emp?.usu_telefono ?? '',
  fechaIngreso: emp?.emp_fecha_ingreso?.slice(0, 10) ?? todayEc(),
  pagoDia: emp?.emp_pago_dia != null ? String(emp.emp_pago_dia) : '',
  observaciones: emp?.emp_observaciones ?? '',
  roles: emp?.roles?.filter((r) => ROLES_EMPLEADO.includes(r)) ?? ['cajero'],
  activo: emp ? emp.emp_activo !== false && emp.usu_activo !== false : true,
});

/** Sección del formulario en tarjeta con encabezado (fuera del componente: si no, cada tecla remonta los campos). */
function Seccion({ icono: Icono, titulo, sub, children }) {
  return (
    <section className="emp-sec">
      <header className="emp-sec__head">
        <span className="emp-sec__ico" aria-hidden="true"><Icono size={18} /></span>
        <div>
          <h3>{titulo}</h3>
          {sub && <p>{sub}</p>}
        </div>
      </header>
      <div className="emp-sec__body">{children}</div>
    </section>
  );
}

/**
 * El empleado olvidó su contraseña: el administrador le pone una nueva (o genera una genérica para
 * dictársela). Se aplica en el momento, no con «Guardar empleado», y cierra las sesiones del empleado.
 */
function RestablecerPassword({ empleado }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [pw, setPw] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lista, setLista] = useState(null); // contraseña ya aplicada, para mostrarla y copiarla

  const generar = () => { setPw(passwordGenerica()); setVer(true); setError(null); };
  const aplicar = async () => {
    const e = password(pw);
    if (e) { setError(e); return; }
    const nombre = [empleado.usu_nombre, empleado.usu_apellido].filter(Boolean).join(' ');
    const ok = await confirm({
      title: '¿Cambiar la contraseña?',
      message: <>{nombre || `@${empleado.usu_usuario}`} tendrá que entrar con la contraseña nueva. Se cerrarán sus sesiones abiertas.</>,
      confirmText: 'Cambiar contraseña',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await Empleados.restablecerPassword(empleado.emp_id, pw);
      setLista(pw);
      setPw('');
      setError(null);
      toast('Contraseña cambiada', 'success');
    } catch (e2) {
      setError(e2.fieldErrors?.password ?? e2.message);
    } finally {
      setBusy(false);
    }
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(lista); toast('Contraseña copiada', 'info'); } catch { /* sin portapapeles: está a la vista */ }
  };

  return (
    <div className="emp-reset">
      <div className="emp-reset__head">
        <strong>¿Olvidó su contraseña?</strong>
        <span>Ponle una nueva y dísela. Podrá cambiarla luego desde su perfil.</span>
      </div>
      {lista ? (
        <div className="emp-reset__lista" role="status">
          <span>Nueva contraseña de <strong>@{empleado.usu_usuario}</strong>:</span>
          <code>{lista}</code>
          <button type="button" className="btn btn-sm" onClick={copiar}><Copy size={15} aria-hidden="true" /> Copiar</button>
          <button type="button" className="btn btn-sm" onClick={() => setLista(null)}>Listo</button>
        </div>
      ) : (
        <>
          <div className="emp-reset__fila">
            <div className="emp-pw">
              <input
                type={ver ? 'text' : 'password'}
                className="input"
                aria-label="Nueva contraseña del empleado"
                aria-invalid={!!error}
                aria-describedby="emp-reset-reqs"
                autoComplete="new-password"
                maxLength={LIMITES.password}
                placeholder={`Nueva contraseña (mín. ${PASSWORD_MIN})`}
                value={pw}
                onChange={(e) => { setPw(e.target.value); setError(null); }}
              />
              <button type="button" className="emp-pw__ver" onClick={() => setVer((v) => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
                {ver ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
            <button type="button" className="btn" onClick={generar}><RefreshCw size={16} aria-hidden="true" /> Generar</button>
            <button type="button" className="btn btn-primary" onClick={aplicar} disabled={busy || !pw}>
              {busy ? <Spinner /> : <KeyRound size={16} aria-hidden="true" />} Cambiar contraseña
            </button>
          </div>
          {error && <span className="error-text" role="alert">{error}</span>}
          {pw && (
            <ul className="pw-rules emp-pw-reqs" id="emp-reset-reqs" aria-label="Requisitos de la contraseña">
              {requisitosPassword(pw).map(([ok, t]) => (
                <li key={t} className={ok ? 'ok' : ''}>{ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />} {t}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Alta (POST /employees) y edición (PATCH /employees/:emp_id) de un empleado. */
export default function EmpleadoModal({ empleado, esSelf, onClose, onSaved }) {
  const toast = useToast();
  const confirm = useConfirm();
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
      usuario: usuario(f.usuario),
      password: editando ? null : password(f.password),
      nombre: nombrePersona(f.nombre),
      apellido: nombrePersona(f.apellido, { que: 'El apellido', requerido: false }),
      email: correo(f.email, { requerido: false }),
      telefono: telefono(f.telefono),
      fechaIngreso: fecha(f.fechaIngreso, { max: todayEc(), que: 'La fecha de ingreso' }),
      pagoDia: numero(f.pagoDia, { min: 0, max: 999.99, requerido: false, que: 'El pago por día' }),
      roles: f.roles.length ? null : 'Selecciona al menos un rol.',
    });

  const submit = async (e) => {
    e.preventDefault();
    const errs = validar();
    setErr(errs);
    if (Object.keys(errs).length) return;
    // Sin campo «Cargo»: se guarda el texto de los roles (lo que ya muestran Empleados y Nómina)
    const cargo = f.roles.map(rolTexto).join(' + ');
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
        await Empleados.update(empleado.emp_id, {
          ...comun,
          // Todo lo que se ingresó al crearlo; correo y teléfono vacíos se borran (null)
          ...(f.usuario.trim() !== empleado.usu_usuario ? { usuario: f.usuario.trim() } : {}),
          email: f.email.trim() || null,
          telefono: f.telefono.trim() || null,
          fechaIngreso: f.fechaIngreso,
          ...(esSelf ? {} : { activo: f.activo }),
        });
        toast('Empleado actualizado', 'success');
      } else {
        const datos = {
          ...comun,
          usuario: f.usuario.trim(),
          password: f.password,
          email: f.email.trim() || undefined,
          telefono: f.telefono.trim() || undefined,
          fechaIngreso: f.fechaIngreso,
        };
        try {
          await Empleados.create(datos);
          toast('Empleado creado', 'success');
        } catch (e1) {
          // La cuenta ya existía sin ficha (se eliminó con historial): ofrecer reactivarla
          if (e1.code !== 'CUENTA_REACTIVABLE') throw e1;
          const ok = await confirm({
            title: '¿Reactivar esta cuenta?',
            message: <>{e1.message} Se le asignarán la contraseña, los roles y los datos que escribiste.</>,
            confirmText: 'Reactivar cuenta',
          });
          if (!ok) { setErr({ usuario: 'Ese usuario ya existe. Elige otro o reactiva la cuenta.' }); return; }
          await Empleados.create({ ...datos, reactivar: true });
          toast('Cuenta reactivada como empleado (conserva su historial)', 'success');
        }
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
  const [verPw, setVerPw] = useState(false);

  return (
    <Modal
      open
      onClose={onClose}
      size="modal-lg modal-empleado"
      title={editando ? 'Editar empleado' : 'Nuevo empleado'}
      description={editando ? `@${empleado.usu_usuario}` : undefined}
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
      <form id="empleado-form" onSubmit={submit} noValidate className="emp-form">
        <RequiredLegend />
        {err.api && <Alert tone="danger">{err.api}</Alert>}

        <Seccion icono={KeyRound} titulo="Cuenta de acceso" sub="Con esto inicia sesión el empleado">
          <div className="form-grid">
            <Field label="Usuario" required error={err.usuario} hint={editando ? 'Si lo cambias, el empleado entra con el nuevo' : '3-30 caracteres: letras, números, punto o guion'}>
              {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.usuario} value={f.usuario} onChange={(e) => set('usuario')(mascaraUsuario(e.target.value))} />}
            </Field>
            {!editando && (
              <Field label="Contraseña" required error={err.password}>
                {(p) => (
                  <>
                  <div className="emp-pw">
                    <input {...p} aria-describedby={[p['aria-describedby'], 'emp-pw-reqs'].filter(Boolean).join(' ')} placeholder={`Mín. ${PASSWORD_MIN} caracteres`} type={verPw ? 'text' : 'password'} className="input" autoComplete="new-password" maxLength={LIMITES.password} value={f.password} onChange={(e) => set('password')(e.target.value)} />
                    <button type="button" className="emp-pw__ver" onClick={() => setVerPw((v) => !v)} aria-label={verPw ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={verPw}>
                      {verPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  {/* Requisitos en vivo (como el registro): se marcan en verde al cumplirse */}
                  <ul className="pw-rules emp-pw-reqs" id="emp-pw-reqs" aria-label="Requisitos de la contraseña">
                    {requisitosPassword(f.password).map(([ok, t]) => (
                      <li key={t} className={ok ? 'ok' : ''}>{ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />} {t}<span className="sr-only">{ok ? ' (cumplido)' : ' (pendiente)'}</span></li>
                    ))}
                  </ul>
                  </>
                )}
              </Field>
            )}
          </div>
          {editando && !esSelf && <RestablecerPassword empleado={empleado} />}
        </Seccion>

        <Seccion icono={UserRound} titulo="Datos personales">
          <div className="form-grid">
            <Field label="Nombre" required error={err.nombre}>
              {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.nombrePersona} value={f.nombre} onChange={(e) => set('nombre')(soloNombre(e.target.value))} />}
            </Field>
            <Field label="Apellido" error={err.apellido}>
              {(p) => <input {...p} className="input" autoComplete="off" maxLength={LIMITES.nombrePersona} value={f.apellido} onChange={(e) => set('apellido')(soloNombre(e.target.value))} />}
            </Field>
            <Field label="Correo" error={err.email}>
              {(p) => <input {...p} type="email" inputMode="email" className="input" autoComplete="off" maxLength={LIMITES.correo} value={f.email} onChange={(e) => set('email')(mascaraCorreo(e.target.value))} />}
            </Field>
            <Field label="Teléfono" error={err.telefono} hint="Celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX">
              {(p) => <input {...p} type="tel" inputMode="numeric" className="input" autoComplete="off" maxLength={LIMITES.telefono} value={f.telefono} onChange={(e) => set('telefono')(soloDigitos(e.target.value))} />}
            </Field>
          </div>
        </Seccion>

        <Seccion icono={BriefcaseBusiness} titulo="Trabajo" sub="Los roles definen qué pantallas ve el empleado">
          <fieldset className="emp-roles" aria-describedby="roles-nota">
            <legend>Roles <span className="req" aria-hidden="true">*</span></legend>
            <div className="emp-roles__grid">
              {ROLES_EMPLEADO.map((r) => {
                const { icono: Icono, desc } = ROL_INFO[r];
                const bloqueado = r === 'cocinero' ? hayOtros : hayCocinero;
                return (
                  <label key={r} className={`emp-rol${f.roles.includes(r) ? ' on' : ''}${bloqueado ? ' off' : ''}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={f.roles.includes(r)}
                      disabled={bloqueado}
                      onChange={(e) => set('roles')(alternarRol(f.roles, r, e.target.checked))}
                    />
                    <span className="emp-rol__ico" aria-hidden="true"><Icono size={20} /></span>
                    <span className="emp-rol__txt">
                      <strong>{rolTexto(r)}</strong>
                      <span>{desc}</span>
                    </span>
                    <span className="emp-rol__check" aria-hidden="true" />
                  </label>
                );
              })}
            </div>
            <p id="roles-nota" className="emp-roles__nota">
              {hayCocinero ? 'Cocinero es un rol único: desmárcalo para elegir otros.' : 'Puedes combinar cajero, mesero y administrador. Cocinero no se combina.'}
            </p>
            {err.roles && <span className="error-text" role="alert">{err.roles}</span>}
          </fieldset>

          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label="Pago por día (USD)" error={err.pagoDia} hint="Se usa para calcular la nómina">
              {(p) => (
                <div className="emp-dinero">
                  <span aria-hidden="true">$</span>
                  <input {...p} className="input" inputMode="decimal" placeholder="0.00" value={f.pagoDia} onChange={(e) => set('pagoDia')(mascaraNumero(e.target.value, { enteros: 3 }))} />
                </div>
              )}
            </Field>
            <Field label="Fecha de ingreso" required error={err.fechaIngreso}>
              {(p) => <input {...p} type="date" className="input" max={todayEc()} value={f.fechaIngreso} onChange={(e) => set('fechaIngreso')(e.target.value)} />}
            </Field>
            <Field label="Observaciones" className="span-2" error={err.observaciones} hint={`${f.observaciones.length}/${LIMITES.notas} caracteres`}>
              {(p) => <textarea {...p} className="textarea" rows={2} maxLength={LIMITES.notas} value={f.observaciones} onChange={(e) => set('observaciones')(e.target.value)} placeholder="Ej. horario de tarde, cubre fines de semana…" />}
            </Field>
          </div>
          {editando && !esSelf && (
            <div style={{ marginTop: 14 }}>
              <Switch checked={f.activo} onChange={set('activo')} label={f.activo ? 'Activo: puede iniciar sesión' : 'Inactivo: no puede iniciar sesión'} />
            </div>
          )}
        </Seccion>
      </form>
    </Modal>
  );
}

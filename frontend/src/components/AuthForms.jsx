import { useState } from 'react';
import { AtSign, Check, Eye, EyeOff, Lock, Mail, Phone, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Alert, Field, RequiredLegend, Spinner } from './ui';
import {
  correo, LIMITES, limpiar, mascaraCorreo, mascaraUsuario, nombrePersona, password, soloDigitos, soloNombre, telefono, usuario,
} from '../utils/validation';

/**
 * Formularios de acceso (estructura de DescubreEC, contrato de Sal y Canela, 02 §20.4):
 * - Login con «Usuario o correo» + contraseña → POST /auth/login { usuario, password }.
 * - Registro: usuario, nombres, apellidos, correo y teléfono opcionales, contraseña (mín. 4).
 * Sin Google ni cuentas de prueba: es el sistema real del restaurante.
 */

function PasswordInput({ value, onChange, autoComplete, ...p }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-icon">
      <Lock size={18} aria-hidden="true" />
      <input {...p} className="input" type={show ? 'text' : 'password'} maxLength={LIMITES.password} value={value} onChange={onChange} autoComplete={autoComplete} style={{ paddingRight: 48 }} />
      <button type="button" className="icon-btn sm" onClick={() => setShow((s) => !s)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export function LoginForm({ onSuccess }) {
  const { login } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ usuario: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.usuario.trim()) errs.usuario = 'Ingresa tu usuario o tu correo';
    if (!form.password) errs.password = 'Ingresa tu contraseña';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setError(null);
    try {
      const u = await login(form.usuario.trim(), form.password);
      toast(`¡Hola, ${(u.nombre || u.usuario || '').split(' ')[0]}!`, 'success');
      onSuccess?.(u);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <RequiredLegend />
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="Usuario o correo" required error={errors.usuario}>
        {(p) => (
          <div className="input-icon">
            <User size={18} aria-hidden="true" />
            <input {...p} className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={LIMITES.correo} value={form.usuario} onChange={(e) => setForm({ ...form, usuario: e.target.value.trimStart() })} />
          </div>
        )}
      </Field>
      <Field label="Contraseña" required error={errors.password}>
        {(p) => <PasswordInput {...p} autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
      </Field>
      <button className="btn btn-primary btn-lg btn-block" disabled={sending}>
        {sending && <Spinner />} {sending ? 'Entrando…' : 'Ingresar'}
      </button>
    </form>
  );
}

export function RegisterForm({ onSuccess }) {
  const { register } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ usuario: '', nombre: '', apellido: '', email: '', telefono: '', password: '', terms: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  // Regla real del backend (03 §4.4): mínimo 4 caracteres
  const rules = [[form.password.length >= 4, 'Al menos 4 caracteres']];

  // Validación de cada campo: al salir de él y, si ya mostró un error, mientras se corrige
  const validar = (k, f) => ({
    usuario: () => usuario(f.usuario),
    nombre: () => nombrePersona(f.nombre, { que: 'Tus nombres' }),
    apellido: () => nombrePersona(f.apellido, { que: 'Tus apellidos', requerido: false }),
    email: () => correo(f.email, { requerido: false }),
    telefono: () => telefono(f.telefono),
    password: () => password(f.password),
  })[k]?.() ?? null;
  const cambiar = (k, mascara = (v) => v, enVivo = false) => (e) => {
    const f = { ...form, [k]: mascara(e.target.value) };
    setForm(f);
    if (errors[k] || (enVivo && f[k])) setErrors((x) => ({ ...x, [k]: f[k] ? validar(k, f) : null }));
  };
  const alSalir = (k) => () => form[k] && setErrors((x) => ({ ...x, [k]: validar(k, form) }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = limpiar(Object.fromEntries(['usuario', 'nombre', 'apellido', 'email', 'telefono', 'password'].map((k) => [k, validar(k, form)])));
    if (!form.terms) errs.terms = 'Debes aceptar la política de privacidad para continuar';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setError(null);
    try {
      const u = await register({
        usuario: form.usuario.trim(),
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim() || undefined,
        email: form.email.trim() || undefined,
        telefono: form.telefono || undefined,
        password: form.password,
      });
      toast(`¡Bienvenido/a a Sal y Canela, ${u.nombre.split(' ')[0]}!`, 'success');
      onSuccess?.(u);
    } catch (err) {
      setError(err.message);
      if (err.fieldErrors && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <RequiredLegend />
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label="Usuario" required error={errors.usuario} hint="3 a 30 caracteres: letras, números, punto, guion o guion bajo">
        {(p) => (
          <div className="input-icon"><AtSign size={18} aria-hidden="true" />
            <input {...p} className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={LIMITES.usuario} value={form.usuario} onChange={cambiar('usuario', mascaraUsuario)} onBlur={alSalir('usuario')} />
          </div>
        )}
      </Field>
      <div className="form-grid">
        <Field label="Nombres" required error={errors.nombre}>
          {(p) => (
            <div className="input-icon"><User size={18} aria-hidden="true" />
              <input {...p} className="input" autoComplete="given-name" maxLength={LIMITES.nombrePersona} value={form.nombre} onChange={cambiar('nombre', soloNombre)} onBlur={alSalir('nombre')} />
            </div>
          )}
        </Field>
        <Field label="Apellidos" error={errors.apellido}>
          {(p) => <input {...p} className="input" autoComplete="family-name" maxLength={LIMITES.nombrePersona} value={form.apellido} onChange={cambiar('apellido', soloNombre)} onBlur={alSalir('apellido')} />}
        </Field>
      </div>
      <Field label="Correo electrónico" error={errors.email} hint="Opcional. Sirve para recibir tu nota de venta">
        {(p) => (
          <div className="input-icon"><Mail size={18} aria-hidden="true" />
            <input {...p} className="input" type="email" autoComplete="email" maxLength={LIMITES.correo} value={form.email} onChange={cambiar('email', mascaraCorreo, true)} onBlur={alSalir('email')} placeholder="nombre@correo.com" />
          </div>
        )}
      </Field>
      <Field label="Teléfono / WhatsApp" error={errors.telefono} hint="Opcional. Celular 09XXXXXXXX (10 dígitos) o fijo 0[2-7]XXXXXXX (9 dígitos)">
        {(p) => (
          <div className="input-icon"><Phone size={18} aria-hidden="true" />
            <input {...p} className="input" type="tel" autoComplete="tel-national" inputMode="numeric" maxLength={LIMITES.telefono} value={form.telefono} onChange={cambiar('telefono', soloDigitos)} onBlur={alSalir('telefono')} />
          </div>
        )}
      </Field>
      <Field label="Contraseña" required error={errors.password}>
        {(p) => (
          <>
            <PasswordInput {...p} autoComplete="new-password" value={form.password} onChange={cambiar('password')} onBlur={alSalir('password')} />
            <ul className="pw-rules" aria-label="Requisitos de la contraseña">
              {rules.map(([ok, t]) => (
                <li key={t} className={ok ? 'ok' : ''}>{ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />} {t}<span className="sr-only">{ok ? ' (cumplido)' : ' (pendiente)'}</span></li>
              ))}
            </ul>
          </>
        )}
      </Field>
      <div>
        <label className="check">
          <input type="checkbox" checked={form.terms} onChange={(e) => { setForm({ ...form, terms: e.target.checked }); if (e.target.checked) setErrors((x) => ({ ...x, terms: null })); }} aria-invalid={!!errors.terms} />
          <span>Acepto la política de privacidad de Sal y Canela.</span>
        </label>
        {errors.terms && <span className="error-text" role="alert">{errors.terms}</span>}
      </div>
      <button className="btn btn-primary btn-lg btn-block" disabled={sending}>
        {sending && <Spinner />} Crear cuenta
      </button>
    </form>
  );
}

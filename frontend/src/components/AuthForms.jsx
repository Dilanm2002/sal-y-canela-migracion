import { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Lock, Mail, Phone, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Alert, Field, RequiredLegend, Spinner } from './ui';
import {
  correo, LIMITES, limpiar, mascaraCorreo, nombrePersona, password, PASSWORD_MIN, requisitosPassword, soloDigitos, soloNombre, telefono,
} from '../utils/validation';

/**
 * Formularios de acceso (estructura de DescubreEC, contrato de Sal y Canela, 02 §20.4):
 * - Login con «Usuario o correo» + contraseña → POST /auth/login { usuario, password }.
 * - Registro del cliente SIN usuario (entra con su correo; el backend genera uno interno): nombres,
 *   apellidos (opcional), correo, teléfono y contraseña con la política de
 *   DescubreEC (8+ caracteres, letras y números) y su lista de requisitos marcándose en vivo.
 *   En dos columnas y con los formatos como placeholder, para que quepa en una sola vista.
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
  // Suspensión tras 4 intentos fallidos: hasta cuándo (ms) y segundos que faltan, en vivo
  const [bloqueoHasta, setBloqueoHasta] = useState(0);
  const [resta, setResta] = useState(0);
  useEffect(() => {
    if (!bloqueoHasta) return undefined;
    const tic = () => {
      const s = Math.max(0, Math.ceil((bloqueoHasta - Date.now()) / 1000));
      setResta(s);
      if (!s) { setBloqueoHasta(0); setError(null); }
    };
    tic();
    const t = setInterval(tic, 1000);
    return () => clearInterval(t);
  }, [bloqueoHasta]);
  const bloqueado = resta > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (bloqueado) return;
    const errs = {};
    if (!form.usuario.trim()) errs.usuario = 'Ingresa tu correo (o tu usuario si eres del personal)';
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
      if (err.code === 'LOGIN_BLOQUEADO') {
        setBloqueoHasta(Date.now() + (err.reintentarEn ?? 240) * 1000);
        setError('Superaste los 4 intentos. Por seguridad, el acceso queda suspendido unos minutos.');
      } else if (err.intentosRestantes > 0 && err.intentosRestantes < 4) {
        const n = err.intentosRestantes;
        setError(`${err.message} Te ${n === 1 ? 'queda 1 intento' : `quedan ${n} intentos`} antes de una suspensión de 4 minutos.`);
      } else {
        setError(err.message);
      }
    } finally {
      setSending(false);
    }
  };
  const mmss = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}`;

  return (
    <form onSubmit={submit} className="stack" noValidate>
      <RequiredLegend />
      {error && (
        <Alert tone="danger">
          {error}
          {bloqueado && <> Podrás intentar de nuevo en <strong className="login-cuenta" aria-live="off">{mmss}</strong>.</>}
        </Alert>
      )}
      <Field label="Correo o usuario" required error={errors.usuario}>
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
      <button className="btn btn-primary btn-lg btn-block" disabled={sending || bloqueado}>
        {sending && <Spinner />} {sending ? 'Entrando…' : bloqueado ? `Espera ${mmss}` : 'Ingresar'}
      </button>
    </form>
  );
}

export function RegisterForm({ onSuccess }) {
  const { register } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ nombre: '', apellido: '', email: '', telefono: '', password: '', terms: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  // Validación de cada campo: al salir de él y, si ya mostró un error, mientras se corrige
  const validar = (k, f) => ({
    nombre: () => nombrePersona(f.nombre, { que: 'Tus nombres' }),
    apellido: () => nombrePersona(f.apellido, { que: 'Tus apellidos', requerido: false }),
    email: () => correo(f.email),
    telefono: () => telefono(f.telefono, { requerido: true }),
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
    const errs = limpiar(Object.fromEntries(['nombre', 'apellido', 'email', 'telefono', 'password'].map((k) => [k, validar(k, form)])));
    if (!form.terms) errs.terms = 'Debes aceptar la política de privacidad para continuar';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    setError(null);
    try {
      const u = await register({
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim() || undefined,
        email: form.email.trim(),
        telefono: form.telefono,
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
    <form onSubmit={submit} className="stack registro-form" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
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
      <div className="form-grid">
        <Field label="Correo" required error={errors.email}>
          {(p) => (
            <div className="input-icon"><Mail size={18} aria-hidden="true" />
              <input {...p} className="input" type="email" autoComplete="email" maxLength={LIMITES.correo} value={form.email} onChange={cambiar('email', mascaraCorreo, true)} onBlur={alSalir('email')} placeholder="tu@correo.com" title="Sirve para recibir tu nota de venta" />
            </div>
          )}
        </Field>
        <Field label="Teléfono" required error={errors.telefono}>
          {(p) => (
            <div className="input-icon"><Phone size={18} aria-hidden="true" />
              <input {...p} className="input" type="tel" autoComplete="tel-national" inputMode="numeric" maxLength={LIMITES.telefono} value={form.telefono} onChange={cambiar('telefono', soloDigitos)} onBlur={alSalir('telefono')} placeholder="09XXXXXXXX" title="Celular 09XXXXXXXX (10 dígitos) o fijo 0[2-7]XXXXXXX (9 dígitos)" />
            </div>
          )}
        </Field>
      </div>
      {/* Contraseña a todo el ancho, debajo de correo y teléfono, con los requisitos en una fila */}
      <Field label="Contraseña" required error={errors.password}>
        {(p) => (
          <>
            <PasswordInput {...p} autoComplete="new-password" value={form.password} onChange={cambiar('password')} onBlur={alSalir('password')} placeholder={`Mín. ${PASSWORD_MIN} caracteres`} aria-describedby={[p['aria-describedby'], 'pw-reqs'].filter(Boolean).join(' ')} />
            {/* Requisitos (como DescubreEC): se marcan en verde al cumplirse */}
            <ul className="pw-rules registro-reqs" id="pw-reqs" aria-label="Requisitos de la contraseña">
              {requisitosPassword(form.password).map(([ok, t]) => (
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

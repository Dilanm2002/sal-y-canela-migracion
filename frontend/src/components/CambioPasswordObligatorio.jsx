import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, KeyRound, LogOut, X } from 'lucide-react';
import { Auth } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { LIMITES, PASSWORD_MIN, password as validarPassword, requisitosPassword } from '../utils/validation';
import { Alert, InputClave, Spinner, useFocusTrap } from './ui';

/**
 * El administrador le restableció la contraseña a este empleado (contraseña temporal): antes de usar
 * el sistema tiene que crear una propia. La ventana no se puede cerrar; solo cambiarla o salir.
 * Solo aparece para esa cuenta (la API además rechaza todo lo demás con CAMBIO_PASSWORD_REQUERIDO).
 */
export default function CambioPasswordObligatorio() {
  const { user } = useAuth();
  if (!user?.debeCambiarPassword) return null;
  return <Ventana nombre={user.nombre} />;
}

function Ventana({ nombre }) {
  const { logout } = useAuth();
  const toast = useToast();
  const ref = useRef(null);
  const titulo = useId();
  const ids = { actual: useId(), nueva: useId(), confirmar: useId() };
  useFocusTrap(ref, true, () => {}); // Esc no la cierra
  const [f, setF] = useState({ actual: '', nueva: '', confirmar: '' });
  const [err, setErr] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setErr((x) => ({ ...x, [k]: null })); setError(null); };

  const enviar = async (e) => {
    e.preventDefault();
    const errs = {
      actual: f.actual ? null : 'Escribe la contraseña que te dio el administrador',
      nueva: validarPassword(f.nueva) ?? (f.nueva === f.actual ? 'La nueva tiene que ser distinta de la temporal' : null),
      confirmar: f.confirmar === f.nueva ? null : 'Las contraseñas no coinciden',
    };
    setErr(errs);
    if (Object.values(errs).some(Boolean)) return;
    setBusy(true);
    try {
      await Auth.changePassword(f.actual, f.nueva);
      toast('¡Listo! Ya tienes tu contraseña nueva.', 'success');
      // Las pantallas de fondo se pidieron mientras la cuenta estaba bloqueada: se recargan
      window.location.reload();
    } catch (e2) {
      setError(e2.message);
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop pw-oblig-fondo">
      <div ref={ref} className="modal modal-sc pw-oblig" role="dialog" aria-modal="true" aria-labelledby={titulo}>
        <div className="pw-oblig__head">
          <span className="pw-oblig__ico" aria-hidden="true"><KeyRound size={24} /></span>
          <div>
            <h2 id={titulo}>Crea tu contraseña nueva</h2>
            <p>Hola{nombre ? `, ${nombre}` : ''}. Entraste con una contraseña temporal que te dio el administrador. Antes de continuar, elige una que solo tú conozcas.</p>
          </div>
        </div>
        <form className="modal-body pw-oblig__form" onSubmit={enviar} noValidate>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="field">
            <label className="label" htmlFor={ids.actual}>Contraseña temporal<span className="req" aria-hidden="true">*</span></label>
            <InputClave id={ids.actual} value={f.actual} onChange={set('actual')} autoComplete="current-password" maxLength={LIMITES.password} aria-invalid={!!err.actual} />
            {err.actual && <span className="error-text" role="alert">{err.actual}</span>}
          </div>
          <div className="field">
            <label className="label" htmlFor={ids.nueva}>Contraseña nueva<span className="req" aria-hidden="true">*</span></label>
            <InputClave id={ids.nueva} value={f.nueva} onChange={set('nueva')} autoComplete="new-password" maxLength={LIMITES.password} placeholder={`Mín. ${PASSWORD_MIN} caracteres`} aria-invalid={!!err.nueva} aria-describedby="pw-oblig-reqs" />
            {err.nueva && <span className="error-text" role="alert">{err.nueva}</span>}
          </div>
          <ul className="pw-rules" id="pw-oblig-reqs" aria-label="Requisitos de la contraseña">
            {requisitosPassword(f.nueva).map(([ok, t]) => (
              <li key={t} className={ok ? 'ok' : ''}>{ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />} {t}</li>
            ))}
          </ul>
          <div className="field">
            <label className="label" htmlFor={ids.confirmar}>Repite la contraseña nueva<span className="req" aria-hidden="true">*</span></label>
            <InputClave id={ids.confirmar} value={f.confirmar} onChange={set('confirmar')} autoComplete="new-password" maxLength={LIMITES.password} aria-invalid={!!err.confirmar} />
            {err.confirmar && <span className="error-text" role="alert">{err.confirmar}</span>}
          </div>
          <div className="pw-oblig__acciones">
            <button type="button" className="btn" onClick={() => logout()} disabled={busy}><LogOut size={16} aria-hidden="true" /> Salir</button>
            <button type="submit" className="btn btn-primary" disabled={busy} data-autofocus>
              {busy ? <Spinner /> : <KeyRound size={16} aria-hidden="true" />} Guardar y continuar
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

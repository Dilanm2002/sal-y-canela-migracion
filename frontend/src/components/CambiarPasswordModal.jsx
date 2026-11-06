import { useState } from 'react';
import { Auth } from '../api/client';
import { useToast } from '../context/ToastContext';
import { LIMITES, limpiar, password as validarPassword, PASSWORD_MIN } from '../utils/validation';
import { Alert, Field, InputClave, Modal, RequiredLegend, Spinner } from './ui';

/** «Cambiar contraseña» en una ventana: se abre desde el menú de la cuenta (encabezado). */
export default function CambiarPasswordModal({ onClose }) {
  const toast = useToast();
  const [form, setForm] = useState({ actual: '', nueva: '', confirmar: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); if (errors[k]) setErrors((x) => ({ ...x, [k]: null })); };

  const submit = async (e) => {
    e.preventDefault();
    const errs = limpiar({
      actual: form.actual ? null : 'Ingresa tu contraseña actual',
      nueva: validarPassword(form.nueva) ?? (form.nueva === form.actual ? 'La nueva contraseña debe ser distinta de la actual' : null),
      confirmar: form.confirmar === form.nueva ? null : 'Las contraseñas no coinciden',
    });
    setErrors(errs);
    setError(null);
    if (Object.keys(errs).length) return;
    setSending(true);
    try {
      await Auth.changePassword(form.actual, form.nueva);
      toast('Contraseña actualizada. Cerramos tus sesiones en otros dispositivos.', 'success');
      onClose();
    } catch (err) {
      setError(err.message);
      if (err.fieldErrors) setErrors(limpiar(err.fieldErrors));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Cambiar contraseña"
      description="Al cambiarla se cierran tus sesiones en otros dispositivos."
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" form="cambiar-pw" className="btn btn-primary" disabled={sending}>
            {sending && <Spinner />} {sending ? 'Guardando…' : 'Actualizar contraseña'}
          </button>
        </>
      }
    >
      <form id="cambiar-pw" className="stack" onSubmit={submit} noValidate>
        <RequiredLegend />
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Contraseña actual" required error={errors.actual}>
          {(p) => <InputClave {...p} autoComplete="current-password" maxLength={LIMITES.password} value={form.actual} onChange={set('actual')} />}
        </Field>
        <Field label="Nueva contraseña" required error={errors.nueva} hint={`Al menos ${PASSWORD_MIN} caracteres, con letras y números`}>
          {(p) => <InputClave {...p} autoComplete="new-password" maxLength={LIMITES.password} value={form.nueva} onChange={set('nueva')} />}
        </Field>
        <Field label="Repite la nueva contraseña" required error={errors.confirmar}>
          {(p) => <InputClave {...p} autoComplete="new-password" maxLength={LIMITES.password} value={form.confirmar} onChange={set('confirmar')} />}
        </Field>
      </form>
    </Modal>
  );
}

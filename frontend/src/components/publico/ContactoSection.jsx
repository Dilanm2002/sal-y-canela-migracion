import { useState } from 'react';
import { CheckCircle2, Clock, Mail, MapPin, Phone, Send } from 'lucide-react';
import { Mensajes } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { CORREO_NEGOCIO, DIRECCION_NEGOCIO, HORARIO_NEGOCIO, LEMA_NEGOCIO, TELEFONO_NEGOCIO } from '../../utils/negocio';
import { LIMITES, limpiar, mascaraCorreo, soloDigitos, soloNombre, validarContacto } from '../../utils/validation';

// Máscaras: no se puede escribir lo que nunca sería válido (números en el nombre, espacios en el
// correo, un teléfono que no empiece por 0); la validación completa sigue al salir de cada campo
const mascaraTelefono = (v) => soloDigitos(v).replace(/^[1-9]+/, '').slice(0, 10);
const mascaraNombre = (v) => soloNombre(v).replace(/^\s+/, '');
import { Alert, Field, RequiredLegend, Spinner } from '../ui';
import './publico.css';

const VACIO = { nombre: '', email: '', telefono: '', mensaje: '' };

/**
 * Sección «Contáctanos» (04 §6.3): tarjeta café con los datos del local y formulario con la
 * validación LITERAL del estático (`validarContacto`: correo solo Gmail/Yahoo/Outlook/Hotmail,
 * teléfono ecuatoriano opcional, mensaje de 10 a 500 caracteres, sin texto repetido).
 * POST /messages { nombre, email, telefono?, mensaje }.
 */
export default function ContactoSection({ titulo: TituloTag = 'h2' }) {
  const toast = useToast();
  const [form, setForm] = useState(VACIO);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [enviado, setEnviado] = useState(false);
  const [sending, setSending] = useState(false);

  const validarCampo = (k, f) => validarContacto(f)[k] ?? null;
  const cambiar = (k, mascara = (v) => v) => (e) => {
    const f = { ...form, [k]: mascara(e.target.value) };
    setForm(f);
    setEnviado(false);
    if (errors[k]) setErrors((x) => ({ ...x, [k]: validarCampo(k, f) }));
  };
  const alSalir = (k) => () => form[k].trim() && setErrors((x) => ({ ...x, [k]: validarCampo(k, form) }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = validarContacto(form);
    setErrors(errs);
    setError(null);
    if (Object.keys(errs).length) {
      document.getElementById(`cf-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    setSending(true);
    try {
      await Mensajes.send({
        nombre: form.nombre.trim(),
        email: form.email.trim(),
        telefono: form.telefono.trim() || undefined,
        mensaje: form.mensaje.trim(),
      });
      setForm(VACIO);
      setErrors({});
      setEnviado(true);
      toast('¡Mensaje enviado! Te responderemos a la brevedad.', 'success');
    } catch (err) {
      setError(err.message);
      if (err.fieldErrors && Object.keys(err.fieldErrors).length) setErrors(limpiar(err.fieldErrors));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="contacto-section" id="contacto" aria-labelledby="contacto-titulo">
      <div className="container">
        <TituloTag className="section-title" id="contacto-titulo">Contáctanos</TituloTag>
        <p className="contacto-desc">¿Tienes sugerencias, reservas o algún comentario? Escríbenos y te responderemos a la brevedad.</p>
        <div className="contacto-grid">
          <section className="contacto-info" aria-label="Datos del restaurante">
            <div className="ci-logo" aria-hidden="true">Sal <span>y</span> Canela</div>
            <div className="ci-tagline">Restaurante · Quito, Ecuador</div>
            <ul className="ci-items">
              <li className="ci-item">
                <span className="ci-item__icon"><MapPin size={18} aria-hidden="true" /></span>
                <span className="ci-item__text"><span className="ci-item__label">Dirección</span><span className="ci-item__val">{DIRECCION_NEGOCIO}</span></span>
              </li>
              <li className="ci-item">
                <span className="ci-item__icon"><Phone size={18} aria-hidden="true" /></span>
                <span className="ci-item__text"><span className="ci-item__label">Teléfono</span><span className="ci-item__val"><a href={`tel:${TELEFONO_NEGOCIO.replace(/\s/g, '')}`}>{TELEFONO_NEGOCIO}</a></span></span>
              </li>
              <li className="ci-item">
                <span className="ci-item__icon"><Mail size={18} aria-hidden="true" /></span>
                <span className="ci-item__text"><span className="ci-item__label">Correo</span><span className="ci-item__val"><a href={`mailto:${CORREO_NEGOCIO}`}>{CORREO_NEGOCIO}</a></span></span>
              </li>
              <li className="ci-item">
                <span className="ci-item__icon"><Clock size={18} aria-hidden="true" /></span>
                <span className="ci-item__text"><span className="ci-item__label">Horario</span><span className="ci-item__val">{HORARIO_NEGOCIO}</span></span>
              </li>
            </ul>
            <div className="ci-sep" aria-hidden="true" />
            <p className="ci-quote">"{LEMA_NEGOCIO}"</p>
          </section>

          <div className="contacto-card">
            <form className="stack" onSubmit={submit} noValidate aria-label="Formulario de contacto">
              <RequiredLegend />
              {error && <Alert tone="danger">{error}</Alert>}
              {enviado && (
                <div className="cf-success" role="status"><CheckCircle2 size={18} aria-hidden="true" /> ¡Mensaje enviado! Te responderemos a la brevedad.</div>
              )}
              <div className="form-grid">
                <Field label="Nombre" required error={errors.nombre} id="cf-nombre">
                  {(p) => <input {...p} className="input" autoComplete="name" maxLength={LIMITES.nombrePersona} placeholder="Ej: María López" value={form.nombre} onChange={cambiar('nombre', mascaraNombre)} onBlur={alSalir('nombre')} />}
                </Field>
                <Field label="Correo electrónico" required error={errors.email} id="cf-email" hint="Gmail, Yahoo, Outlook o Hotmail">
                  {(p) => <input {...p} className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={LIMITES.correo} placeholder="Ej: maria@gmail.com" value={form.email} onChange={cambiar('email', mascaraCorreo)} onBlur={alSalir('email')} />}
                </Field>
              </div>
              <Field label={<>Teléfono <span className="cf-opt">(opcional)</span></>} error={errors.telefono} id="cf-telefono" hint="Celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX">
                {(p) => <input {...p} className="input" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={LIMITES.telefono} placeholder="Ej: 0991234567" value={form.telefono} onChange={cambiar('telefono', mascaraTelefono)} onBlur={alSalir('telefono')} />}
              </Field>
              <Field label="Mensaje" required error={errors.mensaje} id="cf-mensaje">
                {(p) => (
                  <>
                    <textarea {...p} className="textarea" rows={5} maxLength={LIMITES.mensaje} placeholder="Escribe tu mensaje aquí… (mín. 10 caracteres)" value={form.mensaje} onChange={cambiar('mensaje')} onBlur={alSalir('mensaje')} />
                    <div className="cf-count" aria-hidden="true">{form.mensaje.length}/{LIMITES.mensaje}</div>
                  </>
                )}
              </Field>
              <button type="submit" className="btn btn-primary btn-lg" disabled={sending}>
                {sending ? <Spinner /> : <Send size={18} aria-hidden="true" />} {sending ? 'Enviando…' : 'Enviar mensaje'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}

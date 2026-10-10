import { useState } from 'react';
import { api, ApiError } from '../../api/client';

// Mismas reglas que js/vista.js del sistema actual (REGEX + CAMPOS).
const REGEX = {
  nombre: /^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/,
  email: /^[^\s@]+@(gmail|yahoo|outlook|hotmail)\.(com|es|ec|co|net|org)$/i,
  tel: /^(09\d{8}|0[2-7]\d{7})$/,
  mensaje: /^[\s\S]{10,500}$/,
};
const esTextoRepetitivo = (v: string) => /(.{1,4})\1{2,}/i.test(v);

interface Errores {
  nombre?: string;
  email?: string;
  telefono?: string;
  mensaje?: string;
}

export function Contacto() {
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);
  const [exito, setExito] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  function validar(): Errores {
    const e: Errores = {};
    if (!REGEX.nombre.test(nombre)) e.nombre = 'Ingresa un nombre válido (solo letras, mín. 2 caracteres).';
    else if (esTextoRepetitivo(nombre)) e.nombre = 'Ese nombre no parece válido, ingresa tu nombre real.';
    if (!REGEX.email.test(email)) e.email = 'Solo se aceptan correos de Gmail, Yahoo, Outlook o Hotmail.';
    if (telefono && !REGEX.tel.test(telefono)) e.telefono = 'Teléfono inválido. Usa formato ecuatoriano (ej: 0991234567).';
    if (!REGEX.mensaje.test(mensaje)) e.mensaje = 'El mensaje debe tener entre 10 y 500 caracteres.';
    else if (esTextoRepetitivo(mensaje)) e.mensaje = 'Escribe un mensaje real, no texto repetido.';
    return e;
  }

  async function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setErrorGeneral(null);
    setExito(false);
    const e = validar();
    setErrores(e);
    if (Object.keys(e).length) return;

    setEnviando(true);
    try {
      await api.post('/messages', { nombre, email, telefono: telefono || undefined, mensaje });
      setExito(true);
      setNombre(''); setEmail(''); setTelefono(''); setMensaje('');
      setErrores({});
    } catch (err) {
      setErrorGeneral(err instanceof ApiError ? err.message : 'No se pudo enviar el mensaje.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="contacto-section" aria-labelledby="contacto-title" id="contacto">
      <div className="wrap">
        <h2 className="section-title" id="contacto-title">Contáctanos</h2>
        <p className="contacto-desc">¿Tienes sugerencias, reservas o algún comentario? Escríbenos y te responderemos a la brevedad.</p>

        <div className="contacto-grid">
          <div className="contacto-info" aria-hidden="true">
            <div className="ci-logo">Sal <span>y</span> Canela</div>
            <div className="ci-tagline">Restaurante · Quito, Ecuador</div>
            <div className="ci-items">
              <div className="ci-item">
                <div className="ci-item__icon">📍</div>
                <div className="ci-item__text">
                  <span className="ci-item__label">Dirección</span>
                  <span className="ci-item__val">Villalengua y Jorge Drom, Quito</span>
                </div>
              </div>
              <div className="ci-item">
                <div className="ci-item__icon">📞</div>
                <div className="ci-item__text">
                  <span className="ci-item__label">Teléfono</span>
                  <span className="ci-item__val">0984 870 280</span>
                </div>
              </div>
              <div className="ci-item">
                <div className="ci-item__icon">✉️</div>
                <div className="ci-item__text">
                  <span className="ci-item__label">Correo</span>
                  <span className="ci-item__val">info@salycanela.ec</span>
                </div>
              </div>
              <div className="ci-item">
                <div className="ci-item__icon">🕐</div>
                <div className="ci-item__text">
                  <span className="ci-item__label">Horario</span>
                  <span className="ci-item__val">Lun – Sáb · 7 am – 6 pm</span>
                </div>
              </div>
            </div>
            <div className="ci-sep" />
            <p className="ci-quote">"Cocina de la abuela con ingredientes frescos, recetas con historia y sazón de verdad."</p>
          </div>

          <div className="contacto-card">
            <form className="contacto-form" noValidate aria-label="Formulario de contacto" onSubmit={onSubmit}>
              <div className="cf-row">
                <div className="cf-field">
                  <label htmlFor="cf-nombre">Nombre <span className="cf-req" aria-hidden="true">*</span></label>
                  <input
                    id="cf-nombre" type="text" autoComplete="given-name" placeholder="Ej: María López"
                    value={nombre} onChange={(e) => setNombre(e.target.value)}
                    className={errores.nombre ? 'cf-invalid' : ''} aria-required="true" aria-describedby="cf-nombre-err"
                  />
                  <span className="cf-err" id="cf-nombre-err" role="alert">{errores.nombre}</span>
                </div>
                <div className="cf-field">
                  <label htmlFor="cf-email">Correo electrónico <span className="cf-req" aria-hidden="true">*</span></label>
                  <input
                    id="cf-email" type="email" autoComplete="email" placeholder="Ej: maria@gmail.com"
                    value={email} onChange={(e) => setEmail(e.target.value)}
                    className={errores.email ? 'cf-invalid' : ''} aria-required="true" aria-describedby="cf-email-err"
                  />
                  <span className="cf-err" id="cf-email-err" role="alert">{errores.email}</span>
                </div>
              </div>

              <div className="cf-field">
                <label htmlFor="cf-tel">Teléfono <small>(opcional)</small></label>
                <input
                  id="cf-tel" type="tel" autoComplete="tel" maxLength={15} placeholder="Ej: 0991234567"
                  value={telefono} onChange={(e) => setTelefono(e.target.value)}
                  className={errores.telefono ? 'cf-invalid' : ''} aria-describedby="cf-tel-err"
                />
                <span className="cf-err" id="cf-tel-err" role="alert">{errores.telefono}</span>
              </div>

              <div className="cf-field">
                <label htmlFor="cf-msg">Mensaje <span className="cf-req" aria-hidden="true">*</span></label>
                <textarea
                  id="cf-msg" rows={5} maxLength={500} placeholder="Escribe tu mensaje aquí… (mín. 10 caracteres)"
                  value={mensaje} onChange={(e) => setMensaje(e.target.value)}
                  className={errores.mensaje ? 'cf-invalid' : ''} aria-required="true" aria-describedby="cf-msg-err"
                />
                <span className="cf-err" id="cf-msg-err" role="alert">{errores.mensaje}</span>
              </div>

              <div className="cf-actions">
                <button type="submit" className="cf-submit" disabled={enviando}>
                  <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                    <line x1={22} y1={2} x2={11} y2={13} />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                  {enviando ? 'Enviando…' : 'Enviar mensaje'}
                </button>
              </div>

              {errorGeneral && <p role="alert" style={{ color: '#dc2626', fontSize: '.85rem', margin: 0 }}>{errorGeneral}</p>}
              {exito && (
                <div className="cf-success" role="status" aria-live="polite">
                  ¡Mensaje enviado! Te responderemos a la brevedad.
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}

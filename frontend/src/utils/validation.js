/**
 * Validación de formularios: mismas reglas que la API de Sal y Canela (DTO del backend) y que el
 * sitio estático (js/vista.js). Cada función devuelve el mensaje de error o null.
 */

const LETRA = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;
export const RE_NOMBRE_PERSONA = /^(?=(?:.*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]){2})[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]+$/;
export const RE_CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
/** Teléfono ecuatoriano (dom_telefono): celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX. */
export const RE_TELEFONO = /^(09\d{8}|0[2-7]\d{7})$/;
/** Precio máximo de un plato y tope de un gasto (03 §17.2 / 17.5). */
export const PRECIO_MAX = 999.99;
export const GASTO_MAX = 999.99;
/** Tope del fondo inicial y del efectivo contado en el cierre de caja (_CC_MAX). */
export const CAJA_MAX = 5000;
/** Usuario de login: 3-30 caracteres, letras, números, punto, guion y guion bajo. */
export const RE_USUARIO = /^[a-zA-Z0-9._-]{3,30}$/;

// ── Formulario de contacto: reglas LITERALES del estático (04 §6.3) ──────
export const RE_CONTACTO = {
  nombre: /^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/,
  email: /^[^\s@]+@(gmail|yahoo|outlook|hotmail)\.(com|es|ec|co|net|org)$/i,
  tel: /^(09\d{8}|0[2-7]\d{7})$/,
  mensaje: /^[\s\S]{10,500}$/,
};
export const esTextoRepetitivo = (v) => /(.{1,4})\1{2,}/i.test(v);
/** Valida el formulario de contacto; devuelve { campo: mensaje } solo con los errores. */
export function validarContacto({ nombre = '', email = '', telefono = '', mensaje = '' }) {
  const e = {};
  const n = nombre.trim();
  if (!RE_CONTACTO.nombre.test(n)) e.nombre = 'Ingresa un nombre válido (solo letras, mín. 2 caracteres).';
  else if (esTextoRepetitivo(n)) e.nombre = 'Ese nombre no parece válido, ingresa tu nombre real.';
  if (!RE_CONTACTO.email.test(email.trim())) e.email = 'Solo se aceptan correos de Gmail, Yahoo, Outlook o Hotmail.';
  if (telefono.trim() && !RE_CONTACTO.tel.test(telefono.trim())) e.telefono = 'Teléfono inválido. Usa formato ecuatoriano (ej: 0991234567).';
  const m = mensaje.trim();
  if (!RE_CONTACTO.mensaje.test(m)) e.mensaje = 'El mensaje debe tener entre 10 y 500 caracteres.';
  else if (esTextoRepetitivo(m)) e.mensaje = 'Escribe un mensaje real, no texto repetido.';
  return e;
}

export const LIMITES = {
  usuario: 30,
  nombrePersona: 60,
  correo: 160,
  telefono: 10,
  documento: 13,
  password: 72,
  nombrePlato: 100,
  descripcion: 500,
  tag: 40,
  categoria: 60,
  ingrediente: 80,
  opcion: 80,
  motivo: 200,
  notas: 200,
  mensaje: 500,
  nombrePedido: 60,
  descripcionGasto: 150,
  cargo: 60,
  receta: 120,
  busqueda: 120,
};

/** Cédula ecuatoriana: provincia 01-24 (o 30), tercer dígito 0-5 y dígito verificador módulo 10. */
export function esCedulaEc(c) {
  if (!/^\d{10}$/.test(c)) return false;
  const provincia = Number(c.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30) || Number(c[2]) > 5) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(c[i]) * (i % 2 === 0 ? 2 : 1);
    if (d > 9) d -= 9;
    suma += d;
  }
  return (10 - (suma % 10)) % 10 === Number(c[9]);
}

export function esRucEc(r) {
  if (!/^\d{13}$/.test(r)) return false;
  const provincia = Number(r.slice(0, 2));
  const tercero = Number(r[2]);
  return ((provincia >= 1 && provincia <= 24) || provincia === 30) && (tercero <= 6 || tercero === 9) && Number(r.slice(10)) >= 1;
}

const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

/** Longitud de la secuencia de dígitos seguidos más larga ("Ruta 66" → 2). */
export const maxDigitosSeguidos = (t) => Math.max(0, ...(String(t).match(/\d+/g) ?? []).map((x) => x.length));

/**
 * Texto libre legible (misma regla que ContieneLetras/SinNumerosLargos de la API):
 * tiene letras, las letras son al menos la mitad de lo alfanumérico, sin un carácter repetido 6+ veces
 * y sin más de `maxDigitos` dígitos seguidos (10 por defecto; 4-5 en nombres, ítems y direcciones).
 */
export function texto(v, { min = 1, max, requerido = true, que = 'Este campo', letras = true, maxDigitos = 10 } = {}) {
  const t = String(v ?? '').trim();
  if (!t) return requerido ? `${que} es obligatorio` : null;
  if (t.length < min) return `${que} debe tener al menos ${min} caracteres`;
  if (max && t.length > max) return `${que} puede tener hasta ${max} caracteres`;
  if (!letras) return null;
  const nLetras = (t.match(new RegExp(LETRA.source, 'g')) ?? []).length;
  const nDigitos = (t.match(/\d/g) ?? []).length;
  if (!nLetras) return `${que} debe contener texto, no solo números o símbolos`;
  if (nDigitos > nLetras) return `${que} debe ser principalmente texto, no números`;
  if (maxDigitosSeguidos(t) > maxDigitos) return `${que} no puede tener más de ${maxDigitos} números seguidos`;
  if (/(.)\1{5,}/u.test(t)) return `${que} tiene un carácter repetido demasiadas veces`;
  return null;
}

/**
 * Máscara para campos numéricos escritos como texto: deja solo dígitos y un separador decimal
 * (la coma se convierte en punto), limita dígitos enteros y decimales y opcionalmente el signo "-".
 * Impide escribir valores absurdos como 1231231313131313.
 */
export function mascaraNumero(v, { enteros = 5, decimales = 2, negativo = false } = {}) {
  let t = String(v ?? '').replace(',', '.');
  const signo = negativo && t.trim().startsWith('-') ? '-' : '';
  t = t.replace(/[^\d.]/g, '');
  const [ent = '', ...resto] = t.split('.');
  const dec = resto.join('');
  let out = ent.slice(0, enteros);
  if (decimales > 0 && t.includes('.')) out += `.${dec.slice(0, decimales)}`;
  return signo + out;
}

export function nombrePersona(v, { que = 'El nombre', requerido = true } = {}) {
  const t = String(v ?? '').trim();
  if (!t) return requerido ? `${que} es obligatorio` : null;
  if (t.length < 2) return `${que} debe tener al menos 2 letras`;
  if (t.length > LIMITES.nombrePersona) return `${que} puede tener hasta ${LIMITES.nombrePersona} caracteres`;
  if (!RE_NOMBRE_PERSONA.test(t)) return `${que} solo puede tener letras, espacios, apóstrofes o guiones`;
  return null;
}

/** Valida un correo y dice QUÉ le falta (se usa también mientras se escribe). */
export function correo(v, { requerido = true } = {}) {
  const t = String(v ?? '').trim();
  if (!t) return requerido ? 'El correo es obligatorio' : null;
  if (t.length > LIMITES.correo) return `El correo puede tener hasta ${LIMITES.correo} caracteres`;
  const [usuario, dominio, ...resto] = t.split('@');
  if (dominio === undefined) return 'Al correo le falta la @, ej. nombre@correo.com';
  if (resto.length) return 'El correo solo puede tener una @';
  if (!usuario) return 'Escribe tu usuario antes de la @, ej. nombre@correo.com';
  if (!/\.[A-Za-z]{2,}$/.test(dominio)) return 'Falta el dominio después de la @, ej. @gmail.com';
  if (!RE_CORREO.test(t)) return 'Ingresa un correo válido, ej. nombre@correo.com';
  return null;
}

/** Máscara de correo: sin espacios, en minúsculas, solo caracteres válidos y una sola @. */
export const mascaraCorreo = (v) => {
  const t = String(v ?? '').toLowerCase().replace(/[^a-z0-9._%+@-]/g, '');
  const i = t.indexOf('@');
  return i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/@/g, '');
};

export function telefono(v, { requerido = false } = {}) {
  const t = String(v ?? '').replace(/[\s-]/g, '');
  if (!t) return requerido ? 'El teléfono es obligatorio' : null;
  if (!/^\d+$/.test(t)) return 'El teléfono solo puede tener números';
  if (!t.startsWith('0')) return 'El teléfono ecuatoriano empieza con 0, ej. 0991234567';
  if (t.startsWith('09')) return t.length === 10 ? null : 'El celular tiene 10 dígitos: 09 y 8 números más';
  if (/^0[2-7]/.test(t)) return t.length === 9 ? null : 'El teléfono fijo tiene 9 dígitos: 0, código de provincia (2-7) y 7 números';
  return 'Teléfono ecuatoriano no válido: celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX';
}

/** Cédula ecuatoriana (dom_documento): 10 dígitos, provincia 01-24 o 30, tercer dígito 0-5 y verificador. */
export function documento(v, { requerido = false } = {}) {
  const t = String(v ?? '').trim();
  if (!t) return requerido ? 'La cédula es obligatoria' : null;
  if (!/^\d+$/.test(t)) return 'La cédula solo puede tener números';
  if (t.length !== 10) return 'La cédula tiene exactamente 10 dígitos';
  const provincia = Number(t.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30)) return 'Los 2 primeros dígitos deben ser un código de provincia (01-24 o 30)';
  return esCedulaEc(t) ? null : 'La cédula no es válida: el dígito verificador no coincide';
}

/** Deja solo dígitos (para campos de cédula, teléfono, RUC). */
/** Máscara de nombres de persona: al escribir solo deja letras (con tildes y ñ), espacios, apóstrofes y guiones. */
export const soloNombre = (v) => String(v ?? '').replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]/g, '').replace(/\s{2,}/g, ' ');

/** Máscara de correo: sin espacios. */
export const sinEspacios = (v) => String(v ?? '').replace(/\s/g, '');

/** Máscara de texto libre: corta las secuencias de más de `n` dígitos seguidos mientras se escribe. */
export const limitarDigitos = (v, n = 4) => String(v ?? '').replace(new RegExp(`([0-9]{${n}})[0-9]+`, 'g'), '$1');

export const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '');

export function ruc(v, { requerido = false } = {}) {
  const t = String(v ?? '').trim();
  if (!t) return requerido ? 'El RUC es obligatorio' : null;
  return esRucEc(t) ? null : 'RUC no válido: 13 dígitos, provincia válida y termina en 001';
}

/**
 * Política de contraseñas (la de DescubreEC, igual que el backend): al menos PASSWORD_MIN caracteres,
 * una letra y un número. Se usa al crear o cambiar una contraseña.
 */
export const PASSWORD_MIN = 8;

/**
 * Contraseñas que se adivinan primero (igual que el backend): una palabra típica o una secuencia de
 * teclado más números, como «clave1234», «SalyCanela2026» o «qwerty123». Se miran solo las letras.
 */
const PALABRAS_COMUNES = new Set([
  'a', 'abc', 'abcd', 'abcde', 'abcdef', 'qwe', 'qwer', 'qwert', 'qwerty', 'asd', 'asdf', 'asdfg', 'zxc', 'zxcv',
  'password', 'pass', 'contrasena', 'clave', 'admin', 'administrador', 'usuario', 'user', 'root', 'login', 'test',
  'hola', 'amor', 'teamo', 'ecuador', 'quito', 'guayaquil', 'salycanela', 'sal', 'canela', 'restaurante',
  'cajero', 'mesero', 'cocina', 'cocinero', 'caja',
]);
// NFD separa la tilde de la letra («ñ» → «n» + tilde) y el filtro deja solo las letras
export const esPasswordComun = (v) => PALABRAS_COMUNES.has(String(v ?? '').normalize('NFD').toLowerCase().replace(/[^a-z]/g, ''));

/** Requisitos para la lista que se marca en vivo: [cumple, texto]. */
export const requisitosPassword = (v) => {
  const t = String(v ?? '');
  return [
    [t.length >= PASSWORD_MIN, `Al menos ${PASSWORD_MIN} caracteres`],
    [/[A-Za-z]/.test(t), 'Al menos una letra'],
    [/\d/.test(t), 'Al menos un número'],
    [!!t && !esPasswordComun(t), 'Que no sea fácil de adivinar (ej. clave123)'],
  ];
};

/** Contraseña nueva: debe cumplir la política. */
export function password(v) {
  const t = String(v ?? '');
  if (!t) return 'La contraseña es obligatoria';
  if (t.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres`;
  if (t.length > LIMITES.password) return `Máximo ${LIMITES.password} caracteres`;
  if (!/[A-Za-z]/.test(t) || !/\d/.test(t)) return 'La contraseña debe incluir letras y números';
  if (esPasswordComun(t)) return 'Es muy fácil de adivinar (una palabra común con números); elige otra';
  return null;
}

/** Nombre de usuario para iniciar sesión (3-30: letras, números, punto, guion y guion bajo). */
export function usuario(v) {
  const t = String(v ?? '').trim();
  if (!t) return 'El usuario es obligatorio';
  if (t.length < 3) return 'El usuario debe tener al menos 3 caracteres';
  if (t.length > LIMITES.usuario) return `El usuario puede tener hasta ${LIMITES.usuario} caracteres`;
  if (!RE_USUARIO.test(t)) return 'Usa solo letras, números, punto, guion o guion bajo (sin espacios)';
  return null;
}
/** Máscara de usuario: sin espacios ni caracteres no permitidos. */
export const mascaraUsuario = (v) => String(v ?? '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, LIMITES.usuario);

/** Número dentro de un rango, con decimales máximos (0 = entero). */
export function numero(v, { min, max, decimales = 2, requerido = true, que = 'El valor' } = {}) {
  if (vacio(v)) return requerido ? `${que} es obligatorio` : null;
  const n = Number(v);
  if (!Number.isFinite(n)) return `${que} debe ser un número`;
  if (decimales === 0 && !Number.isInteger(n)) return `${que} debe ser un número entero`;
  if (decimales > 0 && !new RegExp(`^-?\\d+(\\.\\d{1,${decimales}})?$`).test(String(v).trim())) return `${que} admite hasta ${decimales} decimales`;
  if (min !== undefined && n < min) return `${que} debe ser como mínimo ${min}`;
  if (max !== undefined && n > max) return `${que} no puede superar ${max.toLocaleString('es-EC')}`;
  return null;
}

/** Fecha AAAA-MM-DD dentro de [min, max] (ambas en el mismo formato). */
export function fecha(v, { min, max, requerido = true, que = 'La fecha' } = {}) {
  if (vacio(v)) return requerido ? `${que} es obligatoria` : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) return `${que} no es válida`;
  if (min && v < min) return `${que} no puede ser anterior al ${min.split('-').reverse().join('/')}`;
  if (max && v > max) return `${que} no puede ser posterior al ${max.split('-').reverse().join('/')}`;
  return null;
}

export const hora = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v ?? '') ? null : 'Usa el formato HH:MM (24 h), ej. 08:30');

/** Hoy y dentro de N días en hora de Ecuador (AAAA-MM-DD). */
export const hoyEc = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
export const enDias = (n) => new Date(Date.parse(hoyEc()) + n * 86400000).toISOString().slice(0, 10);

/** Quita las claves sin error: { a: null, b: 'x' } → { b: 'x' }. */
export const limpiar = (errs) => Object.fromEntries(Object.entries(errs).filter(([, v]) => v));

/**
 * Descripción de un gasto (Caja y panel): texto real que diga qué se compró o pagó.
 * 3+ letras, sin series de más de 6 números ni texto repetido («asdasdasd», «12312313123»).
 */
export function descripcionGasto(v) {
  const t = String(v ?? '').trim();
  const e = texto(t, { min: 3, max: LIMITES.descripcionGasto, que: 'La descripción', maxDigitos: 6 });
  if (e) return e;
  if ((t.match(new RegExp(LETRA.source, 'g')) ?? []).length < 3) return 'La descripción debe tener al menos 3 letras (ej. «Compra de gas»)';
  if (esTextoRepetitivo(t.toLowerCase().replace(/\s+/g, ''))) return 'Escribe qué se compró o pagó, no texto repetido';
  return null;
}

/**
 * Máscara de la descripción de un gasto mientras se escribe: solo letras, números, espacios y signos
 * comunes, a lo más 6 números seguidos y sin repetir el mismo carácter más de 3 veces
 * («12312313123131» queda en «123123»). La validación completa la hace descripcionGasto.
 */
export function mascaraDescripcionGasto(v) {
  return String(v ?? '')
    .replace(/[^\p{L}\d\s.,;:()\-/#&+%'"$]/gu, '')
    .replace(/\d{7,}/g, (m) => m.slice(0, 6))
    .replace(/(.)\1{3,}/gu, '$1$1$1')
    .replace(/^\s+/, '')
    .replace(/\s{2,}/g, ' ');
}

/**
 * Contraseña genérica para dictarle a un empleado que olvidó la suya: una palabra de cocina y cuatro
 * cifras al azar («Choclo4827»). Cumple la política (letras y números, 8+ caracteres, no común).
 */
const PALABRAS_GENERICAS = ['Choclo', 'Mote', 'Quinua', 'Mora', 'Papaya', 'Naranjilla', 'Tomate', 'Maracuya', 'Guayaba', 'Panela', 'Achiote', 'Tostado', 'Llapingacho', 'Morocho', 'Humita'];
export function passwordGenerica() {
  const n = new Uint32Array(2);
  crypto.getRandomValues(n);
  return `${PALABRAS_GENERICAS[n[0] % PALABRAS_GENERICAS.length]}${String(1000 + (n[1] % 9000))}`;
}

import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Reglas de validación del dominio, compartidas por todos los DTO. Las regex son las que ya
 * usan migracion/server (mensajes.service.ts) y el sitio estático: no las cambies sin cambiar
 * también el frontend (frontend/src/utils/validation.js).
 */

/** Correo: el mismo regex de migracion/server (formulario de contacto, cobro, nota de venta). */
export const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MSG_EMAIL = 'debe ser un correo válido (ej. nombre@correo.com)';

/** Teléfono ecuatoriano: celular 09XXXXXXXX o fijo 0[2-7]XXXXXXX. */
export const RE_TELEFONO_EC = /^(09\d{8}|0[2-7]\d{7})$/;
export const MSG_TELEFONO_EC = 'debe ser un teléfono ecuatoriano: celular 09XXXXXXXX (10 dígitos) o fijo 0[2-7]XXXXXXX (9 dígitos)';

/** Nombre del formulario de contacto (mensajes.service.ts): letras, espacios, apóstrofe y guion, 2..60. */
export const RE_NOMBRE_CONTACTO = /^[a-záéíóúüñA-ZÁÉÍÓÚÜÑ\s'-]{2,60}$/;

/** Nombre de persona: solo letras, espacios, apóstrofes, puntos y guiones; con al menos 2 letras. */
export const RE_NOMBRE_PERSONA = /^(?=(?:.*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]){2})[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]+$/;

/** Fecha 'YYYY-MM-DD'. */
export const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Color de categoría '#RRGGBB'. */
export const RE_COLOR_HEX = /^#[0-9A-Fa-f]{6}$/;

/** Letras del español (incluye tildes, ñ y ü). */
const LETRA = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/;

/** Cédula ecuatoriana: provincia 01-24 (o 30), tercer dígito 0-5 y dígito verificador módulo 10. */
export function esCedulaEc(c: string): boolean {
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

/** RUC ecuatoriano: 13 dígitos, provincia 01-24 (o 30), tercer dígito 0-6 o 9, establecimiento 001+. */
export function esRucEc(r: string): boolean {
  if (!/^\d{13}$/.test(r)) return false;
  const provincia = Number(r.slice(0, 2));
  const tercero = Number(r[2]);
  return ((provincia >= 1 && provincia <= 24) || provincia === 30) && (tercero <= 6 || tercero === 9) && Number(r.slice(10)) >= 1;
}

/** Fecha real del calendario en formato YYYY-MM-DD (rechaza 2026-02-30). */
export function esFechaValida(v: string): boolean {
  if (typeof v !== 'string' || !RE_FECHA.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * Texto legible: tiene letras, las letras son al menos la mitad de los caracteres alfanuméricos,
 * ningún carácter se repite 6+ veces seguidas ("aaaaaa") y no hay más de 10 dígitos seguidos.
 */
export function esTextoLegible(t: string): boolean {
  const letras = (t.match(new RegExp(LETRA.source, 'g')) ?? []).length;
  const digitos = (t.match(/\d/g) ?? []).length;
  return letras > 0 && letras >= digitos && !/(.)\1{5,}/u.test(t) && !/\d{11,}/.test(t);
}

/** Longitud de la secuencia de dígitos seguidos más larga ("Mesa 12" → 2). */
export const maxDigitosSeguidos = (t: string) => Math.max(0, ...(t.match(/\d+/g) ?? []).map((x) => x.length));

function decorador(nombre: string, validar: (v: unknown) => boolean, mensaje: string, opciones?: ValidationOptions) {
  return (objeto: object, propiedad: string) =>
    registerDecorator({
      name: nombre,
      target: objeto.constructor,
      propertyName: propiedad,
      options: { message: mensaje.replace('$property', propiedad), ...opciones },
      validator: { validate: validar },
    });
}

const cadaTexto = (v: unknown, ok: (t: string) => boolean) =>
  Array.isArray(v) ? v.every((x) => typeof x === 'string' && ok(x)) : typeof v === 'string' && ok(v);

/** El texto debe ser legible (rechaza "12312312", "----" o "aaaaaaaa"). */
export const ContieneLetras = (opciones?: ValidationOptions) =>
  decorador('contieneLetras', (v) => cadaTexto(v, esTextoLegible), '$property debe ser texto legible (principalmente letras)', opciones);

/** Como máximo `max` dígitos seguidos (nombres, motivos). */
export const SinNumerosLargos = (max = 4, opciones?: ValidationOptions) =>
  decorador('sinNumerosLargos', (v) => cadaTexto(v, (t) => maxDigitosSeguidos(t) <= max), `$property no puede tener más de ${max} dígitos seguidos`, opciones);

export const EsDocumentoEc = (opciones?: ValidationOptions) =>
  decorador('esDocumentoEc', (v) => typeof v === 'string' && (v === '' || esCedulaEc(v)), '$property debe ser una cédula ecuatoriana válida (10 dígitos con dígito verificador)', opciones);

export const EsRucEc = (opciones?: ValidationOptions) =>
  decorador('esRucEc', (v) => typeof v === 'string' && esRucEc(v), '$property debe ser un RUC ecuatoriano válido (13 dígitos, termina en 001)', opciones);

/** Correo con RE_EMAIL (más permisivo y alineado con el frontend que @IsEmail). */
export const EsEmail = (opciones?: ValidationOptions) =>
  decorador('esEmail', (v) => typeof v === 'string' && v.length <= 160 && RE_EMAIL.test(v), `$property ${MSG_EMAIL}`, opciones);

/**
 * Política de contraseñas (la de DescubreEC): al menos PASSWORD_MIN caracteres, una letra y un número.
 * Se exige al crear o cambiar una contraseña (registro, cambio de contraseña, empleados); el login no la
 * revisa, así las contraseñas anteriores siguen sirviendo hasta que se cambien.
 */
export const PASSWORD_MIN = 8;
export const RE_PASSWORD_SEGURA = /^(?=.*[A-Za-z])(?=.*\d).+$/;
export const MSG_PASSWORD_SEGURA = 'debe incluir al menos una letra y un número';

/**
 * Contraseñas que se adivinan primero: una palabra típica (o una secuencia de teclado) más números,
 * como «clave1234», «SalyCanela2026» o «qwerty123». Se miran solo las letras, sin tildes ni mayúsculas.
 */
const PALABRAS_COMUNES = new Set([
  'a', 'abc', 'abcd', 'abcde', 'abcdef', 'qwe', 'qwer', 'qwert', 'qwerty', 'asd', 'asdf', 'asdfg', 'zxc', 'zxcv',
  'password', 'pass', 'contrasena', 'clave', 'admin', 'administrador', 'usuario', 'user', 'root', 'login', 'test',
  'hola', 'amor', 'teamo', 'ecuador', 'quito', 'guayaquil', 'salycanela', 'sal', 'canela', 'restaurante',
  'cajero', 'mesero', 'cocina', 'cocinero', 'caja',
]);
export const MSG_PASSWORD_COMUN = 'es demasiado fácil de adivinar (una palabra común con números); elige otra';
export const esPasswordComun = (v: unknown): boolean => {
  if (typeof v !== 'string') return false;
  // NFD separa la tilde de la letra («ñ» → «n» + tilde) y el filtro deja solo las letras
  const letras = v.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '');
  return PALABRAS_COMUNES.has(letras);
};
/** La contraseña no es de las que se adivinan primero (esPasswordComun). */
export const NoEsPasswordComun = (opciones?: ValidationOptions) =>
  decorador('noEsPasswordComun', (v) => !esPasswordComun(v), `$property ${MSG_PASSWORD_COMUN}`, opciones);

/** Teléfono ecuatoriano con RE_TELEFONO_EC. */
export const EsTelefonoEc = (opciones?: ValidationOptions) =>
  decorador('esTelefonoEc', (v) => typeof v === 'string' && RE_TELEFONO_EC.test(v), `$property ${MSG_TELEFONO_EC}`, opciones);

/** Fecha YYYY-MM-DD válida del calendario. */
export const EsFecha = (opciones?: ValidationOptions) =>
  decorador('esFecha', (v) => typeof v === 'string' && esFechaValida(v), '$property debe ser una fecha con formato AAAA-MM-DD', opciones);

import { TransformFnParams } from 'class-transformer';

/** Recorta espacios si el valor es texto (para @Transform(trim)). */
export const trim = ({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value);

/** Recorta y pasa a minúsculas (correos): @Transform(lower). */
export const lower = ({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim().toLowerCase() : value);

/** Texto vacío → undefined (campos opcionales que el frontend manda como ''). */
export const vacioAUndefined = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

/** 'true'/'false' de un query string → boolean (para @Transform en query DTOs). */
export const aBooleano = ({ value }: TransformFnParams): unknown => (value === 'true' ? true : value === 'false' ? false : value);

/** Quita tildes y diacríticos (U+0300–U+036F) y pasa a minúsculas: comparar nombres sin `unaccent`. */
export const sinAcentos = (s: string): string => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Title Case del sitio estático (`_normalizarTitleCase`, vista-admin.js): capitaliza cada racha
 * de letras (funciona pegado a paréntesis y respeta acentos) y deja tal cual las siglas cortas
 * escritas en mayúsculas (2 a 4 letras, p. ej. "BBQ").
 */
export function titleCase(nombre: string): string {
  return (nombre ?? '').trim().replace(/\p{L}+/gu, (palabra) => {
    if (palabra.length >= 2 && palabra.length <= 4 && palabra === palabra.toUpperCase()) return palabra;
    const min = palabra.toLowerCase();
    return min.charAt(0).toUpperCase() + min.slice(1);
  });
}

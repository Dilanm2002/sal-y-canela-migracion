/**
 * Estilos de marca para los Excel (05 §8.10, literal). Librería: xlsx-js-style (escribe estilos;
 * la xlsx comunitaria no). Se carga con import() diferido: no pesa en ninguna página hasta exportar.
 */
export const PALETA = { CINNAMON: 'C8561A', BROWN_DARK: '3B1A08', CREAM: 'FDF6EE', WHITE: 'FFFFFF', BORDER: 'E0C9B0', ROJO_ANULADO: 'FDECEC', ROJO_TEXTO: '991B1B' };
const thin = { style: 'thin', color: { rgb: PALETA.BORDER } };
export const borderAll = { top: thin, bottom: thin, left: thin, right: thin };
export const S = {
  title: { font: { bold: true, sz: 16, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  subtitle: { font: { sz: 10, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  seccion: { font: { bold: true, sz: 11, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  label: { font: { bold: true, color: { rgb: PALETA.BROWN_DARK } }, fill: { fgColor: { rgb: PALETA.CREAM } }, border: borderAll },
  value: { font: { color: { rgb: PALETA.BROWN_DARK } }, border: borderAll },
  valueBold: { font: { bold: true, color: { rgb: PALETA.CINNAMON } }, border: borderAll },
  header: { font: { bold: true, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'center', vertical: 'center' }, border: borderAll },
  cell: (bg) => ({ font: { color: { rgb: PALETA.BROWN_DARK } }, fill: { fgColor: { rgb: bg } }, border: borderAll, alignment: { vertical: 'center' } }),
  cellRight: (bg) => ({ ...S.cell(bg), alignment: { horizontal: 'right', vertical: 'center' } }),
  cellCenter: (bg) => ({ ...S.cell(bg), alignment: { horizontal: 'center', vertical: 'center' } }),
};
export const MONEY_FMT = '"$"#,##0.00';
export const INT_FMT = '0';
/** Celda con estilo; z SIEMPRE explícito (evita heredar el formato moneda de la celda vecina en algunos lectores). */
export const cell = (v, s, z) => {
  const c = { v, s };
  c.z = z || (typeof v === 'number' ? INT_FMT : 'General');
  if (typeof v === 'number') c.t = 'n';
  return c;
};
export const merge = (ws, r1, c1, r2, c2) => { (ws['!merges'] ??= []).push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } }); };
/** Fondo de fila alternado: blanco / crema. */
export const filaBg = (i) => (i % 2 === 0 ? PALETA.WHITE : PALETA.CREAM);
/** Carga diferida de la librería (módulo con .utils y .writeFile). */
export const cargarXlsx = () => import('xlsx-js-style').then((m) => m.default ?? m);

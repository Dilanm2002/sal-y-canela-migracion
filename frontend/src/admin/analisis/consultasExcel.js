/**
 * Excel de Consultas (05 §9.9, `_exportarConsultasExcel`): hoja «Consulta» con estilo de marca.
 * Filas = las visibles con el filtro actual, ordenadas por valor desc; por categoría trae SIEMPRE el desglose.
 */
import { S, cell, merge, filaBg, MONEY_FMT, INT_FMT, cargarXlsx } from '../excelMarca';
import { LINEA_RUC, hojaDesdeFilas } from './comun';

const nombreFila = (f) => (f.tipo ? `${f.nombre} — ${f.tipo}` : f.nombre);

/**
 * @param {{ desde, hasta, agrupar: 'producto'|'categoria', filas: object[], totales: { cantidad, valor, almuerzos, segundos } }} d
 */
export async function exportarConsultasExcel({ desde, hasta, agrupar, filas, totales }) {
  const XLSX = await cargarXlsx();
  const porCat = agrupar === 'categoria';
  const f = [];
  f.push([cell('Sal y Canela — Consulta de Ventas', S.title), cell('', S.title), cell('', S.title), cell('', S.title)]);
  f.push([cell(LINEA_RUC, S.subtitle), cell('', S.subtitle), cell('', S.subtitle), cell('', S.subtitle)]);
  f.push([]);
  const par = (l, v, z) => [cell(l, S.label), cell(v, S.value, z), cell('', S.value), cell('', S.value)];
  f.push(par('Desde', desde));
  f.push(par('Hasta', hasta));
  f.push(par('Agrupado por', porCat ? 'Categoría' : 'Producto'));
  if (totales.almuerzos || totales.segundos) {
    f.push(par('Almuerzos completos', totales.almuerzos, INT_FMT));
    f.push(par('Segundos', totales.segundos, INT_FMT));
  }
  f.push(par('Generado', new Date().toLocaleString('es-EC')));
  f.push([]);
  f.push([cell(porCat ? 'Categoría' : 'Producto', S.header), cell('Cantidad', S.header), cell('Precio Unit.', S.header), cell('Valor', S.header)]);

  let i = 0;
  const fila = (nombre, r, negrita) => {
    const bg = filaBg(i++);
    const sNombre = negrita ? { ...S.cell(bg), font: { ...S.cell(bg).font, bold: true } } : S.cell(bg);
    f.push([
      cell(nombre, sNombre),
      cell(r.cantidad, S.cellCenter(bg), INT_FMT),
      r.precio == null ? cell('—', S.cellRight(bg)) : cell(r.precio, S.cellRight(bg), MONEY_FMT),
      cell(r.valor, S.cellRight(bg), MONEY_FMT),
    ]);
  };
  [...filas].sort((a, b) => b.valor - a.valor).forEach((r) => {
    fila(nombreFila(r), r, porCat);
    if (porCat && r.detalle) r.detalle.forEach((d) => fila(`    ↳ ${nombreFila(d)}`, d, false));
  });
  f.push([
    cell('TOTAL', S.label),
    cell(totales.cantidad, { ...S.valueBold, alignment: { horizontal: 'center' } }, INT_FMT),
    cell('—', { ...S.value, alignment: { horizontal: 'right' } }),
    cell(totales.valor, S.valueBold, MONEY_FMT),
  ]);

  const ws = hojaDesdeFilas(XLSX, f, { cols: [44, 12, 14, 14], alturas: [26] });
  merge(ws, 0, 0, 0, 3);
  merge(ws, 1, 0, 1, 3);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Consulta');
  XLSX.writeFile(wb, `sal-y-canela-consulta-${desde}_a_${hasta}.xlsx`);
}

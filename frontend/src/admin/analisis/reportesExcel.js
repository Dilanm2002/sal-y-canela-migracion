/**
 * Excel de Reportes: 5 hojas con estilo de marca (05 §8.10, `_exportarReporteExcel`).
 * Reutiliza los datos ya cargados en pantalla.
 */
import { S, PALETA, cell, merge, filaBg, MONEY_FMT, INT_FMT, cargarXlsx } from '../excelMarca';
import { fmtFechaHoraCorta, num } from '../../utils/format';
import { LINEA_DIRECCION, LINEA_RUC, clienteDe, desglosePorMetodo, hojaDesdeFilas, itemsDe, mesaDe, metodoDePedido } from './comun';

const vacia = (n, s = S.value) => Array.from({ length: n }, () => cell('', s));

/**
 * @param {{ periodo: 'hoy'|'semana'|'mes', periodoLabel: string, desde: string, hasta: string,
 *           cobrados: object[], anulados: object[], productos: {label,unidades,ingresos}[], categorias: {label,unidades,ingresos}[] }} d
 */
export async function exportarReporteExcel(d) {
  const XLSX = await cargarXlsx();
  const wb = XLSX.utils.book_new();
  const { cobrados, anulados } = d;
  const totalVendido = cobrados.reduce((s, p) => s + num(p.ped_total), 0);
  const valorAnulado = anulados.reduce((s, p) => s + num(p.ped_total), 0);
  const porMetodo = desglosePorMetodo(cobrados);

  // 1. Resumen
  const f = [];
  f.push([cell('Sal y Canela — Reporte de Ventas', S.title), cell('', S.title), cell('', S.title)]);
  f.push([cell(LINEA_RUC, S.subtitle), cell('', S.subtitle), cell('', S.subtitle)]);
  f.push([cell(LINEA_DIRECCION, S.subtitle), cell('', S.subtitle), cell('', S.subtitle)]);
  f.push([]);
  f.push([cell('Período', S.label), cell(d.periodoLabel, S.value), cell('', S.value)]);
  f.push([cell('Desde', S.label), cell(d.desde, S.value), cell('', S.value)]);
  f.push([cell('Hasta', S.label), cell(d.hasta, S.value), cell('', S.value)]);
  f.push([cell('Generado', S.label), cell(new Date().toLocaleString('es-EC'), S.value), cell('', S.value)]);
  f.push([]);
  f.push([cell('Indicadores', S.seccion), cell('', S.seccion), cell('', S.seccion)]); // fila 10 (índice 9)
  f.push([cell('Total vendido', S.label), cell(totalVendido, S.valueBold, MONEY_FMT), cell('', S.value)]);
  f.push([cell('Pedidos cobrados', S.label), cell(cobrados.length, S.value, INT_FMT), cell('', S.value)]);
  f.push([cell('Promedio por pedido', S.label), cell(cobrados.length ? totalVendido / cobrados.length : 0, S.value, MONEY_FMT), cell('', S.value)]);
  f.push([cell('Pedidos anulados', S.label), cell(anulados.length, S.value, INT_FMT), cell('', S.value)]);
  f.push([cell('Valor anulado (no vendido)', S.label), cell(valorAnulado, S.value, MONEY_FMT), cell('', S.value)]);
  f.push([]);
  f.push([cell('Desglose por método de pago', S.seccion), cell('', S.seccion), cell('', S.seccion)]); // fila 17 (índice 16)
  f.push([cell('Método', S.header), cell('Pedidos', S.header), cell('Total', S.header)]);
  Object.entries(porMetodo)
    .sort((a, b) => b[1].total - a[1].total)
    .forEach(([m, info], i) => {
      const bg = filaBg(i);
      f.push([cell(m, S.cell(bg)), cell(info.cantidad, S.cellCenter(bg), INT_FMT), cell(info.total, S.cellRight(bg), MONEY_FMT)]);
    });
  const alturas = f.map((_, i) => (i === 0 ? 26 : i < 3 ? 16 : undefined));
  const wsRes = hojaDesdeFilas(XLSX, f, { cols: [26, 20, 16], alturas });
  [0, 1, 2, 9, 16].forEach((r) => merge(wsRes, r, 0, r, 2));
  XLSX.utils.book_append_sheet(wb, wsRes, 'Resumen');

  // 2. Pedidos
  const fp = [[cell('Fecha / Hora', S.header), cell('Mesa', S.header), cell('Cliente', S.header), cell('Ítems', S.header), cell('Método de pago', S.header), cell('Total', S.header)]];
  cobrados.forEach((p, i) => {
    const bg = filaBg(i);
    fp.push([
      cell(fmtFechaHoraCorta(p.ped_cobrado_en), S.cell(bg)),
      cell(mesaDe(p), S.cell(bg)),
      cell(clienteDe(p), S.cell(bg)),
      cell(itemsDe(p), S.cellCenter(bg), INT_FMT),
      cell(metodoDePedido(p), S.cell(bg)),
      cell(num(p.ped_total), S.cellRight(bg), MONEY_FMT),
    ]);
  });
  XLSX.utils.book_append_sheet(wb, hojaDesdeFilas(XLSX, fp, { cols: [20, 14, 22, 8, 16, 14] }), 'Pedidos');

  // 3. Anulados
  const fa = [[cell('Fecha / Hora', S.header), cell('Mesa', S.header), cell('Cliente', S.header), cell('Total', S.header), cell('Motivo', S.header), cell('Anulado por', S.header)]];
  const sAn = S.cell(PALETA.ROJO_ANULADO);
  const sAnTotal = { ...S.cellRight(PALETA.ROJO_ANULADO), font: { bold: true, color: { rgb: PALETA.ROJO_TEXTO } } };
  if (anulados.length) {
    anulados.forEach((p) => {
      fa.push([
        cell(fmtFechaHoraCorta(p.ped_anulado_en), sAn),
        cell(mesaDe(p), sAn),
        cell(clienteDe(p), sAn),
        cell(num(p.ped_total), sAnTotal, MONEY_FMT),
        cell(p.ped_motivo_anulacion || '—', sAn),
        cell(p.anulado_por_nombre || '—', sAn),
      ]);
    });
  } else {
    fa.push([cell('Sin pedidos anulados en este período', { font: { italic: true, color: { rgb: PALETA.BROWN_DARK } } })]);
  }
  const wsAn = hojaDesdeFilas(XLSX, fa, { cols: [20, 14, 22, 12, 34, 20] });
  if (!anulados.length) merge(wsAn, 1, 0, 1, 5);
  XLSX.utils.book_append_sheet(wb, wsAn, 'Anulados');

  // 4. Top productos (todos, por ingresos desc)
  const ft = [[cell('Producto', S.header), cell('Unidades vendidas', S.header), cell('Ingresos', S.header)]];
  [...d.productos].sort((a, b) => b.ingresos - a.ingresos).forEach((r, i) => {
    const bg = filaBg(i);
    ft.push([cell(r.label, S.cell(bg)), cell(r.unidades, S.cellCenter(bg), INT_FMT), cell(r.ingresos, S.cellRight(bg), MONEY_FMT)]);
  });
  XLSX.utils.book_append_sheet(wb, hojaDesdeFilas(XLSX, ft.length > 1 ? ft : [...ft, vacia(3)], { cols: [36, 18, 14] }), 'Top productos');

  // 5. Por categoría
  const fc = [[cell('Categoría', S.header), cell('Unidades vendidas', S.header), cell('Ingresos', S.header)]];
  [...d.categorias].sort((a, b) => b.ingresos - a.ingresos).forEach((r, i) => {
    const bg = filaBg(i);
    fc.push([cell(r.label, S.cell(bg)), cell(r.unidades, S.cellCenter(bg), INT_FMT), cell(r.ingresos, S.cellRight(bg), MONEY_FMT)]);
  });
  XLSX.utils.book_append_sheet(wb, hojaDesdeFilas(XLSX, fc.length > 1 ? fc : [...fc, vacia(3)], { cols: [28, 18, 14] }), 'Por categoría');

  const nombre = `sal-y-canela-reporte-${d.periodo}-${d.desde}${d.periodo !== 'hoy' ? `_a_${d.hasta}` : ''}.xlsx`;
  XLSX.writeFile(wb, nombre);
}

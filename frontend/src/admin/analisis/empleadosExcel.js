/**
 * Excel de Reportes › Empleados: mismo estilo de marca que «Reporte de Ventas» y «Consulta»
 * (título, RUC y dirección, datos del período, encabezado café, filas alternas y fila TOTAL).
 * Hoja «Días trabajados» (con las multas y descuentos del período y su motivo) y, si se eligieron
 * todos los empleados, «Por empleado».
 */
import { S, cell, merge, filaBg, INT_FMT, cargarXlsx } from '../excelMarca';
import { fmtDate, fmtHora } from '../../utils/format';
import { LINEA_DIRECCION, LINEA_RUC, hojaDesdeFilas } from './comun';

const HORAS_FMT = '0.00';
const horasDec = (min) => Math.round(((min ?? 0) / 60) * 100) / 100;
const textoHoras = (min) => {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};

/** Encabezado común: título, RUC, dirección y los datos del filtro, ocupando `n` columnas. */
function cabecera(f, n, titulo, datos) {
  const ancho = (v, s) => [cell(v, s), ...Array.from({ length: n - 1 }, () => cell('', s))];
  f.push(ancho(titulo, S.title));
  f.push(ancho(LINEA_RUC, S.subtitle));
  f.push(ancho(LINEA_DIRECCION, S.subtitle));
  f.push([]);
  for (const [l, v, z] of datos) f.push([cell(l, S.label), cell(v, S.value, z), ...Array.from({ length: n - 2 }, () => cell('', S.value))]);
  f.push([]);
}

/**
 * @param {{ empleado: string, todos: boolean, desde: string, hasta: string, filas: object[],
 *           porEmpleado: { nombre, dias, minutos, sinSalida }[], totalMin: number, sinSalida: number }} d
 */
export async function exportarEmpleadosExcel({ empleado, todos, desde, hasta, filas, porEmpleado, totalMin, sinSalida, descuentos = [] }) {
  const XLSX = await cargarXlsx();
  const wb = XLSX.utils.book_new();
  const totalDescuentos = descuentos.reduce((t, d) => t + Number(d.desc_monto), 0);
  const datos = [
    ['Empleado', empleado],
    ['Desde', desde],
    ['Hasta', hasta],
    ['Días trabajados', filas.length, INT_FMT],
    ['Total de horas', `${textoHoras(totalMin) || '0 min'} (${horasDec(totalMin).toFixed(2)} h)`],
    ...(sinSalida ? [['Días sin salida marcada', sinSalida, INT_FMT]] : []),
    ...(descuentos.length ? [['Multas y descuentos', `${descuentos.length} · $${totalDescuentos.toFixed(2)}`]] : []),
    ['Generado', new Date().toLocaleString('es-EC')],
  ];

  // 1. Días trabajados
  const cols = todos ? ['Empleado', 'Fecha', 'Día', 'Entrada', 'Salida', 'Horas', 'Horas (decimal)'] : ['Fecha', 'Día', 'Entrada', 'Salida', 'Horas', 'Horas (decimal)'];
  const n = cols.length;
  const f = [];
  cabecera(f, n, 'Sal y Canela — Reporte de Empleados', datos);
  const filaHeader = f.length;
  f.push(cols.map((c) => cell(c, S.header)));
  filas.forEach((a, i) => {
    const bg = filaBg(i);
    f.push([
      ...(todos ? [cell(a.nombre, S.cell(bg))] : []),
      cell(fmtDate(a.asis_fecha), S.cellCenter(bg)),
      cell(fmtDate(a.asis_fecha, { weekday: 'long' }), S.cell(bg)),
      cell(fmtHora(a.asis_entrada) || '—', S.cellCenter(bg)),
      cell(a.asis_salida ? fmtHora(a.asis_salida) : 'Sin salida', S.cellCenter(bg)),
      cell(a.minutos != null ? textoHoras(a.minutos) : '—', S.cellRight(bg)),
      a.minutos != null ? cell(horasDec(a.minutos), S.cellRight(bg), HORAS_FMT) : cell('—', S.cellRight(bg)),
    ]);
  });
  f.push([
    cell(`TOTAL · ${filas.length} ${filas.length === 1 ? 'día' : 'días'}`, S.label),
    ...Array.from({ length: n - 3 }, () => cell('', S.label)),
    cell(textoHoras(totalMin) || '0 min', { ...S.valueBold, alignment: { horizontal: 'right' } }),
    cell(horasDec(totalMin), { ...S.valueBold, alignment: { horizontal: 'right' } }, HORAS_FMT),
  ]);
  const filaTotal = f.length - 1;

  // Multas y descuentos con su motivo, en la misma hoja: Fecha · Motivo (varias columnas) · En nómina · Monto
  const unidas = []; // filas cuyo motivo ocupa de la columna 1 a la n - 3
  let filaTitulo = -1;
  let filaTotalMultas = -1;
  if (descuentos.length) {
    const fila = (primera, motivo, nomina, monto) => [primera, motivo, ...Array.from({ length: n - 4 }, () => cell('', motivo.s)), nomina, monto];
    f.push(cols.map(() => cell('', {})));
    f.push(fila(cell('Multas y descuentos', S.label), cell('', S.label), cell('', S.label), cell('', S.label)));
    filaTitulo = f.length - 1;
    unidas.push(f.length);
    f.push(fila(cell('Fecha', S.header), cell('Motivo', S.header), cell('En nómina', S.header), cell('Monto', S.header)));
    descuentos.forEach((d, i) => {
      const bg = filaBg(i);
      unidas.push(f.length);
      f.push(fila(
        cell(fmtDate(d.desc_fecha), S.cellCenter(bg)),
        cell(`${todos ? `${d.nombre}: ` : ''}${d.desc_motivo || 'Sin motivo'}`, S.cell(bg)),
        cell(d.desc_aplicado ? 'Descontado' : 'Por descontar', S.cellCenter(bg)),
        cell(-Number(d.desc_monto), S.cellRight(bg), '0.00'),
      ));
    });
    f.push([
      cell(`TOTAL · ${descuentos.length} ${descuentos.length === 1 ? 'registro' : 'registros'}`, S.label),
      ...Array.from({ length: n - 2 }, () => cell('', S.label)),
      cell(-totalDescuentos, { ...S.valueBold, alignment: { horizontal: 'right' } }, '0.00'),
    ]);
    filaTotalMultas = f.length - 1;
  }

  const ws = hojaDesdeFilas(XLSX, f, { cols: todos ? [28, 14, 22, 14, 14, 14, 14] : [14, 24, 14, 14, 16, 14], alturas: [26, 16, 16] });
  [0, 1, 2].forEach((r) => merge(ws, r, 0, r, n - 1));
  merge(ws, filaTotal, 0, filaTotal, n - 3);
  unidas.forEach((r) => merge(ws, r, 1, r, n - 3));
  if (descuentos.length) {
    merge(ws, filaTitulo, 0, filaTitulo, n - 1);
    merge(ws, filaTotalMultas, 0, filaTotalMultas, n - 2);
  }
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: filaHeader, c: 0 }, e: { r: filaHeader, c: n - 1 } }) };
  XLSX.utils.book_append_sheet(wb, ws, 'Días trabajados');

  // 2. Por empleado (solo con «Todos los empleados»)
  if (todos && porEmpleado.length) {
    const fe = [];
    cabecera(fe, 5, 'Sal y Canela — Horas por empleado', [['Desde', desde], ['Hasta', hasta], ['Generado', new Date().toLocaleString('es-EC')]]);
    fe.push(['Empleado', 'Días', 'Horas', 'Horas (decimal)', 'Sin salida'].map((c) => cell(c, S.header)));
    porEmpleado.forEach((r, i) => {
      const bg = filaBg(i);
      fe.push([
        cell(r.nombre, S.cell(bg)),
        cell(r.dias, S.cellCenter(bg), INT_FMT),
        cell(textoHoras(r.minutos) || '0 min', S.cellRight(bg)),
        cell(horasDec(r.minutos), S.cellRight(bg), HORAS_FMT),
        cell(r.sinSalida, S.cellCenter(bg), INT_FMT),
      ]);
    });
    fe.push([
      cell('TOTAL', S.label),
      cell(filas.length, { ...S.valueBold, alignment: { horizontal: 'center' } }, INT_FMT),
      cell(textoHoras(totalMin) || '0 min', { ...S.valueBold, alignment: { horizontal: 'right' } }),
      cell(horasDec(totalMin), { ...S.valueBold, alignment: { horizontal: 'right' } }, HORAS_FMT),
      cell(sinSalida, { ...S.valueBold, alignment: { horizontal: 'center' } }, INT_FMT),
    ]);
    const wse = hojaDesdeFilas(XLSX, fe, { cols: [30, 10, 16, 16, 12], alturas: [26, 16, 16] });
    [0, 1, 2].forEach((r) => merge(wse, r, 0, r, 4));
    XLSX.utils.book_append_sheet(wb, wse, 'Por empleado');
  }

  const slug = (todos ? 'todos' : empleado).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  XLSX.writeFile(wb, `sal-y-canela-empleados-${slug}-${desde}_a_${hasta}.xlsx`);
}

/**
 * Reporte de empleados en PDF: se genera en el navegador (jsPDF) y se descarga directo a
 * «Descargas», sin abrir pestañas ni el diálogo de impresión. Lleva el logo del local, el período,
 * las cifras del período, los días con entrada, salida y horas, y las multas y descuentos.
 * Mismos datos que la pantalla Reportes › Empleados y su Excel. jsPDF se carga solo al usarlo.
 */
import { dinero, fmtDate, fmtHora, num, todayEc } from '../../utils/format';

const CAFE = [59, 26, 8];
const CANELA = [169, 72, 26];
const CREMA = [243, 220, 200];
const GRIS = [107, 74, 54];
const LINEA = [230, 214, 194];
const ROJO = [180, 35, 24];

const horas = (min) => {
  if (min == null) return '—';
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};
const dia = (s) => `${fmtDate(s, { weekday: 'short' }).replace('.', '')} ${fmtDate(s, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
// La fuente estándar del PDF no tiene «−» (signo menos): se usa el guion
const menos = (v) => `-${dinero(v)}`;

/** El logo (favicon.svg) como PNG para el PDF; null si no se puede cargar. */
function logoPng(origen) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 160;
        c.height = 160;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#FFF8EF';
        ctx.fillRect(0, 0, 160, 160);
        ctx.drawImage(img, 12, 12, 136, 136);
        resolve(c.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `${origen}/favicon.svg`;
  });
}

/** Nombre del archivo: «Reporte-Andres-Quispe-2026-10-20-a-2026-11-20.pdf». */
export const nombreArchivoPdf = (empleado, desde, hasta) =>
  `Reporte-${String(empleado).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'empleados'}-${desde}-a-${hasta}.pdf`;

/** Arma el PDF y lo descarga. Devuelve el nombre del archivo. */
export async function exportarEmpleadosPdf({ empleado, todos, desde, hasta, filas, porEmpleado = [], totalMin, sinSalida, descuentos = [], origen = window.location.origin }) {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), logoPng(origen)]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const ancho = doc.internal.pageSize.getWidth();
  const M = 14; // margen

  const totalDesc = descuentos.reduce((s, d) => s + num(d.desc_monto), 0);
  const porDescontar = descuentos.filter((d) => !d.desc_aplicado).reduce((s, d) => s + num(d.desc_monto), 0);
  const completos = filas.filter((a) => a.minutos != null).length;
  const promedio = completos ? Math.round(totalMin / completos) : 0;
  const generado = `${fmtDate(todayEc(), { day: '2-digit', month: '2-digit', year: 'numeric' })} ${new Date().toLocaleTimeString('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit' })}`;

  // ── Encabezado café con el logo ──
  doc.setFillColor(...CAFE);
  doc.roundedRect(M, 12, ancho - 2 * M, 22, 3, 3, 'F');
  if (logo) doc.addImage(logo, 'PNG', M + 4, 15, 16, 16);
  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.text('Sal y Canela', M + (logo ? 24 : 6), 23.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...CREMA);
  doc.text('RESTAURANTE', M + (logo ? 24 : 6), 28.5, { charSpace: 0.6 });
  doc.text('Generado el', ancho - M - 4, 21, { align: 'right' });
  doc.text(generado, ancho - M - 4, 25.5, { align: 'right' });

  // ── Título y período ──
  doc.setTextColor(...CAFE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`Reporte de ${todos ? 'empleados' : 'empleado'}: ${empleado}`, M, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...GRIS);
  doc.text(`Del ${fmtDate(desde)} al ${fmtDate(hasta)}`, M, 50);

  // ── Cifras del período ──
  const kpis = [
    [String(filas.length), filas.length === 1 ? 'día trabajado' : 'días trabajados', CAFE],
    [horas(totalMin), `horas en total${promedio ? ` · promedio ${horas(promedio)}` : ''}`, CAFE],
    [String(sinSalida), sinSalida === 1 ? 'día sin marcar salida' : 'días sin marcar salida', CAFE],
    [menos(totalDesc), `multas y descuentos${porDescontar ? ` · ${dinero(porDescontar)} por descontar` : ''}`, ROJO],
  ];
  const gap = 3;
  const w = (ancho - 2 * M - gap * 3) / 4;
  kpis.forEach(([valor, etiqueta, color], i) => {
    const x = M + i * (w + gap);
    doc.setDrawColor(...LINEA);
    doc.roundedRect(x, 55, w, 17, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...color);
    doc.text(valor, x + 3, 62);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...GRIS);
    doc.text(doc.splitTextToSize(etiqueta, w - 6), x + 3, 67);
  });

  let y = 80;
  const seccion = (titulo) => {
    if (y > doc.internal.pageSize.getHeight() - 40) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...CAFE);
    doc.text(titulo, M, y);
    doc.setDrawColor(...CANELA);
    doc.setLineWidth(0.6);
    doc.line(M, y + 1.8, ancho - M, y + 1.8);
    y += 4;
  };
  const tabla = (head, body, foot, derecha) => {
    autoTable(doc, {
      startY: y,
      head: [head],
      body,
      foot: foot ? [foot] : undefined,
      margin: { left: M, right: M },
      theme: 'plain',
      styles: { font: 'helvetica', fontSize: 8.5, textColor: CAFE, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 }, lineColor: LINEA, lineWidth: { bottom: 0.2 } },
      headStyles: { fontStyle: 'bold', fontSize: 7.5, textColor: GRIS, lineWidth: { bottom: 0.3 }, lineColor: [201, 178, 156] },
      footStyles: { fontStyle: 'bold', textColor: CAFE, lineWidth: { top: 0.4 }, lineColor: CAFE },
      // Números a la derecha en encabezado, filas y total
      didParseCell: (c) => { if (derecha.includes(c.column.index)) c.cell.styles.halign = 'right'; },
      showFoot: 'lastPage',
    });
    y = doc.lastAutoTable.finalY + 9;
  };

  if (todos && porEmpleado.length) {
    seccion('Resumen por empleado');
    tabla(['Empleado', 'Días', 'Horas', 'Sin salida'], porEmpleado.map((r) => [r.nombre, r.dias, horas(r.minutos), r.sinSalida || '']), null, [1, 2, 3]);
  }

  seccion('Días trabajados');
  if (filas.length) {
    const cols = todos ? ['Día', 'Empleado', 'Entrada', 'Salida', 'Horas'] : ['Día', 'Entrada', 'Salida', 'Horas'];
    const body = filas.map((a) => {
      const fila = [dia(String(a.asis_fecha).slice(0, 10)), a.asis_entrada ? fmtHora(a.asis_entrada) : '—', a.asis_salida ? fmtHora(a.asis_salida) : 'Sin marcar', horas(a.minutos)];
      if (todos) fila.splice(1, 0, a.nombre);
      return fila;
    });
    const pie = todos ? [`Total · ${filas.length} días`, '', '', '', horas(totalMin)] : [`Total · ${filas.length} ${filas.length === 1 ? 'día' : 'días'}`, '', '', horas(totalMin)];
    tabla(cols, body, pie, [cols.length - 1]);
  } else {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...GRIS);
    doc.text('Sin días trabajados en el período.', M, y + 4); y += 12;
  }

  seccion('Multas y descuentos');
  if (descuentos.length) {
    const cols = todos ? ['Fecha', 'Empleado', 'Motivo', 'Estado', 'Monto'] : ['Fecha', 'Motivo', 'Estado', 'Monto'];
    const body = descuentos.map((d) => {
      const fila = [dia(String(d.desc_fecha).slice(0, 10)), d.desc_motivo || 'Descuento', d.desc_aplicado ? 'Descontado' : 'Por descontar', menos(num(d.desc_monto))];
      if (todos) fila.splice(1, 0, d.nombre);
      return fila;
    });
    const pie = todos ? [`Total · ${descuentos.length} registros`, '', '', '', menos(totalDesc)] : [`Total · ${descuentos.length} ${descuentos.length === 1 ? 'registro' : 'registros'}`, '', '', menos(totalDesc)];
    tabla(cols, body, pie, [cols.length - 1]);
  } else {
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...GRIS);
    doc.text('Sin multas ni descuentos en el período.', M, y + 4);
  }

  // Pie con número de página
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(139, 116, 98);
    const alto = doc.internal.pageSize.getHeight();
    doc.text('Sal y Canela · Reporte generado desde el sistema de gestión del restaurante', M, alto - 8);
    doc.text(`Página ${p} de ${paginas}`, ancho - M, alto - 8, { align: 'right' });
  }

  const archivo = nombreArchivoPdf(empleado, desde, hasta);
  doc.save(archivo);
  return archivo;
}

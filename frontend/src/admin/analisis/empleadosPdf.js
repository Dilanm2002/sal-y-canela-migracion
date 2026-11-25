/**
 * Reporte de empleados en PDF: una página lista para imprimir con el logo del local, el período,
 * los días con entrada, salida y horas, y las multas y descuentos. Se abre en una ventana y el
 * navegador la guarda como PDF («Guardar como PDF» en el diálogo de impresión).
 * Mismos datos que la pantalla Reportes › Empleados y su Excel.
 */
import { dinero, fmtDate, fmtHora, num, todayEc } from '../../utils/format';
import { imprimirHtml } from '../../utils/notaVenta';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const horas = (min) => {
  if (min == null) return '—';
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
};
const dia = (s) => `${fmtDate(s, { weekday: 'short' }).replace('.', '')} ${fmtDate(s, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;

/** HTML del reporte (se exporta para probarlo). */
export function construirReporteEmpleadosHtml({ empleado, todos, desde, hasta, filas, porEmpleado = [], totalMin, sinSalida, descuentos = [], origen = window.location.origin }) {
  const totalDesc = descuentos.reduce((s, d) => s + num(d.desc_monto), 0);
  const porDescontar = descuentos.filter((d) => !d.desc_aplicado).reduce((s, d) => s + num(d.desc_monto), 0);
  const completos = filas.filter((a) => a.minutos != null).length;
  const promedio = completos ? Math.round(totalMin / completos) : 0;
  const generado = `${fmtDate(todayEc(), { day: '2-digit', month: '2-digit', year: 'numeric' })} ${new Date().toLocaleTimeString('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit' })}`;

  const resumen = todos && porEmpleado.length
    ? `<h2>Resumen por empleado</h2>
<table><thead><tr><th>Empleado</th><th class="n">Días</th><th class="n">Horas</th><th class="n">Sin salida</th></tr></thead><tbody>
${porEmpleado.map((r) => `<tr><td>${esc(r.nombre)}</td><td class="n">${r.dias}</td><td class="n">${horas(r.minutos)}</td><td class="n">${r.sinSalida || ''}</td></tr>`).join('')}
</tbody></table>`
    : '';

  const asistencia = filas.length
    ? `<table><thead><tr><th>Día</th>${todos ? '<th>Empleado</th>' : ''}<th>Entrada</th><th>Salida</th><th class="n">Horas</th></tr></thead><tbody>
${filas.map((a) => `<tr><td>${dia(String(a.asis_fecha).slice(0, 10))}</td>${todos ? `<td>${esc(a.nombre)}</td>` : ''}<td>${a.asis_entrada ? fmtHora(a.asis_entrada) : '—'}</td><td>${a.asis_salida ? fmtHora(a.asis_salida) : '<span class="falta">Sin marcar</span>'}</td><td class="n">${horas(a.minutos)}</td></tr>`).join('')}
</tbody><tfoot><tr><td colspan="${todos ? 4 : 3}">Total · ${filas.length} ${filas.length === 1 ? 'día' : 'días'}</td><td class="n">${horas(totalMin)}</td></tr></tfoot></table>`
    : '<p class="vacio">Sin días trabajados en el período.</p>';

  const multas = descuentos.length
    ? `<table><thead><tr><th>Fecha</th>${todos ? '<th>Empleado</th>' : ''}<th>Motivo</th><th>Estado</th><th class="n">Monto</th></tr></thead><tbody>
${descuentos.map((d) => `<tr><td>${dia(String(d.desc_fecha).slice(0, 10))}</td>${todos ? `<td>${esc(d.nombre)}</td>` : ''}<td>${esc(d.desc_motivo || 'Descuento')}</td><td>${d.desc_aplicado ? 'Descontado' : 'Por descontar'}</td><td class="n">−${dinero(num(d.desc_monto))}</td></tr>`).join('')}
</tbody><tfoot><tr><td colspan="${todos ? 4 : 3}">Total · ${descuentos.length} ${descuentos.length === 1 ? 'registro' : 'registros'}</td><td class="n">−${dinero(totalDesc)}</td></tr></tfoot></table>`
    : '<p class="vacio">Sin multas ni descuentos en el período.</p>';

  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Reporte ${esc(empleado)} ${esc(desde)} a ${esc(hasta)}</title>
<style>
@page{size:A4;margin:16mm 14mm}
*{box-sizing:border-box}
body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#2A1206;font-size:11px;line-height:1.4}
.cab{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:10px;background:#3B1A08;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cab img{width:52px;height:52px;border-radius:12px;background:#fff8ef;padding:4px}
.marca{font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;line-height:1}
.marca span{color:#E8A15A}
.lema{font-size:10px;letter-spacing:.12em;color:#F3DCC8;margin-top:3px}
.cab .gen{margin-left:auto;text-align:right;font-size:10px;color:#F3DCC8}
h1{font-size:18px;margin:18px 0 2px}
.periodo{color:#6B4A36;margin:0 0 12px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px}
.kpi{border:1px solid #E6D6C2;border-radius:8px;padding:8px 10px}
.kpi b{display:block;font-size:16px}
.kpi small{color:#6B4A36}
.kpi.rojo b{color:#B42318}
h2{font-size:13px;margin:16px 0 6px;padding-bottom:4px;border-bottom:2px solid #A9481A}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:10px;color:#6B4A36;border-bottom:1px solid #C9B29C;padding:4px 6px}
td{padding:4px 6px;border-bottom:1px solid #EFE2D4;vertical-align:top}
tr{page-break-inside:avoid}
tfoot td{font-weight:bold;border-top:1.5px solid #2A1206;border-bottom:0}
.n{text-align:right;white-space:nowrap}
.falta{color:#8A4A06;font-weight:bold}
.vacio{color:#6B4A36;font-style:italic}
.pie{margin-top:22px;padding-top:8px;border-top:1px solid #E6D6C2;font-size:9px;color:#8B7462;text-align:center}
</style></head><body>
<div class="cab">
  <img src="${esc(origen)}/favicon.svg" alt="">
  <div><div class="marca">Sal <span>y</span> Canela</div><div class="lema">RESTAURANTE</div></div>
  <div class="gen">Generado el<br>${esc(generado)}</div>
</div>
<h1>Reporte de ${todos ? 'empleados' : 'empleado'}: ${esc(empleado)}</h1>
<p class="periodo">Del ${esc(fmtDate(desde))} al ${esc(fmtDate(hasta))}</p>
<div class="kpis">
  <div class="kpi"><b>${filas.length}</b><small>${filas.length === 1 ? 'día trabajado' : 'días trabajados'}</small></div>
  <div class="kpi"><b>${horas(totalMin)}</b><small>horas en total${promedio ? ` · promedio ${horas(promedio)}/día` : ''}</small></div>
  <div class="kpi"><b>${sinSalida}</b><small>${sinSalida === 1 ? 'día sin marcar salida' : 'días sin marcar salida'}</small></div>
  <div class="kpi rojo"><b>−${dinero(totalDesc)}</b><small>multas y descuentos${porDescontar ? ` · ${dinero(porDescontar)} por descontar` : ''}</small></div>
</div>
${resumen}
<h2>Días trabajados</h2>
${asistencia}
<h2>Multas y descuentos</h2>
${multas}
<div class="pie">Sal y Canela · Reporte generado desde el sistema de gestión del restaurante</div>
</body></html>`;
}

/** Abre el reporte listo para guardar como PDF. false si el navegador bloqueó la ventana. */
export const exportarEmpleadosPdf = (datos) => imprimirHtml(construirReporteEmpleadosHtml(datos), { width: 1000, height: 800 });

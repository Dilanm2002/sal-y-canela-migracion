import { TZ, dinero, nombrePedido, num, textoMesa, textoMetodoPago } from './format.js';
import { DIRECCION_NEGOCIO, RUC_NEGOCIO, TELEFONO_NEGOCIO } from './negocio.js';
import { formatoExclusiones, textoOpciones } from './reglas-pedido.js';

/**
 * Nota de Venta (RIMPE — Negocio Popular) y recibo POS de 80 mm (05 §7.4, vista-cajero.js L1004-1194).
 * Trabaja con la forma `Pedido` de la API (03 §17.7). Todo texto que viene de la BD se escapa.
 * Única implementación: la usan Caja (al cobrar / cobrados hoy) y el historial de Pedidos del panel.
 * Si no se pasan factNumero / método / fecha, se toman del propio pedido (fact_numero, pagos, ped_cobrado_en).
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const numeroNota = (factNumero) => `NV-${String(factNumero || 'FACT-000000').replace('FACT-', '').padStart(6, '0')}`;

const mesaDe = textoMesa;
const clienteDe = (p) => {
  const n = nombrePedido(p);
  return n && n !== 'Invitado' ? n : 'Consumidor Final';
};
const precioDe = (i) => num(i.precio_unit);
const totalDe = (i) => (i.subtotal != null ? num(i.subtotal) : Math.round(num(i.precio_unit) * num(i.cantidad) * 100) / 100);
const fechaDe = (d) => d.toLocaleDateString('es-EC', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const horaDe = (d) => d.toLocaleTimeString('es-EC', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

/** → { numNota, html } (también es el cuerpo del correo). `fechaCobro` = ped_cobrado_en / cobradoEn. */
export function construirNotaVentaHtml(pedido, factNumero = pedido?.fact_numero, metodoPagoNombre = textoMetodoPago(pedido?.pagos), fechaCobro = pedido?.ped_cobrado_en) {
  const items = pedido?.items ?? [];
  const ahora = fechaCobro ? new Date(fechaCobro) : new Date();
  const numNota = numeroNota(factNumero);
  const total = num(pedido?.ped_total);
  const filas = items
    .map((i, idx) => {
      const { individual, resto } = formatoExclusiones(i.exclusiones);
      const ops = textoOpciones(i.opciones);
      return `<tr>
  <td class="tc">${idx + 1}</td>
  <td>${esc(i.plat_nombre)}${i.para_llevar && !pedido?.es_para_llevar ? ' <em>(para llevar)</em>' : ''}${ops ? ` <em>(${esc(ops)})</em>` : ''}${individual ? ' <em><b>(Individual)</b></em>' : ''}${resto.length ? ` <em>(sin: ${esc(resto.join(', '))})</em>` : ''}</td>
  <td class="tc">${num(i.cantidad)}</td>
  <td class="tr">${dinero(precioDe(i))}</td>
  <td class="tr">${dinero(totalDe(i))}</td>
</tr>`;
    })
    .join('');
  const html = `<!doctype html><html lang="es"><head>
<meta charset="utf-8"><title>Nota de Venta ${numNota}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;font-size:11px;padding:20px}
.box{border:2px solid #000;max-width:780px;margin:auto}
.head{display:flex}
.logo-sec{width:33%;padding:10px;border-right:1px solid #000;text-align:center}
.logo-name{font-size:18px;font-weight:bold}
.ruc-sec{width:34%;padding:10px;border-right:1px solid #000}
.ruc-sec p{margin:2px 0}
.num-sec{width:33%;padding:10px}
.num-sec p{margin:2px 0}
.num-big{font-size:13px;font-weight:bold;color:#c00}
.cli{padding:8px 10px;border-top:1px solid #000;display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:10px}
.cli label{font-weight:bold}
.items table{width:100%;border-collapse:collapse}
.items th,.items td{border:1px solid #ccc;padding:4px 6px;font-size:10px}
.items th{background:#f0f0f0}
.tr{text-align:right}.tc{text-align:center}
.tots{padding:0 10px 10px;display:flex;justify-content:flex-end}
.tots table{border-collapse:collapse}
.tots td{padding:3px 8px;border:1px solid #ccc}
.tots .bold{font-weight:bold;font-size:13px}
.pago-row{padding:8px 10px;border-top:1px solid #000;font-size:11px}
.foot{padding:6px 10px;border-top:1px solid #000;text-align:center;font-size:10px;color:#555}
@media print{body{padding:0}}
</style></head><body>
<div class="box">
<div class="head">
<div class="logo-sec">
  <div class="logo-name">Sal y Canela</div>
  <div style="font-size:10px;color:#555">Restaurante Artesanal</div>
  <div style="font-size:10px;margin-top:3px">${esc(DIRECCION_NEGOCIO)}</div>
</div>
<div class="ruc-sec">
  <p><strong>RUC:</strong> ${esc(RUC_NEGOCIO)}</p>
  <p><strong>Régimen:</strong> RIMPE — Negocio Popular</p>
  <p><strong>Dirección:</strong> ${esc(DIRECCION_NEGOCIO)}</p>
  <p><strong>Teléfono:</strong> ${esc(TELEFONO_NEGOCIO)}</p>
</div>
<div class="num-sec">
  <p><strong>NOTA DE VENTA</strong></p>
  <p class="num-big">${numNota}</p>
  <p style="margin-top:5px"><strong>Fecha:</strong> ${fechaDe(ahora)}</p>
  <p><strong>Hora:</strong> ${horaDe(ahora)}</p>
</div>
</div>
<div class="cli">
  <div><label>Cliente: </label>${esc(clienteDe(pedido))}</div>
  <div><label>Identificación: </label>9999999999999</div>
  <div><label>Dirección: </label>—</div>
  <div><label>Mesa: </label>${esc(mesaDe(pedido))}</div>
</div>
<div class="items">
<table><thead><tr>
  <th class="tc">#</th><th>Descripción</th><th class="tc">Cant.</th>
  <th class="tr">P. Unitario</th><th class="tr">Total</th>
</tr></thead>
<tbody>${filas}</tbody>
</table>
</div>
<div class="tots"><table>
  <tr class="bold"><td>VALOR TOTAL:</td><td class="tr">${dinero(total)}</td></tr>
</table></div>
<div class="pago-row"><strong>Forma de pago:</strong> ${esc(metodoPagoNombre)} · <strong>Total pagado:</strong> ${dinero(total)}</div>
<div class="foot">Nota de venta interna · Sal y Canela · ${fechaDe(ahora)}</div>
</div></body></html>`;
  return { numNota, html };
}

/** Recibo POS 80 mm (imprimirRecibo, L1004-1066). */
export function construirReciboHtml(pedido, factNumero, metodoPagoNombre, { recibido, cambio } = {}, fechaCobro) {
  const items = pedido?.items ?? [];
  const ahora = fechaCobro ? new Date(fechaCobro) : new Date();
  const total = num(pedido?.ped_total);
  const filas = items
    .map((i) => {
      const { individual, resto } = formatoExclusiones(i.exclusiones);
      const ops = textoOpciones(i.opciones);
      return `<tr>
<td>${esc(i.plat_nombre)}${ops ? `<br><span class="excl">${esc(ops)}</span>` : ''}${individual ? '<br><span class="excl"><b>Individual</b></span>' : ''}${resto.length ? `<br><span class="excl">sin: ${esc(resto.join(', '))}</span>` : ''}</td>
<td class="tr">${num(i.cantidad)}</td><td class="tr">${precioDe(i).toFixed(2)}</td><td class="tr">${totalDe(i).toFixed(2)}</td></tr>`;
    })
    .join('');
  const efectivo = metodoPagoNombre === 'Efectivo' && recibido != null;
  return `<!doctype html><html lang="es"><head>
<meta charset="utf-8"><title>Recibo ${esc(factNumero)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Courier New',monospace;font-size:12px;padding:12px;width:320px}
.logo{text-align:center;font-size:18px;font-weight:bold;margin-bottom:2px}
.sub{text-align:center;font-size:10px;color:#555}
.sep{border:none;border-top:1px dashed #000;margin:7px 0}
.fn{text-align:center;font-size:10px;margin:3px 0}
table{width:100%;border-collapse:collapse}
th{font-size:10px;text-align:left;border-bottom:1px solid #000;padding:2px 0}
.tr{text-align:right}
td{padding:2px 0;font-size:11px;vertical-align:top}
.excl{font-size:9px;color:#777;font-style:italic}
.big td{font-weight:bold;font-size:13px;border-top:1px solid #000;padding-top:3px}
.mt{text-align:center;font-size:11px;margin-top:5px}
.cambio{text-align:center;font-size:13px;font-weight:bold;margin:3px 0;color:#15803d}
.footer{text-align:center;font-size:10px;color:#666;margin-top:10px}
@media print{body{padding:0}}
</style></head><body>
<div class="logo">Sal y Canela</div>
<div class="sub">Restaurante Artesanal</div>
<div class="sub">${esc(mesaDe(pedido))}</div>
<hr class="sep">
<div class="fn">${esc(factNumero)} · ${fechaDe(ahora)} ${horaDe(ahora)}</div>
<hr class="sep">
<table><thead><tr><th>Descripción</th><th class="tr">Cant</th><th class="tr">$U</th><th class="tr">$Total</th></tr></thead>
<tbody>${filas}</tbody>
<tbody class="big"><tr><td colspan="3">TOTAL:</td><td class="tr">${dinero(total)}</td></tr></tbody>
</table>
<div class="mt">Método: ${esc(metodoPagoNombre)}</div>
${efectivo ? `<div class="mt">Recibido: ${dinero(recibido)}</div><div class="cambio">Cambio: ${dinero(cambio)}</div>` : ''}
<hr class="sep">
<div class="footer">¡Gracias por su visita!<br>Vuelva pronto</div>
</body></html>`;
}

/** Abre una ventana con el HTML y lanza la impresión. Devuelve false si el navegador bloqueó la ventana. */
export function imprimirHtml(html, { width = 900, height = 700 } = {}) {
  const win = window.open('', '_blank', `width=${width},height=${height}`);
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 400);
  return true;
}

/** Reimprime la nota de venta de un pedido cobrado (historial de Pedidos). false si se bloqueó la ventana. */
export const imprimirNotaVenta = (pedido) => imprimirHtml(construirNotaVentaHtml(pedido).html);

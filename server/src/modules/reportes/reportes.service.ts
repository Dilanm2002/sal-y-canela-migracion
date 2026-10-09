import XLSX from 'xlsx-js-style';
import { many } from '../../db/pool.js';

// Colores de marca (igual que el export actual: café oscuro / canela)
const BROWN = 'FF3B1A08';
const CINNAMON = 'FFC8561A';
const WHITE = 'FFFFFFFF';

export class ReportesService {
  ventasDiarias(desde: string, hasta: string) {
    return many(
      `SELECT * FROM v_ventas_diarias WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC`,
      [desde, hasta],
    );
  }

  gastosDiarios(desde: string, hasta: string) {
    return many(`SELECT * FROM v_gastos_diarios WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC`, [desde, hasta]);
  }

  resultadoDiario(desde: string, hasta: string) {
    return many(`SELECT * FROM v_resultado_diario WHERE fecha BETWEEN $1 AND $2 ORDER BY fecha DESC`, [desde, hasta]);
  }

  topPlatos() {
    return many('SELECT * FROM v_top_platos LIMIT 20');
  }

  utilidadMensual() {
    return many('SELECT * FROM v_utilidad_mensual');
  }

  cuadreCaja(desde: string, hasta: string) {
    return many('SELECT * FROM v_resumen_caja WHERE cierre_fecha BETWEEN $1 AND $2 ORDER BY cierre_fecha DESC', [desde, hasta]);
  }

  ventasPorHora(desde: string, hasta: string) {
    // Ventas por hora del día (06-23), como en el reporte actual
    return many(
      `SELECT extract(hour from (f.fact_fecha AT TIME ZONE 'America/Guayaquil'))::int AS hora,
              count(*)::int AS num_facturas, COALESCE(sum(f.fact_total),0) AS total
       FROM facturas f
       WHERE (f.fact_fecha AT TIME ZONE 'America/Guayaquil')::date BETWEEN $1 AND $2
       GROUP BY 1 HAVING extract(hour from (f.fact_fecha AT TIME ZONE 'America/Guayaquil')) BETWEEN 6 AND 23
       ORDER BY 1`,
      [desde, hasta],
    );
  }

  /** Export a Excel con formato real (xlsx-js-style), colores de marca — mismo espíritu que el export actual del cliente. */
  async exportarExcel(desde: string, hasta: string): Promise<Buffer> {
    const ventas = await this.ventasDiarias(desde, hasta);
    const top = await this.topPlatos();
    const wb = XLSX.utils.book_new();

    const headerStyle = { fill: { fgColor: { rgb: BROWN } }, font: { color: { rgb: WHITE }, bold: true } };
    const accentStyle = { font: { color: { rgb: CINNAMON }, bold: true } };

    const wsVentas = XLSX.utils.json_to_sheet(ventas);
    aplicarEstiloEncabezado(wsVentas, headerStyle);
    XLSX.utils.book_append_sheet(wb, wsVentas, 'Ventas diarias');

    const wsTop = XLSX.utils.json_to_sheet(top);
    aplicarEstiloEncabezado(wsTop, headerStyle);
    XLSX.utils.book_append_sheet(wb, wsTop, 'Top platos');

    void accentStyle; // reservado para resaltar totales si se agregan filas de resumen
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }
}

function aplicarEstiloEncabezado(ws: XLSX.WorkSheet, style: any) {
  const ref = ws['!ref'];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let col = range.s.c; col <= range.e.c; col++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c: col });
    if (ws[addr]) ws[addr].s = style;
  }
}

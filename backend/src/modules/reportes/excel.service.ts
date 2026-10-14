import { Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx-js-style';
import { ZONA_EC } from '../../common/utils/fechas';
import {
  DatosPeriodo,
  clienteTexto,
  desgloseOrdenado,
  desglosePorMetodo,
  fechaHoraEc,
  kpisPeriodo,
  mesaTexto,
  metodoPagoTexto,
  productosVendidos,
  r2,
  unidadesPedido,
  ventasPorCategoria,
} from './reportes.calculos';
import { ReportesService } from './reportes.service';

/**
 * Excel de Reportes con estilo de marca (05 §8.10): 5 hojas (Resumen, Pedidos, Anulados,
 * Top productos, Por categoría) con `xlsx-js-style` (la `xlsx` comunitaria no escribe estilos).
 * Reemplaza el export de 2 hojas con `json_to_sheet` del backend Fastify. Los montos se escriben
 * como número con formato `"$"#,##0.00` (no como texto).
 */

export const PALETA = {
  CINNAMON: 'C8561A',
  BROWN_DARK: '3B1A08',
  CREAM: 'FDF6EE',
  WHITE: 'FFFFFF',
  BORDER: 'E0C9B0',
  ROJO_ANULADO: 'FDECEC',
  ROJO_TEXTO: '991B1B',
} as const;

export const NEGOCIO = {
  NOMBRE: 'Sal y Canela',
  RUC: 'RUC 0601335128001 · RIMPE Negocio Popular (exento de IVA)',
  DIRECCION: 'Villalengua y Jorge Drom, Quito · 0984 870 280',
} as const;

export const MONEY_FMT = '"$"#,##0.00';
export const INT_FMT = '0';

type Estilo = Record<string, unknown>;
const thin = { style: 'thin', color: { rgb: PALETA.BORDER } };
const borderAll = { top: thin, bottom: thin, left: thin, right: thin };

export const S = {
  title: { font: { bold: true, sz: 16, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  subtitle: { font: { sz: 10, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  seccion: { font: { bold: true, sz: 11, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'left', vertical: 'center' } },
  label: { font: { bold: true, color: { rgb: PALETA.BROWN_DARK } }, fill: { fgColor: { rgb: PALETA.CREAM } }, border: borderAll },
  value: { font: { color: { rgb: PALETA.BROWN_DARK } }, border: borderAll },
  valueBold: { font: { bold: true, color: { rgb: PALETA.CINNAMON } }, border: borderAll },
  header: { font: { bold: true, color: { rgb: PALETA.WHITE } }, fill: { fgColor: { rgb: PALETA.BROWN_DARK } }, alignment: { horizontal: 'center', vertical: 'center' }, border: borderAll },
  cell: (bg: string): Estilo => ({ font: { color: { rgb: PALETA.BROWN_DARK } }, fill: { fgColor: { rgb: bg } }, border: borderAll, alignment: { vertical: 'center' } }),
  cellRight: (bg: string): Estilo => ({ ...S.cell(bg), alignment: { horizontal: 'right', vertical: 'center' } }),
  cellCenter: (bg: string): Estilo => ({ ...S.cell(bg), alignment: { horizontal: 'center', vertical: 'center' } }),
};

/** Celda con formato SIEMPRE explícito (evita heredar el formato moneda de la vecina). */
export function celda(v: string | number | null | undefined, s: Estilo, z?: string): XLSX.CellObject {
  if (typeof v === 'number') return { v, t: 'n', s, z: z || INT_FMT } as XLSX.CellObject;
  return { v: v ?? '', t: 's', s, z: z || 'General' } as XLSX.CellObject;
}

const fondo = (i: number) => (i % 2 === 0 ? PALETA.WHITE : PALETA.CREAM);

/** Hoja construida celda por celda (`!ref`, anchos, altos y combinaciones). */
class Hoja {
  readonly ws: XLSX.WorkSheet = {};
  private maxR = 0;
  private maxC = 0;

  constructor(anchos: number[]) {
    this.ws['!cols'] = anchos.map((wch) => ({ wch }));
    this.maxC = anchos.length - 1;
  }

  set(r: number, c: number, cell: XLSX.CellObject) {
    this.ws[XLSX.utils.encode_cell({ r, c })] = cell;
    this.maxR = Math.max(this.maxR, r);
    this.maxC = Math.max(this.maxC, c);
  }

  fila(r: number, celdas: XLSX.CellObject[]) {
    celdas.forEach((c, i) => this.set(r, i, c));
  }

  merge(r1: number, c1: number, r2: number, c2: number) {
    ((this.ws['!merges'] ??= []) as XLSX.Range[]).push({ s: { r: r1, c: c1 }, e: { r: r2, c: c2 } });
  }

  alto(r: number, hpt: number) {
    const rows = (this.ws['!rows'] ??= []) as XLSX.RowInfo[];
    rows[r] = { hpt };
  }

  /** Banda de marca (título/subtítulo/sección) combinada en todo el ancho. */
  banda(r: number, texto: string, estilo: Estilo, columnas: number) {
    this.set(r, 0, celda(texto, estilo));
    for (let c = 1; c < columnas; c++) this.set(r, c, celda('', estilo));
    this.merge(r, 0, r, columnas - 1);
  }

  terminar(): XLSX.WorkSheet {
    this.ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: this.maxR, c: this.maxC } });
    return this.ws;
  }
}

const ETIQUETA_PERIODO: Record<string, string> = {
  hoy: 'Hoy',
  semana: 'Semana laboral (lun–vie)',
  mes: 'Mes',
  rango: 'Rango personalizado',
};

export interface OpcionesExcel {
  periodo?: string;
  /** Fecha de generación (inyectable para pruebas). */
  generado?: Date;
}

/** Libro de 5 hojas del Reporte de Ventas (puro: no toca la base). */
export function construirLibroReporte(datos: DatosPeriodo, opciones: OpcionesExcel = {}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const generado = (opciones.generado ?? new Date()).toLocaleString('es-EC', { timeZone: ZONA_EC });
  const kpis = kpisPeriodo(datos);
  const metodos = desgloseOrdenado(desglosePorMetodo(datos.cobrados));

  // 1. Resumen
  const res = new Hoja([26, 20, 16]);
  res.banda(0, `${NEGOCIO.NOMBRE} — Reporte de Ventas`, S.title, 3);
  res.banda(1, NEGOCIO.RUC, S.subtitle, 3);
  res.banda(2, NEGOCIO.DIRECCION, S.subtitle, 3);
  res.alto(0, 26);
  res.alto(1, 16);
  res.alto(2, 16);
  const par = (r: number, label: string, valor: string | number, estilo: Estilo = S.value, z?: string) =>
    res.fila(r, [celda(label, S.label), celda(valor, estilo, z), celda('', S.value)]);
  par(4, 'Período', ETIQUETA_PERIODO[opciones.periodo ?? 'rango'] ?? 'Rango personalizado');
  par(5, 'Desde', datos.desde);
  par(6, 'Hasta', datos.hasta);
  par(7, 'Generado', generado);
  res.banda(9, 'Indicadores', S.seccion, 3);
  par(10, 'Total vendido', kpis.ingresos, S.valueBold, MONEY_FMT);
  par(11, 'Pedidos cobrados', kpis.pedidos_cobrados, S.value, INT_FMT);
  par(12, 'Promedio por pedido', kpis.promedio_por_pedido, S.value, MONEY_FMT);
  par(13, 'Pedidos anulados', kpis.pedidos_anulados, S.value, INT_FMT);
  par(14, 'Valor anulado (no vendido)', kpis.valor_anulado, S.value, MONEY_FMT);
  res.banda(16, 'Desglose por método de pago', S.seccion, 3);
  res.fila(17, ['Método', 'Pedidos', 'Total'].map((t) => celda(t, S.header)));
  metodos.forEach((m, i) => {
    const bg = fondo(i);
    res.fila(18 + i, [celda(m.metodo, S.cell(bg)), celda(m.cantidad, S.cellCenter(bg), INT_FMT), celda(m.total, S.cellRight(bg), MONEY_FMT)]);
  });
  XLSX.utils.book_append_sheet(wb, res.terminar(), 'Resumen');

  // 2. Pedidos
  const ped = new Hoja([20, 14, 22, 8, 16, 14]);
  ped.fila(0, ['Fecha / Hora', 'Mesa', 'Cliente', 'Ítems', 'Método de pago', 'Total'].map((t) => celda(t, S.header)));
  datos.cobrados.forEach((p, i) => {
    const bg = fondo(i);
    ped.fila(i + 1, [
      celda(fechaHoraEc(p.ped_cobrado_en), S.cell(bg)),
      celda(mesaTexto(p), S.cell(bg)),
      celda(clienteTexto(p), S.cell(bg)),
      celda(unidadesPedido(p), S.cellCenter(bg), INT_FMT),
      celda(metodoPagoTexto(p.pagos), S.cell(bg)),
      celda(r2(p.ped_total), S.cellRight(bg), MONEY_FMT),
    ]);
  });
  XLSX.utils.book_append_sheet(wb, ped.terminar(), 'Pedidos');

  // 3. Anulados
  const anu = new Hoja([20, 14, 22, 12, 30, 20]);
  anu.fila(0, ['Fecha / Hora', 'Mesa', 'Cliente', 'Total', 'Motivo', 'Anulado por'].map((t) => celda(t, S.header)));
  if (datos.anulados.length === 0) {
    anu.set(1, 0, celda('Sin pedidos anulados en este período', { font: { italic: true, color: { rgb: PALETA.BROWN_DARK } } }));
  }
  const sAnu = S.cell(PALETA.ROJO_ANULADO);
  const sAnuTotal = { ...S.cellRight(PALETA.ROJO_ANULADO), font: { bold: true, color: { rgb: PALETA.ROJO_TEXTO } } };
  datos.anulados.forEach((p, i) => {
    anu.fila(i + 1, [
      celda(fechaHoraEc(p.ped_anulado_en), sAnu),
      celda(mesaTexto(p), sAnu),
      celda(clienteTexto(p), sAnu),
      celda(r2(p.ped_total), sAnuTotal, MONEY_FMT),
      celda(p.ped_motivo_anulacion ?? '', sAnu),
      celda(p.anulado_por_nombre ?? '—', sAnu),
    ]);
  });
  XLSX.utils.book_append_sheet(wb, anu.terminar(), 'Anulados');

  // 4. Top productos (todos, por ingresos desc)
  const top = new Hoja([32, 18, 14]);
  top.fila(0, ['Producto', 'Unidades vendidas', 'Ingresos'].map((t) => celda(t, S.header)));
  productosVendidos(datos.cobrados).forEach((f, i) => {
    const bg = fondo(i);
    top.fila(i + 1, [celda(f.producto, S.cell(bg)), celda(f.unidades, S.cellCenter(bg), INT_FMT), celda(f.ingresos, S.cellRight(bg), MONEY_FMT)]);
  });
  XLSX.utils.book_append_sheet(wb, top.terminar(), 'Top productos');

  // 5. Por categoría
  const cat = new Hoja([26, 18, 14]);
  cat.fila(0, ['Categoría', 'Unidades vendidas', 'Ingresos'].map((t) => celda(t, S.header)));
  ventasPorCategoria(datos.cobrados).forEach((f, i) => {
    const bg = fondo(i);
    cat.fila(i + 1, [celda(f.categoria, S.cell(bg)), celda(f.unidades, S.cellCenter(bg), INT_FMT), celda(f.ingresos, S.cellRight(bg), MONEY_FMT)]);
  });
  XLSX.utils.book_append_sheet(wb, cat.terminar(), 'Por categoría');

  return wb;
}

/** Serializa el libro a un Buffer .xlsx. */
export const libroABuffer = (wb: XLSX.WorkBook): Buffer => XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

@Injectable()
export class ExcelService {
  constructor(private readonly reportes: ReportesService) {}

  async exportarReporte(desde: string, hasta: string, periodo?: string): Promise<Buffer> {
    const datos = await this.reportes.periodo(desde, hasta);
    return libroABuffer(construirLibroReporte(datos, { periodo }));
  }
}

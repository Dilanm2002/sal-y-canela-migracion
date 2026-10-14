import { S, cargarXlsx } from './excelMarca';

/**
 * Exporta hojas a un .xlsx (misma firma que DescubreEC). La librería se carga solo cuando se usa.
 * Encabezados (fila 1) con el estilo de marca (café oscuro + texto blanco).
 * @param {string} filename  p. ej. `pedidos-2026-10-13.xlsx`
 * @param {{ name: string, rows: object[] }[]} sheets  claves de cada fila = encabezados en español legibles
 */
export async function exportXlsx(filename, sheets) {
  const XLSX = await cargarXlsx();
  const wb = XLSX.utils.book_new();
  for (const { name, rows } of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Sin datos en este período' }]);
    const keys = Object.keys(rows[0] ?? { Info: '' });
    ws['!cols'] = keys.map((k) => ({ wch: Math.min(48, Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)) + 2) }));
    keys.forEach((_, c) => {
      const addr = XLSX.utils.encode_cell({ r: 0, c });
      if (ws[addr]) ws[addr].s = S.header;
    });
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

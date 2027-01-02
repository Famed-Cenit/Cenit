import ExcelJS from 'exceljs';
import type { Writable } from 'node:stream';
import { recordFieldLabels, type PurchaseRecordFields } from '@cenit/contracts/purchases';

type Key = keyof PurchaseRecordFields;
export type PurchaseExportRow = { [K in Key]?: string | null };

const keys = Object.keys(recordFieldLabels) as Key[];
// Formato de la planilla de la Facultad: una hoja, encabezado azul y celdas blancas sin cuadrícula.
// «Monto» lleva un espacio a cada lado, igual que en su archivo.
const headers = { ...recordFieldLabels, totalAmount: ' Monto ' };
const ROW_HEIGHT = 15.75, DEFAULT_WIDTH = 12.63, widths: { [K in Key]?: number } = { document: 17.63, requestNumber: 11.38, provider: 45.75, description: 189.5 };
const formats: { [K in Key]?: string } = { recordDate: 'dd-mm-yy', totalAmount: '#,##0.00' };
const codes = new Set<Key>(['requestNumber', 'bi', 'unitCode', 'projectCode', 'accountingCode']);
const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb }, bgColor: { argb } });
const style = (key: Key, header: boolean): Partial<ExcelJS.Style> => ({
  font: { name: 'Helvetica Neue', size: 9, ...(header ? { bold: true } : {}), color: { argb: header ? 'FFFFFFFF' : 'FF333333' } },
  fill: fill(header ? 'FF4A86E8' : 'FFFFFFFF'),
  alignment: { vertical: 'bottom', ...((header ? ['unitCode', 'projectCode', 'accountingCode'].includes(key) : key === 'recordDate' || key === 'totalAmount' || (codes.has(key) && key !== 'bi')) ? { horizontal: 'right' } : {}) },
  ...(!header && formats[key] ? { numFmt: formats[key] } : {}),
});
const headerStyles = keys.map(key => style(key, true)), cellStyles = keys.map(key => style(key, false));

/**
 * Cada celda lleva el mismo tipo que en su planilla: fechas, montos y códigos como fecha y número; lo demás, texto en mayúsculas (los códigos con letras, tal cual).
 * Lo que Excel no guardaría exacto queda como texto: códigos con ceros a la izquierda o más de once cifras, montos de más de quince
 * y fechas anteriores a 1900. Un texto que empieza con «=» nunca se vuelve fórmula.
 */
function cell(key: Key, value: string | null | undefined): string | number | Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (key === 'totalAmount') return /^\d{1,15}$/.test(value) ? Number(value) : value;
  if (key === 'recordDate') {
    const date = new Date(`${value}T00:00:00Z`);
    return value >= '1900-03-01' && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : value;
  }
  if (codes.has(key)) return /^(0|[1-9]\d{0,10})$/.test(value) ? Number(value) : value;
  return value.toLocaleUpperCase('es-CL');
}

/** El «Registro de gastos» tal como lo usa la Facultad, listo para volver a importarse. */
export async function writePurchaseWorkbook(stream: Writable, read: (consume: (rows: PurchaseExportRow[]) => Promise<void>) => Promise<void>) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useSharedStrings: false, useStyles: true });
  workbook.creator = 'Cenit';
  const sheet = workbook.addWorksheet('Hoja 1', { properties: { defaultRowHeight: ROW_HEIGHT } });
  sheet.columns = keys.map(key => ({ key, width: widths[key] ?? DEFAULT_WIDTH }));
  const add = (values: (string | number | Date | null)[], styles: Partial<ExcelJS.Style>[]) => {
    const row = sheet.addRow(values);
    row.height = ROW_HEIGHT;
    styles.forEach((value, index) => { row.getCell(index + 1).style = value; });
    row.commit();
  };
  add(keys.map(key => headers[key]), headerStyles);
  await read(async rows => {
    if (stream.destroyed) throw new Error('No se pudo completar el archivo Excel.');
    for (const row of rows) add(keys.map(key => cell(key, row[key])), cellStyles);
    // Libera las filas entre lotes.
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  sheet.commit();
  await workbook.commit();
}

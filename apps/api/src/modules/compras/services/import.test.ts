import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { classify, readPurchaseSheet } from './import.js';

type Setup = (book: ExcelJS.Workbook) => void;
const file = async (setup: Setup) => { const book = new ExcelJS.Workbook(); setup(book); return Buffer.from(await book.xlsx.writeBuffer()); };
const read = async (headers: string[], ...rows: unknown[][]) => readPurchaseSheet(await file(book => { const sheet = book.addWorksheet('Hoja 1'); sheet.addRow(headers); for (const row of rows) sheet.addRow(row); }));
const basic = ['Fecha', 'Nº Documento', 'DETALLE', 'Monto'];

describe('lectura del Registro de gastos', () => {
  it('entiende fechas y montos escritos de distintas formas y no inventa los que no', async () => {
    const day = new Date('2026-01-06T00:00:00Z');
    const { rows } = await read(basic, [day, 1, 'A', 150000], ['06/01/2026', 2, 'B', '$ 1.133.000'], ['6-1-26', 3, 'C', '21.000,00'], [46028, 4, 'D', '9007199254740993'],
      ['31-02-2026', 5, 'E', 1], ['enero', 6, 'F', 10.5], [null, 7, 'G', null], [day, 8, 'H', '1,500']);
    expect(rows.slice(0, 4).map(row => [row.payload?.record.recordDate, row.payload?.record.totalAmount])).toEqual([['2026-01-06', '150000'], ['2026-01-06', '1133000'], ['2026-01-06', '21000'], ['2026-01-06', '9007199254740993']]);
    expect(rows.slice(4).map(row => row.problems.length)).toEqual([1, 2, 2, 1]);
    expect(rows[6]!.problems).toEqual(['Falta Fecha.', 'Falta Monto.']);
  });
  it('distingue «Unidad» de «UNIDAD» en cualquier orden, conserva ceros y normaliza el RUT', async () => {
    const buffer = await file(book => {
      book.addWorksheet('Notas').addRow(['Apuntes']);
      const sheet = book.addWorksheet('Enero'); sheet.addRow(['Gastos 2026']); sheet.addRow([]);
      sheet.addRow([...basic, 'UNIDAD', 'Unidad', 'RUT', 'Código Contable']);
      sheet.addRow([new Date('2026-01-06T00:00:00Z'), '000125', { richText: [{ text: 'Una ' }, { text: 'compra' }] }, { formula: '1+1', result: 2 }, 'FAMED', 270101, '16.482.379-2', 42]).getCell(8).numFmt = '000000';
    });
    const { rows, missingColumns } = await readPurchaseSheet(buffer);
    expect(rows[0]).toMatchObject({ sheet: 'Enero', row: 4, raw: { requestNumber: '000125', description: 'Una compra', totalAmount: '2', area: 'FAMED', unitCode: '270101', rut: '16482379-2', accountingCode: '000042' } });
    expect(missingColumns).toContain('PROVEEDOR');
  });
  it('compara sin distinguir mayúsculas ni espacios, y dice qué dato cambia', async () => {
    const sheet = await read(basic, [new Date('2026-01-06T00:00:00Z'), 1, 'CAFÉ  PARA REUNIÓN', 10], [new Date('2026-01-06T00:00:00Z'), 1, 'OTRA COSA', 10]);
    const stored = { ...sheet.rows[0]!.raw, document: 'Sistema de compras', paymentSituation: 'PENDIENTE', description: 'Café para reunión' };
    const preview = classify(sheet, [stored]);
    expect(preview.rows.map(row => [row.status, row.notes])).toEqual([['registered', []], ['repeated', ['Este Nº Documento ya está en Cenit con otro dato en DETALLE.']]]);
    expect(preview.defaults).toEqual({ document: 1, paymentSituation: 1 });
  });
  it('explica la columna que falta', async () => {
    await expect(read(['Fecha', 'Nº Documento', 'DETALLE'], [])).rejects.toThrow('le falta la columna «Monto»');
    await expect(read(['Nombre'], ['x'])).rejects.toThrow('No encontramos los encabezados');
    await expect(read(basic)).rejects.toThrow('ninguna compra');
  });
});

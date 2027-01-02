import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { PassThrough } from 'node:stream';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { writePurchaseWorkbook, type PurchaseExportRow } from './export.js';
import { PurchaseService } from './purchases.js';
import type { PurchaseRepository } from '../repositories/purchases.js';

async function sheetOf(rows: PurchaseExportRow[]) {
  const stream = new PassThrough(), chunks: Buffer[] = [];
  stream.on('data', chunk => chunks.push(Buffer.from(chunk)));
  await writePurchaseWorkbook(stream, consume => consume(rows));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.concat(chunks) as unknown as ExcelJS.Buffer);
  return { workbook, sheet: workbook.worksheets[0]! };
}

describe('exportación Excel de compras', () => {
  it('repite la planilla de la Facultad: una hoja, sus quince columnas y su formato', async () => {
    const { workbook, sheet } = await sheetOf([{ recordDate: '2026-02-28', document: 'Sistema de compras', requestNumber: '126598', provider: 'Proveedor Ficticio', description: 'Café, cot. 7',
      totalAmount: '150000', documentType: 'Cotización', bi: 'S/N', unitCode: '270101', projectCode: '0000000', accountingCode: '420405', rut: null, area: 'Famed', item: null, paymentSituation: 'PENDIENTE' }]);
    expect(workbook.worksheets.map(item => item.name)).toEqual(['Hoja 1']);
    expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual(['Fecha', 'Documento', 'Nº Documento', 'PROVEEDOR', 'DETALLE', ' Monto ', 'Tipo documento', 'bi', 'Unidad',
      'Código del Proyecto', 'Código Contable', 'RUT', 'UNIDAD', 'ITEM', 'Situación de pago']);
    expect([1, 2].map(row => sheet.getRow(row).height)).toEqual([15.75, 15.75]);
    expect(sheet.getCell('A1').style).toMatchObject({ font: { bold: true, size: 9, color: { argb: 'FFFFFFFF' } }, fill: { fgColor: { argb: 'FF4A86E8' } } });
    expect([2, 3, 4, 5].map(column => sheet.getColumn(column).width)).toEqual([17.63, 11.38, 45.75, 189.5]);
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'].map(column => sheet.getCell(`${column}2`).value)).toEqual([new Date('2026-02-28T00:00:00Z'), 'SISTEMA DE COMPRAS', 126598,
      'PROVEEDOR FICTICIO', 'CAFÉ, COT. 7', 150000, 'COTIZACIÓN', 'S/N', 270101, '0000000', 420405, null, 'FAMED', null, 'PENDIENTE']);
    expect([sheet.getCell('A2').numFmt, sheet.getCell('F2').numFmt]).toEqual(['dd-mm-yy', '#,##0.00']);
  });
  it('deja como texto lo que Excel cambiaría: ceros, números largos, fechas antiguas y fórmulas', async () => {
    const { sheet } = await sheetOf([{ recordDate: '1899-12-31', requestNumber: '000125', provider: '=SUMA(A1)', description: '+texto', totalAmount: '9007199254740993', bi: '123456789012', unitCode: '@x-a' }]);
    for (const [address, value] of [['A2', '1899-12-31'], ['C2', '000125'], ['D2', '=SUMA(A1)'], ['E2', '+TEXTO'], ['F2', '9007199254740993'], ['H2', '123456789012'], ['I2', '@x-a']] as const) {
      expect(sheet.getCell(address).value).toBe(value); expect(sheet.getCell(address).type).toBe(ExcelJS.ValueType.String);
    }
  });
  it('genera un archivo válido sin resultados', async () => expect((await sheetOf([])).sheet.actualRowCount).toBe(1));
  it('detiene la lectura cuando se cierra la salida del archivo', async () => {
    const output = new PassThrough();
    await expect(writePurchaseWorkbook(output, async consume => { output.destroy(); await consume([]); })).rejects.toThrow('No se pudo completar el archivo Excel.');
  });
  it.each(['read-failure', 'cancelled'] as const)('retira el archivo temporal ante %s sin entregar una descarga', async reason => {
    const before = (await readdir(tmpdir())).filter(name => name.startsWith('cenit-export-')).sort();
    const controller = new AbortController();
    const repository = {
      export: async () => {
        if (reason === 'cancelled') {
          controller.abort();
          controller.signal.throwIfAborted();
        }
        throw new Error('Fallo ficticio de lectura.');
      },
    } as unknown as PurchaseRepository;
    const service = new PurchaseService(repository);
    await expect(service.export({ page: 1, pageSize: 20 }, controller.signal)).rejects.toThrow();
    expect((await readdir(tmpdir())).filter(name => name.startsWith('cenit-export-')).sort()).toEqual(before);
  });
});

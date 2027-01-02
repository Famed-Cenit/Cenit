import ExcelJS from 'exceljs';
import { DEFAULT_DOCUMENT, DEFAULT_PAYMENT_SITUATION, IMPORT_LIMITS, normalizeRut, recordFieldLabels, validCalendarDate, validatePurchasePayload,
  type ImportPreview, type ImportRow, type PurchasePayload, type PurchaseRecordFields } from '@cenit/contracts/purchases';
import { ApiError } from '../../../infrastructure/errors.js';

type Key = keyof PurchaseRecordFields;
type Raw = { [K in Key]: string | null };
export type SheetRow = { id: number; sheet: string; row: number; raw: Raw; payload: PurchasePayload | null; problems: string[]; defaults: ('document' | 'paymentSituation')[] };
export type ParsedSheet = { rows: SheetRow[]; missingColumns: string[] };
export type StoredRecord = { [K in Key]: string | null };

const keys = Object.keys(recordFieldLabels) as Key[];
const essential: Key[] = ['recordDate', 'requestNumber', 'description', 'totalAmount'];
const invalid = (message: string) => new ApiError(400, 'IMPORT_INVALID', message);
const MAX_UNPACKED = 100 * 1024 * 1024, HEADER_ROWS = 20;
const emptyOracle: PurchasePayload['oracle'] = { sentDate: null, sentTime: null, oracleId: null, sender: null, recipient: null, taxAmount: null, attachmentReference: null };

/** Tamaño descomprimido que declara el índice del ZIP, para no abrir un archivo pequeño que se expande sin medida. */
function unpackedSize(file: Buffer) {
  const end = file.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0 || end + 22 > file.length) return null;
  let offset = file.readUInt32LE(end + 16), total = 0;
  for (let left = file.readUInt16LE(end + 10); left > 0; left--) {
    if (offset + 46 > file.length || file.readUInt32LE(offset) !== 0x02014b50) return null;
    total += file.readUInt32LE(offset + 24);
    offset += 46 + file.readUInt16LE(offset + 28) + file.readUInt16LE(offset + 30) + file.readUInt16LE(offset + 32);
  }
  return total;
}

function plain(value: ExcelJS.CellValue): string | number | boolean | Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || value instanceof Date) return value;
  if ('richText' in value) return value.richText.map(part => part.text).join('');
  if ('hyperlink' in value) return plain(value.text as ExcelJS.CellValue);
  if ('formula' in value || 'sharedFormula' in value) return plain(value.result as ExcelJS.CellValue);
  return 'error' in value ? value.error : null;
}
const isoDate = (date: Date) => Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);

/** Texto de la celda tal como lo guardaría Cenit. Lo que no se entiende queda como vino, para mostrarlo y pedir que se corrija. */
function read(key: Key, cell: ExcelJS.Cell): string | null {
  const value = plain(cell.value);
  if (value === null || value === '') return null;
  if (key === 'recordDate') {
    if (value instanceof Date) return isoDate(value);
    // Una fecha escrita en una celda sin formato de fecha llega como el número de días de Excel.
    if (typeof value === 'number') return value >= 1 && value < 2_958_466 ? isoDate(new Date(Math.round((Math.floor(value) - 25_569) * 86_400_000))) : String(value);
    const text = String(value).trim(), match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
    return match ? `${match[3]!.length === 2 ? `20${match[3]}` : match[3]}-${match[2]!.padStart(2, '0')}-${match[1]!.padStart(2, '0')}` : text || null;
  }
  if (value instanceof Date) return isoDate(value);
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) return String(value);
    // Un código con formato «000000» se ve con sus ceros en Excel: se conservan.
    return key !== 'totalAmount' && value >= 0 && /^0+$/.test(cell.numFmt ?? '') ? String(value).padStart(cell.numFmt.length, '0') : String(value);
  }
  const text = key === 'description' ? String(value).trim() : String(value).replace(/\s+/g, ' ').trim();
  if (key === 'totalAmount') {
    const digits = text.replace(/^\$\s*/, '').replace(/,0{1,2}$/, '');
    return /^\d{1,3}(\.\d{3})+$/.test(digits) ? digits.replace(/\./g, '').replace(/^0+(?=\d)/, '') : /^\d+$/.test(digits) ? digits.replace(/^0+(?=\d)/, '') : text || null;
  }
  return (key === 'rut' ? normalizeRut(text) : key === 'paymentSituation' ? text.toLocaleUpperCase('es-CL') : text) || null;
}

const heading = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[º°.]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const headings = new Map(keys.filter(key => key !== 'unitCode' && key !== 'area').map(key => [heading(recordFieldLabels[key]), key]));
/** Ubica las columnas por su nombre. «Unidad» (código) y «UNIDAD» (nombre) sólo difieren en la escritura; si no ayuda, decide el orden. */
function locate(row: ExcelJS.Row) {
  const columns = new Map<Key, number>(), units: { column: number; upper: boolean }[] = [];
  row.eachCell((cell, column) => {
    const text = String(plain(cell.value) ?? ''), name = heading(text), key = headings.get(name);
    if (name === 'unidad') units.push({ column, upper: text.trim() === 'UNIDAD' });
    else if (key && !columns.has(key)) columns.set(key, column);
  });
  const [first, second] = units;
  if (first && second) {
    const swapped = first.upper && !second.upper;
    columns.set('unitCode', (swapped ? second : first).column); columns.set('area', (swapped ? first : second).column);
  } else if (first) columns.set(first.upper ? 'area' : 'unitCode', first.column);
  return columns;
}

/** Lee todas las hojas que tengan el encabezado del «Registro de gastos». No consulta ni guarda nada. */
export async function readPurchaseSheet(file: Buffer): Promise<ParsedSheet> {
  const size = unpackedSize(file);
  if (size === null) throw invalid('El archivo no es una planilla de Excel (.xlsx). Ábrela en Excel o Google Sheets y guárdala con ese formato.');
  if (size > MAX_UNPACKED) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'La planilla es demasiado grande. Divídela en archivos más pequeños.');
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(file as unknown as ExcelJS.Buffer); }
  catch { throw invalid('No se pudo abrir la planilla. Revisa que el archivo no esté dañado ni protegido con contraseña.'); }
  const rows: SheetRow[] = [], missing = new Set<Key>();
  let found = false, closest: Key[] | null = null;
  for (const sheet of workbook.worksheets) {
    let columns: Map<Key, number> | null = null, start = 0;
    for (let index = 1; index <= Math.min(HEADER_ROWS, sheet.rowCount) && !columns; index++) {
      const candidate = locate(sheet.getRow(index)), absent = essential.filter(key => !candidate.has(key));
      if (!absent.length) { columns = candidate; start = index; }
      else if (absent.length < (closest?.length ?? essential.length)) closest = absent;
    }
    if (!columns) continue;
    found = true;
    for (const key of keys) if (!columns.has(key)) missing.add(key);
    sheet.eachRow((row, number) => {
      if (number <= start) return;
      const raw = Object.fromEntries(keys.map(key => [key, columns.has(key) ? read(key, row.getCell(columns.get(key)!)) : null])) as Raw;
      if (keys.every(key => raw[key] === null)) return;
      if (rows.length >= IMPORT_LIMITS.maxRows) throw new ApiError(413, 'IMPORT_LIMIT', 'La planilla supera el límite de 10.000 compras. Divídela en archivos más pequeños.');
      rows.push({ id: rows.length + 1, sheet: sheet.name, row: number, raw, ...validate(raw) });
    });
  }
  if (!found) throw invalid(closest ? `A la planilla le falta la columna ${closest.map(key => `«${recordFieldLabels[key]}»`).join(', ')}. Usa los mismos encabezados del Registro de gastos.`
    : 'No encontramos los encabezados del Registro de gastos. La planilla debe tener, entre otras, las columnas «Fecha», «Nº Documento», «DETALLE» y «Monto».');
  if (!rows.length) throw invalid('La planilla tiene los encabezados, pero ninguna compra debajo.');
  return { rows, missingColumns: keys.filter(key => missing.has(key)).map(key => recordFieldLabels[key]) };
}

function validate(raw: Raw): Pick<SheetRow, 'payload' | 'problems' | 'defaults'> {
  const defaults: SheetRow['defaults'] = [], record = { ...raw };
  if (!record.document) { record.document = DEFAULT_DOCUMENT; defaults.push('document'); }
  if (!record.paymentSituation) { record.paymentSituation = DEFAULT_PAYMENT_SITUATION; defaults.push('paymentSituation'); }
  const payload = { record, oracle: emptyOracle, lines: [] } as PurchasePayload;
  const byField = new Map<Key, string>();
  for (const problem of validatePurchasePayload(payload)) {
    const key = problem.path.split('/')[2] as Key;
    if (byField.has(key)) continue;
    const value = raw[key];
    byField.set(key, value === null ? `Falta ${recordFieldLabels[key]}.`
      : key === 'totalAmount' ? `Monto «${value}»: debe ser un número entero en pesos, sin signo negativo.`
      : key === 'recordDate' ? `Fecha «${value}»: ${/^\d{4}-\d{2}-\d{2}$/.test(value) && !validCalendarDate(value) ? 'no existe en el calendario' : 'escríbela como dd-mm-aaaa'}.`
      : key === 'rut' ? `RUT «${value}»: escríbelo con su dígito verificador.`
      : `${recordFieldLabels[key]}: supera el largo permitido (${key === 'description' ? '1.000' : '255'} caracteres).`);
  }
  return { payload: byField.size ? null : payload, problems: [...byField.values()], defaults };
}

// Mayúsculas y espacios no distinguen una compra de otra: la descarga sale en mayúsculas y Cenit puede guardarla con escritura normal.
const normal = (value: string | null) => (value ?? '').replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-CL');
export const documentKey = (value: string) => normal(value);
const fingerprint = (record: StoredRecord) => JSON.stringify(keys.map(key => normal(record[key])));
const list = new Intl.ListFormat('es');

/** Compara cada fila con lo registrado y con las anteriores de la planilla. Dos filas con el mismo Nº Documento y datos distintos son dos compras. */
export function classify(sheet: ParsedSheet, stored: StoredRecord[]): ImportPreview {
  const exact = new Set(stored.map(fingerprint)), byNumber = new Map<string, StoredRecord[]>();
  for (const record of stored) { const key = documentKey(record.requestNumber!); byNumber.set(key, [...byNumber.get(key) ?? [], record]); }
  const seen = new Map<string, SheetRow>(), counts = { new: 0, registered: 0, repeated: 0, invalid: 0 }, defaults = { document: 0, paymentSituation: 0 };
  let newTotal = 0n;
  const several = new Set(sheet.rows.map(row => row.sheet)).size > 1;
  const rows = sheet.rows.map((row): ImportRow => {
    let status: ImportRow['status'] = 'new', notes: string[] = [];
    if (!row.payload) { status = 'invalid'; notes = row.problems; }
    else {
      const record = row.payload.record as StoredRecord, print = fingerprint(record), twin = seen.get(print), same = byNumber.get(documentKey(record.requestNumber!));
      if (exact.has(print)) status = 'registered';
      else if (twin) { status = 'repeated'; notes = [`Es igual a la fila ${twin.row}${several ? ` de «${twin.sheet}»` : ''}.`]; }
      else if (same) {
        const differences = same.map(other => keys.filter(key => normal(other[key]) !== normal(record[key]))).sort((a, b) => a.length - b.length)[0]!;
        status = 'repeated'; notes = [`Este Nº Documento ya está en Cenit con otro dato en ${list.format(differences.map(key => recordFieldLabels[key]))}.`];
      }
      if (!twin) seen.set(print, row);
      if (status === 'new') newTotal += BigInt(record.totalAmount!);
      if (status === 'new' || status === 'repeated') for (const key of row.defaults) defaults[key]++;
    }
    counts[status]++;
    const { recordDate, requestNumber, provider, description, totalAmount } = row.raw;
    return { id: row.id, sheet: row.sheet, row: row.row, status, recordDate, requestNumber, provider, description, totalAmount, notes };
  });
  return { rows, counts, newTotal: newTotal.toString(), defaults, missingColumns: sheet.missingColumns };
}

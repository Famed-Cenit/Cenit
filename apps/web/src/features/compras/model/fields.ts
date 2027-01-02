import { areaName, sentenceCase } from '../../../shared/lib/text-case.js';
import { lineFieldLabels, oracleFieldLabels, recordFieldLabels, type ExtractionResponse, type PurchaseDraft } from '@cenit/contracts/purchases';

// En pantalla no se escribe en mayúsculas; la descarga Excel conserva los encabezados de la planilla del cliente.
export const recordLabels: Record<string, string> = { ...recordFieldLabels, provider: 'Proveedor', description: 'Detalle', bi: 'Bi', area: 'Nombre de unidad', item: 'Ítem' };
export const oracleLabels: Record<string, string> = { ...oracleFieldLabels, sender: 'Responsable', recipient: 'Aprobador (A)' };
/** Cómo se muestra un valor guardado en mayúsculas en los campos de lista cerrada; lo guardado no cambia. */
export const shownValue: Partial<Record<keyof PurchaseDraft['record'], (value: string) => string>> = { document: sentenceCase, documentType: sentenceCase, area: areaName, item: sentenceCase };
/** «Unidad» es el código y UNIDAD su nombre: en pantalla van juntos, sin repetir el área si el catálogo ya la dice. */
export function unitName(area: string | null, catalog: string | null) {
  const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
  const names = [area && areaName(area), catalog].filter((name): name is string => !!name);
  return (names.length === 2 && plain(names[1]!).includes(plain(names[0]!)) ? [names[1]!] : names).join(' · ') || null;
}
/** Nombre visible de un error o un recuadro de la captura: la columna de la planilla, el dato de Oracle o la línea. */
export function purchaseProblemLabel(path: string) {
  const parts = path.split('/').filter(Boolean), field = parts.at(-1) ?? '';
  if (parts[0] === 'record') return recordLabels[field] ?? 'Registro de gastos';
  if (parts[0] === 'oracle' || parts[0] === 'header') return recordLabels[field] ?? oracleLabels[field] ?? 'Datos de Oracle';
  if (parts[0] === 'lines') {
    const label = (lineFieldLabels as Record<string, string>)[field] ?? 'Línea de Oracle';
    return /^\d+$/.test(parts[1] ?? '') ? `Línea ${Number(parts[1]) + 1} · ${label}` : label;
  }
  return 'Datos de la compra';
}
/** Ruta del campo de la captura que respalda cada columna de la fila, para ubicarla en la imagen. */
export const captureSourcePath: Partial<Record<keyof PurchaseDraft['record'], string>> = {
  requestNumber: '/header/requestNumber', description: '/header/description', totalAmount: '/header/totalAmount', provider: '/lines/0/provider',
  unitCode: '/lines/0/chargeAccount', projectCode: '/lines/0/chargeAccount', accountingCode: '/lines/0/chargeAccount', rut: '/header/description',
  bi: '/header/description', documentType: '/header/description',
};
/** Lo de Oracle que va en «Datos de Oracle» (el responsable va arriba) y la zona de la captura de donde sale cada dato. */
export const oracleSourcePath: Record<keyof PurchaseDraft['oracle'], string> = {
  sender: '/header/sender', recipient: '/header/recipient', sentDate: '/header/sentDate', sentTime: '/header/sentTime', oracleId: '/header/oracleId',
  taxAmount: '/header/taxAmount', attachmentReference: '/header/attachmentReference',
};
/** Derivados del detalle (o del anexo si el detalle no los dice) o del código contable, sin zona propia: apuntan a la que los respalda. */
export function captureSourceFor(key: keyof PurchaseDraft['record'], record: PurchaseDraft['record']) {
  if (key === 'area') return '/header/description';
  if (key === 'item') return '/lines/0/chargeAccount';
  if (key === 'bi' || key === 'documentType') return /SERVICIOS PROFESIONALES|\bBOL\s*\//i.test(record.description ?? '') ? '/header/description' : '/header/attachmentReference';
  return captureSourcePath[key];
}
export const hasRegion = (extraction: ExtractionResponse | null, path?: string) => !!path && !!extraction?.data.regions?.some(region => region.path === path);

export const purchasesLabel = (count: number) => `${count.toLocaleString('es-CL')} ${count === 1 ? 'compra' : 'compras'}`;
export const dateLabel = (date: string) => date.split('-').reverse().join('/');
const currency = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
export const amountLabel = (value: string | null) => value === null ? 'Sin dato' : /^(0|[1-9]\d*)$/.test(value) ? currency.format(BigInt(value)) : value;
export const amountFields = new Set(['totalAmount', 'taxAmount', 'price', 'amount']);
export const groupThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
// Acepta separadores de miles chilenos («$1.250.000», «1 250 000») y devuelve el entero canónico.
// Las comas y otros formatos quedan tal cual para que la validación los explique.
export function normalizeAmountInput(value: string) {
  const trimmed = value.trim().replace(/^\$\s*/, '');
  if (!/^\d{1,3}(?:[.\s]\d{3})+$|^\d+$/.test(trimmed)) return value;
  return trimmed.replace(/[.\s]/g, '').replace(/^0+(?=\d)/, '');
}
export const isPaid = (situation: string | null) => situation === 'PAGADO';
/** Lo que dice la pastilla de una compra sin pagar: «Pendiente» o el valor que se anotó antes (p. ej. «En revisión»). */
export const unpaidLabel = (situation: string) => situation === 'PENDIENTE' ? 'Pendiente' : sentenceCase(situation);

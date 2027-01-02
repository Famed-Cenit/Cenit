import { PAYMENT_SITUATIONS, type PurchaseFilters } from '@cenit/contracts/purchases';
import { diaEnSantiago, displayDate } from '../../../shared/lib/dates.js';
import { monthTitle } from '../../../shared/lib/list-groups.js';
import { sentenceCase } from '../../../shared/lib/text-case.js';

/** Situaciones de pago por las que se filtra el registro. */
export const payments = [{ value: '', label: 'Todas', count: 'all' }, { value: PAYMENT_SITUATIONS[0], label: 'Pendientes', count: 'pending' }, { value: PAYMENT_SITUATIONS[1], label: 'Pagadas', count: 'paid' }] as const;

export function periodRange(year: string, month = '') {
  if (!year) return { dateFrom: '', dateTo: '' };
  if (!month) return { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` };
  const date = new Date(0);
  date.setFullYear(Number(year), Number(month), 0);
  return { dateFrom: `${year}-${month}-01`, dateTo: `${year}-${month}-${date.getDate()}` };
}

export function selectedPeriod({ dateFrom, dateTo }: PurchaseFilters) {
  if (!dateFrom && !dateTo) return { year: '', month: '' };
  if (dateFrom && dateTo && /^\d{4}-\d{2}-01$/.test(dateFrom)) {
    const year = dateFrom.slice(0, 4), month = dateFrom.slice(5, 7);
    if (dateFrom === `${year}-01-01` && dateTo === `${year}-12-31`) return { year, month: '' };
    if (dateTo === periodRange(year, month).dateTo) return { year, month };
  }
  return { year: 'custom', month: '' };
}

/** Nombre del Excel según lo que trae: «Registro de gastos - Marzo 2026 - Pendientes.xlsx». */
export function exportFileName(filters: PurchaseFilters, today = diaEnSantiago()) {
  const day = (value: string) => displayDate(value).replaceAll('/', '-');
  const { dateFrom, dateTo, paymentSituation, projectCode, unitCode, accountingCode, q } = filters, { year, month } = selectedPeriod(filters);
  const period = year && year !== 'custom' ? month ? monthTitle(`${year}-${month}`, '') : year
    : dateFrom && dateTo ? dateFrom === dateTo ? day(dateFrom) : `${day(dateFrom)} al ${day(dateTo)}`
    : dateFrom ? `Desde ${day(dateFrom)}` : dateTo ? `Hasta ${day(dateTo)}` : `Todos los años al ${day(today)}`;
  const parts = [period, paymentSituation && (payments.find(option => option.value === paymentSituation)?.label ?? sentenceCase(paymentSituation)), projectCode && `Proyecto ${projectCode}`, unitCode && `Unidad ${unitCode}`,
    accountingCode && `Cuenta ${accountingCode}`, q && `Búsqueda ${q}`].filter(Boolean);
  // Windows no admite estos signos en un nombre de archivo.
  const name = ['Registro de gastos', ...parts].join(' - ').replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').slice(0, 120).trim();
  return `${name}.xlsx`;
}

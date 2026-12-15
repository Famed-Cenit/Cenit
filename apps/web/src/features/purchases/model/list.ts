import type { PurchaseFilters } from '@cenit/contracts/purchases';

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

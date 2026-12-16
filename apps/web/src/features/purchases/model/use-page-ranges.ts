import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { PurchaseFilters, PurchaseListQuery } from '@cenit/contracts/purchases';
import { listPurchases } from '../api/purchases.js';
import { pageRange } from './page-ranges.js';

const BATCH = 100, LIMIT = 1000;

/**
 * Las fechas de cada página, para el menú de páginas. Se piden sólo al abrirlo, de a cien compras con los mismos
 * filtros y orden; sobre mil resultados el menú se queda con los números para no encadenar consultas.
 */
export function usePageRanges(filters: PurchaseFilters, view: Pick<PurchaseListQuery, 'sort' | 'pageSize'>, total: number) {
  // Tras cambiar un filtro o el orden no se vuelve a pedir nada hasta que se abra el menú otra vez.
  const key = JSON.stringify([filters, view.sort]);
  const [askedFor, setAskedFor] = useState('');
  const batches = askedFor === key && total <= LIMIT ? Math.ceil(total / BATCH) : 0;
  const dates = useQueries({
    queries: Array.from({ length: batches }, (_, index) => {
      const all = { sort: view.sort, pageSize: BATCH };
      return { queryKey: ['purchases', 'list', filters, index + 1, all], queryFn: ({ signal }: { signal: AbortSignal }) => listPurchases(index + 1, signal, filters, all) };
    }),
    combine: results => results.flatMap((result, index) => Array.from({ length: Math.min(BATCH, total - index * BATCH) }, (_, row) => result.data?.data[row]?.recordDate)),
  });
  const year = new Intl.DateTimeFormat('en', { timeZone: 'America/Santiago', year: 'numeric' }).format(new Date());
  return { onOpen: () => setAskedFor(key), rangeOf: (page: number) => pageRange(dates, page, view.pageSize ?? 20, total, year) };
}

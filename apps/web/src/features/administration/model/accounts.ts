import type { PurchaseBreakdown } from '@cenit/contracts/purchases';

/** Una cuenta con su gasto del período que se está mirando (el año o el mes elegido). */
export type PeriodAccount = { key: string; code: string | null; name: string; count: number; amount: string; months?: string[]; monthCounts?: number[] };

const NONE = 'sin-cuenta';
export const accountTileId = (key: string) => `home-account-${key}`;

/**
 * Cuántas de las mayores se reparten el treemap: hasta seis con al menos 4 % del total (dos como mínimo), o todas si son
 * ocho o menos y ninguna es muy chica.
 */
export function headCount(amounts: number[]) {
  const total = amounts.reduce((sum, amount) => sum + amount, 0), count = amounts.length;
  let big = 0;
  while (big < Math.min(6, count) && (big < 2 || amounts[big]! / total >= .04)) big++;
  return count <= 8 && amounts.every(amount => amount / total >= .05) ? count : big;
}

/** Tono de una cuenta según su puesto en el gasto: lo comparten su bloque y la cabecera de su ficha. */
export function accountShade(accounts: PeriodAccount[], index: number) {
  const account = accounts[index];
  if (!account?.code) return 'home-shade-muted';
  return index < headCount(accounts.map(item => Number(item.amount))) ? `home-shade-${Math.min(index, 5)}` : 'home-shade-tail';
}

/** Cuentas del año, o de un mes, de mayor a menor gasto. */
export function periodAccounts(accounts: PurchaseBreakdown[], month: number | null): PeriodAccount[] {
  return accounts.map(account => ({
    key: account.code ?? NONE, code: account.code, months: account.months, monthCounts: account.monthCounts,
    name: account.name ?? (account.code ? 'Sin nombre en el catálogo' : 'Sin cuenta contable'),
    amount: month ? account.months?.[month - 1] ?? '0' : account.amount,
    count: month ? account.monthCounts?.[month - 1] ?? 0 : account.count,
  })).sort((a, b) => { const difference = BigInt(b.amount) - BigInt(a.amount); return difference > 0n ? 1 : difference < 0n ? -1 : b.count - a.count; });
}

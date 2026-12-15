import type { PurchaseBreakdown } from '@cenit/contracts/purchases';

/** Una cuenta con su gasto del período que se está mirando (el año o el mes elegido). */
export type PeriodAccount = { key: string; code: string | null; name: string; count: number; amount: string; months?: string[]; monthCounts?: number[] };

const NONE = 'sin-cuenta';
export const accountTileId = (key: string) => `home-account-${key}`;

/**
 * Puesto en el gasto (0 = la que más) donde cae cada color `--color-board-1…7`; el octavo, el más claro, es de la última
 * cuenta. Las primeras saltan de un color al siguiente y después el cambio es más suave, pero sigue hasta el final. Las
 * `WHITE_INK` primeras llevan letra blanca; las demás, oscura.
 */
const RANKS = [0, 1, 2, 3, 4, 10, 20];
const WHITE_INK = 4;

/** Color del bloque de una cuenta según su puesto en el gasto. Dos cuentas con el mismo gasto llevan el mismo. */
export function accountTone(accounts: PeriodAccount[], index: number) {
  const rank = accounts.findIndex(account => account.amount === accounts[index]!.amount);
  const ranks = [...RANKS, Math.max(accounts.length - 1, RANKS[RANKS.length - 1]! + 1)];
  const next = ranks.findIndex((stop, place) => place > 0 && rank <= stop);
  const part = Math.round((rank - ranks[next - 1]!) / (ranks[next]! - ranks[next - 1]!) * 100);
  return { dark: rank < WHITE_INK, color: `color-mix(in srgb, var(--color-board-${next}), var(--color-board-${next + 1}) ${part}%)` };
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

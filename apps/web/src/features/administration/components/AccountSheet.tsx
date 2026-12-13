import { useEffect, useRef, type CSSProperties } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { listPurchases } from '../../purchases/api/purchases.js';
import { PurchasePeek } from '../../purchases/components/PurchasePeek.js';
import { amountLabel, dateLabel, isPaid, unpaidLabel } from '../../purchases/model/fields.js';
import { SheetCard, SideSheet } from '../../../shared/components/SideSheet.js';
import { usePeek } from '../../../shared/components/SidePeek.js';
import { CopyButton } from '../../../shared/components/CopyButton.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { capitalizeFirst, companyName, sentenceCase } from '../../../shared/lib/text-case.js';
import { compactAmount, percent, share } from './charts.js';
import { monthLabel, purchasesLabel } from './labels.js';
import type { accountTone, PeriodAccount } from '../model/accounts.js';
import { monthRange } from '../model/selection.js';
import '../../purchases/records.css';

/**
 * Ficha de una cuenta contable sobre Inicio: cuánto lleva gastado, cómo se repartió en el año y sus compras, a la vista
 * y con desplazamiento. Elegir una compra la muestra al lado, sin ir al Registro de compras.
 */
export function AccountSheet({ account, shade, neighbours, total, year, month, returnTo, onNavigate, onClose }: {
  account: PeriodAccount; neighbours: string[];
  /** Color de su bloque, para la cabecera; sin cuenta contable o sin bloque, gris. */
  shade: ReturnType<typeof accountTone> | null;
  /** Gasto del período, para la parte que representa la cuenta. */
  total: string; year: string; month: number | null;
  returnTo: string; onNavigate: (key: string) => void; onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const peek = usePeek(account.key);
  const range = monthRange(year, month);
  const filters = { ...range, ...(account.code ? { accountingCode: account.code } : { withoutAccount: 'true' as const }) };
  const purchases = useInfiniteQuery({
    queryKey: ['purchases', 'account', account.key, year, month], initialPageParam: 1, refetchOnMount: 'always',
    queryFn: ({ pageParam, signal }) => listPurchases(pageParam, signal, filters, { pageSize: 50 }),
    getNextPageParam: ({ pagination }) => pagination.page * pagination.pageSize < pagination.total ? pagination.page + 1 : undefined,
  });
  const rows = purchases.data?.pages.flatMap(page => page.data) ?? [];
  // `?ver=` llega al volver de editar: la compra se abre otra vez al lado, si sigue en esta cuenta.
  const [params, setParams] = useSearchParams(), location = useLocation();
  const resume = params.get('ver'), ready = !!purchases.data && !purchases.isFetching;
  useEffect(() => {
    if (!resume || !ready) return;
    const row = document.getElementById(`account-purchase-${resume}`);
    if (row) { row.scrollIntoView({ block: 'nearest' }); peek.toggle(resume, row); }
    setParams(previous => { const next = new URLSearchParams(previous); next.delete('ver'); return next; }, { replace: true, state: location.state });
  }, [resume, ready]);
  const monthName = month ? monthLabel(`${year}-${String(month).padStart(2, '0')}`) : null;
  const period = monthName ? `${monthName} de ${year}` : year;
  const part = percent(share(account.amount, total)), scope = monthName ? 'del mes' : 'del año';
  const remaining = (purchases.data?.pages.at(-1)?.pagination.total ?? 0) - rows.length;
  const months = account.months, peak = months?.reduce((top, value) => Math.max(top, Number(value)), 0) ?? 0;
  const registry = account.code && `/administracion/compras?${new URLSearchParams({ accountingCode: account.code, ...range })}`;
  const summaryText = [`${account.name}${account.code ? ` · Cuenta ${account.code}` : ''}`, `Gasto en ${period}: ${amountLabel(account.amount)} (${part} ${scope}, ${purchasesLabel(account.count)})`,
    ...rows.map(row => `${dateLabel(row.recordDate)} · ${row.requestNumber} · ${amountLabel(row.totalAmount)} · ${sentenceCase(row.description)}`)].join('\n');

  const colors = { '--sheet-tone': shade?.color ?? 'var(--color-surface-chip)', '--sheet-ink': shade?.dark ? 'var(--color-on-primary)' : 'var(--color-board-ink)' } as CSSProperties;

  return <div className="purchase-records home-sheet home-sheet--account" style={colors}>
    <SideSheet id={account.key} state="ready" titleId="account-sheet-title" loadingLabel="Cargando la cuenta…" tone="info"
      neighbours={neighbours} navigationLabels={{ group: 'Recorrer las cuentas', previous: 'Cuenta anterior', next: 'Cuenta siguiente' }} onNavigate={onNavigate} onClose={onClose} onAsideClose={peek.close}
      aside={peek.id && <PurchasePeek id={peek.id} label="Compra de esta cuenta" returnTo={returnTo} closing={peek.closing} onClose={peek.close} onExited={peek.exited} />}
      eyebrow={`Gasto por cuenta contable · ${capitalizeFirst(period)}`}
      header={<div className="purchase-sheet__identity"><div>
        <h2 id="account-sheet-title" ref={heading} tabIndex={-1}>{account.name}</h2>
        <p className="purchase-sheet__rut">{account.code ? `Cuenta ${account.code}` : 'Compras sin cuenta contable'}</p>
      </div></div>}
      summary={<>
        <div className="purchase-sheet__amount" data-long={account.amount.length > 16 || undefined}><p className="purchase-sheet__label">Gastado en {monthName ?? year}</p><strong>{amountLabel(account.amount)}</strong></div>
        <div className="purchase-sheet__pay"><p className="purchase-sheet__state">{part} {scope}</p><p className="home-account__count">{purchasesLabel(account.count)}</p></div>
      </>}
      footer={<>
        <CopyButton key={`${account.key}:${period}`} label="Copiar resumen" text={summaryText} />
        {registry && <Link className="cenit-button" to={registry}>Ver en el Registro de compras<ArrowRightIcon size={14} aria-hidden="true" /></Link>}
      </>}>
      {months && <SheetCard title="Mes a mes" aside={year}>
        <ol className="home-account__months">{months.map((value, index) => {
          const name = monthLabel(`${year}-${String(index + 1).padStart(2, '0')}`), amount = Number(value);
          return <li key={index} className={index + 1 === month ? 'is-selected' : undefined} title={`${capitalizeFirst(name)}: ${amountLabel(value)}`}>
            <span aria-hidden="true">{amount ? compactAmount(amount) : ''}</span>
            <i aria-hidden="true" style={{ height: amount ? `${Math.max(4, amount / peak * 100)}%` : 0 }} />
            <small aria-hidden="true">{name.slice(0, 3)}</small>
            <span className="purchase-sr-only">{capitalizeFirst(name)}: {amountLabel(value)}</span>
          </li>;
        })}</ol>
      </SheetCard>}
      <SheetCard title="Compras de esta cuenta" aside={purchases.data ? purchasesLabel(rows.length + remaining) : undefined}>
        {purchases.isError ? <div className="purchase-state" role="alert"><p>{purchases.error.message}</p><button type="button" className="cenit-button" onClick={() => { void purchases.refetch(); }}>Reintentar</button></div>
          : purchases.isPending ? <div className="home-loading-lines" role="status"><span className="purchase-sr-only">Cargando las compras…</span>{[92, 80, 88, 74].map(width => <Skeleton key={width} width={`${width}%`} height="18px" />)}</div>
          : !rows.length ? <p className="home-muted">Sin compras en {period}.</p> : <>
            <ul className="home-account__list">{rows.map(row => <li key={row.id}>
              <button type="button" id={`account-purchase-${row.id}`} aria-expanded={peek.expanded === row.id} onClick={event => peek.toggle(row.id, event.currentTarget)}>
                <strong>{sentenceCase(row.description)}</strong><b>{amountLabel(row.totalAmount)}</b>
                <small>{dateLabel(row.recordDate)} · {row.requestNumber}{row.provider && ` · ${companyName(row.provider)}`}</small>
                <span className={isPaid(row.paymentSituation) ? 'is-paid' : 'is-pending'}>{isPaid(row.paymentSituation) ? 'Pagado' : unpaidLabel(row.paymentSituation)}</span>
              </button>
            </li>)}</ul>
            {purchases.hasNextPage && <button type="button" className="cenit-button home-account__more" disabled={purchases.isFetchingNextPage}
              onClick={() => { void purchases.fetchNextPage(); }}>{purchases.isFetchingNextPage ? 'Cargando…' : `Ver más (quedan ${remaining})`}</button>}
          </>}
      </SheetCard>
    </SideSheet>
  </div>;
}

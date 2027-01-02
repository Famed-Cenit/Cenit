import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ReceiptIcon } from '@phosphor-icons/react/dist/csr/Receipt';
import type { PurchaseSummaryResponse } from '@cenit/contracts/purchases';
import { PurchaseCapabilitiesProvider } from '../../compras/model/capabilities.js';
import { SheetsSyncStatus } from '../../compras/components/SheetsSyncStatus.js';
import { amountLabel, dateLabel } from '../../compras/model/fields.js';
import { MonthlyChart } from './MonthlyChart.js';
import { AccountsBoard } from './AccountsBoard.js';
import { AccountSheet } from './AccountSheet.js';
import { useWholeRows } from './useWholeRows.js';
import { homePurchaseLinkId } from './HomePurchaseSheet.js';
import { monthLabel, purchasesLabel } from './labels.js';
import { accountTileId, accountTone, periodAccounts } from '../model/accounts.js';
import { monthRange, useHomeAccount, useHomeMonth, useHomePurchase, useMonthPurchases } from '../model/selection.js';
import { EmptyPanel } from '../../../shared/components/EmptyPanel.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { capitalizeFirst, companyName, sentenceCase } from '../../../shared/lib/text-case.js';

type Summary = PurchaseSummaryResponse['data'];
type Overview = NonNullable<Summary['overview']>;
type Month = NonNullable<Overview['monthlyTotals']>[number];

function Integrations() {
  return <SheetsSyncStatus />;
}

/** Cifras del año junto a su gráfico mensual: el número y su evolución se leen como una sola pieza. El total del año no
 *  se mueve; el bloque de la derecha muestra el mes en curso o el que se elija en el gráfico. */
function YearSpending({ overview, year, current, picked, onSelect }: { overview: Overview; year: string; current: boolean; picked: Month | null; onSelect?: (month: string | null) => void }) {
  const months = overview.monthlyTotals ?? [];
  const peak = months.reduce<Month | undefined>((top, month) => !top || BigInt(month.amount) > BigInt(top.amount) ? month : top, undefined);
  const total = overview.documentTotalThisYear ? amountLabel(overview.documentTotalThisYear) : '—';
  const month = picked ?? (current ? { month: overview.registrationMonth, amount: overview.documentTotalThisMonth, count: overview.registeredThisMonth } : null);
  const yearDetail = `${purchasesLabel(overview.registeredThisYear)}${overview.projectCount ? ` · ${overview.projectCount} ${overview.projectCount === 1 ? 'proyecto' : 'proyectos'}` : ''}`;
  return <section className="home-spend" aria-labelledby="spend-title">
    <h2 id="spend-title" className="purchase-sr-only">Gasto de {year}</h2>
    <dl className="home-figures">
      <div className="home-figure home-figure--main"><dt>Gasto en {year}</dt>
        <dd className="home-figure__value">{total}</dd>
        <dd className="home-figure__detail">{yearDetail}</dd></div>
      {month ? <div className="home-figure home-figure--month"><dt>{capitalizeFirst(monthLabel(month.month))}</dt>
        <dd className="home-figure__value">{amountLabel(month.amount)}</dd>
        <dd className="home-figure__detail">{purchasesLabel(month.count)}</dd></div>
        : <div className="home-figure home-figure--month"><dt>Mes de mayor gasto</dt><dd className="home-figure__value">{peak && BigInt(peak.amount) ? amountLabel(peak.amount) : '—'}</dd>
          <dd className="home-figure__detail">{peak && BigInt(peak.amount) ? `${capitalizeFirst(monthLabel(peak.month))} · ${purchasesLabel(peak.count)}` : 'Sin compras ese año'}</dd></div>}
    </dl>
    {!months.some(item => BigInt(item.amount) > 0n) ? <p className="home-muted home-spend__empty">Aún no hay compras registradas en {year}.</p>
      : <MonthlyChart months={months} current={current ? overview.registrationMonth : null} selected={picked?.month ?? null} onSelect={onSelect} />}
  </section>;
}

type Row = { id: string; description: string; amount: string; meta: string };

/** Las últimas compras registradas en Cenit (por fecha de alta) o, con un mes elegido, las de ese mes. Cada una abre su
 *  ficha aquí mismo y el encabezado lleva a Compras. Muestra sólo filas completas. */
function RecentPurchases({ title, link, to, rows, loading, error, empty }: { title: string; link: string; to: string; rows: Row[]; loading: boolean; error: string | null; empty: string }) {
  const [box, list] = useWholeRows<HTMLDivElement, HTMLDivElement>(rows.length);
  const { selected, path } = useHomePurchase();
  return <section className="home-rail__section" aria-labelledby="recent-title">
    <div className="home-heading"><h2 id="recent-title" tabIndex={-1}>{title}</h2><Link to={to}>{link}<ArrowRightIcon size={16} aria-hidden="true" /></Link></div>
    {loading ? <div className="home-loading-lines" role="status"><span className="purchase-sr-only">Cargando las compras…</span>{[84, 66, 72].map(width => <Skeleton key={width} width={`${width}%`} height="16px" />)}</div>
      : error ? <p className="home-muted" role="alert">{error}</p>
      : <div ref={box} className="home-fit" hidden={!rows.length}><div ref={list} className="home-fit__scroll"><ul className="home-recent">{rows.map(row => <li key={row.id} data-row>
        <Link id={homePurchaseLinkId(row.id)} to={path(row.id)} state={{ homeSheet: true }} aria-current={row.id === selected || undefined}>
          <strong>{sentenceCase(row.description)}</strong><b>{amountLabel(row.amount)}</b><small>{row.meta}</small>
        </Link>
      </li>)}</ul></div></div>}
    {!loading && !error && !rows.length && <p className="home-muted">{empty}</p>}
  </section>;
}

/** Año sin compras (como cada 1 de enero): en vez de cifras en cero, ofrece el último año con datos y las compras más recientes. */
function EmptyYear({ overview, year, last, current, onYear }: { overview: Overview; year: string; last: number; current: boolean; onYear: (year: string) => void }) {
  const { path } = useHomePurchase();
  return <EmptyPanel className="home-project-empty" icon={<ReceiptIcon size={26} aria-hidden="true" />}
    title={current ? `Aún no hay compras en ${year}` : `No hay compras en ${year}`}
    text={current ? 'El gasto del año, sus meses y sus cuentas aparecerán aquí cuando registres la primera.' : 'Elige otro año para ver su gasto.'}
    actions={<>
      <button type="button" className="cenit-button cenit-button--primary" onClick={() => onYear(String(last).padStart(4, '0'))}>Ver {last}</button>
      <Link className="cenit-button" to="/administracion/compras">Ir a Compras</Link>
    </>}
    footer={!!overview.recentRecords.length && <section className="home-project-empty__others" aria-labelledby="recent-title">
      <div className="home-project-empty__heading"><h3 id="recent-title" tabIndex={-1}>Últimas compras registradas</h3></div>
      <ul className="cenit-panel__cards">{overview.recentRecords.slice(0, 4).map(row => <li key={row.id}><Link className="home-card" id={homePurchaseLinkId(row.id)} to={path(row.id)} state={{ homeSheet: true }}>
        <span title={sentenceCase(row.description)}>{sentenceCase(row.description)}</span><b>{amountLabel(row.totalAmount)}</b><small>{dateLabel(row.sentDate)} · {row.requestNumber}</small></Link></li>)}</ul>
    </section>} />;
}

/** Vista general: arriba el gasto del año y las últimas compras; debajo, a todo el ancho, en qué se gasta por cuenta
 *  contable. El detalle de cada proyecto se abre desde el selector de proyectos del encabezado. */
export function GeneralOverview({ data, onYear }: { data: Summary; onYear: (year: string) => void }) {
  const overview = data.overview;
  const { month: requested, select } = useHomeMonth();
  const account = useHomeAccount();
  const year = overview ? overview.year ?? overview.registrationMonth.slice(0, 4) : '';
  // Un mes sólo se puede elegir si tiene compras y la respuesta trae el gasto mensual de cada cuenta.
  const monthly = !!overview?.accounts?.every(item => item.months);
  const candidate = requested && monthly ? overview?.monthlyTotals?.[requested - 1] : undefined;
  const picked = candidate?.count ? candidate : null, month = picked ? requested : null;
  const monthPurchases = useMonthPurchases(year, month);
  const accounts = periodAccounts(overview?.accounts ?? [], month);
  const shown = accounts.filter(item => BigInt(item.amount) > 0n);
  const opened = account.selected === undefined ? undefined : accounts.find(item => item.key === account.selected);

  // Al cerrar la ficha, el foco queda en el bloque de la última cuenta vista, aunque se haya recorrido con las flechas.
  const lastAccount = useRef<string>(undefined);
  useEffect(() => {
    if (account.selected) { lastAccount.current = account.selected; return; }
    if (!lastAccount.current) return;
    const target = document.getElementById(accountTileId(lastAccount.current)) ?? document.getElementById('map-title');
    lastAccount.current = undefined;
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    target?.focus({ preventScroll: true });
  }, [account.selected]);

  if (!overview) return <PurchaseCapabilitiesProvider fallback={null}><Integrations /></PurchaseCapabilitiesProvider>;
  const current = year === overview.registrationMonth.slice(0, 4);
  const name = picked ? monthLabel(picked.month) : null;
  const total = picked ? picked.amount : overview.lineTotal ?? '0';
  const range = monthRange(year, month);
  const rows: Row[] = month
    ? (monthPurchases.data?.data ?? []).map(item => ({ id: item.id, description: item.description, amount: item.totalAmount,
      meta: [dateLabel(item.recordDate), item.requestNumber, item.provider && companyName(item.provider)].filter(Boolean).join(' · ') }))
    : overview.recentRecords.map(({ sentDate: fechaRegistro, ...item }) => ({
      id: item.id, description: item.description, amount: item.totalAmount,
      meta: [dateLabel(fechaRegistro), item.requestNumber, item.projectCode && `Proyecto ${item.projectCode}`].filter(Boolean).join(' · '),
    }));

  // Sin compras en ningún año no hay adónde ir: quedan las cifras en cero.
  const last = Math.max(...(overview.availableYears ?? []).filter(value => String(value).padStart(4, '0') !== year));
  if (!overview.registeredThisYear && Number.isFinite(last)) return <>
    <EmptyYear overview={overview} year={year} last={last} current={current} onYear={onYear} />
    <PurchaseCapabilitiesProvider fallback={null}><Integrations /></PurchaseCapabilitiesProvider>
  </>;
  return <div className="home-layout">
    <div className="home-top">
      <YearSpending overview={overview} year={year} current={current} picked={picked} onSelect={monthly ? value => select(value ? Number(value.slice(5, 7)) : null) : undefined} />
      <aside className="home-rail" aria-label="Compras"><div className="home-rail__card">
        <RecentPurchases title={name ? `Compras de ${name}` : 'Últimas compras'} rows={rows}
          link={picked ? `Ver las ${picked.count}` : 'Ir a Compras'} to={picked ? `/administracion/compras?${new URLSearchParams(range)}` : '/administracion/compras'}
          loading={!!month && monthPurchases.isPending} error={month && monthPurchases.isError ? monthPurchases.error.message : null} empty="Aún no hay compras registradas." />
        <PurchaseCapabilitiesProvider fallback={null}><div className="home-rail__section home-rail__status"><Integrations /></div></PurchaseCapabilitiesProvider>
      </div></aside>
    </div>
    <AccountsBoard accounts={shown} total={total} scope={picked ? 'del mes' : 'del año'} month={name && capitalizeFirst(name)} onClearMonth={() => select(null)}
      selected={account.selected} onOpen={account.open} />
    {opened && <AccountSheet account={opened} shade={opened.code && shown.some(item => item.key === opened.key) ? accountTone(shown, shown.findIndex(item => item.key === opened.key)) : null}
      neighbours={shown.map(item => item.key)} total={total} year={year} month={month}
      returnTo={account.path(opened.key)} onNavigate={account.show} onClose={account.close} />}
  </div>;
}

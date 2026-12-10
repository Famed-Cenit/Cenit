import type { MouseEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple';
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple';
import type { PurchaseProjectOption, PurchaseProjectSummary } from '@cenit/contracts/purchases';
import { amountLabel, dateLabel, nameCase, sentenceCase } from '../../purchases/model/fields.js';
import { daysFromToday } from '../../assets/model/labels.js';
import { periodRange } from '../../purchases/model/list.js';
import { MonthlyChart } from './MonthlyChart.js';
import { BarList, compactAmount, largestOf, percent, relativeLength, share } from './charts.js';
import { monthLabel, purchasesLabel } from './GeneralOverview.js';
import { useWholeRows } from './useWholeRows.js';

export const projectPurchasesPath = (code: string, year: string) => `/administracion/compras?${new URLSearchParams({ ...periodRange(year), projectCode: code })}`;
const ago = (date: string) => {
  const days = -daysFromToday(date);
  return days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
};

/** Inicio filtrado por proyecto: cuatro cifras iguales y, debajo, dos filas alineadas a dos tercios y un tercio
 *  (gasto por mes y cuentas; compras y proveedores). */
export function ProjectOverview({ data, currentMonth, suggestions, projectHref, onYear }: {
  data: PurchaseProjectSummary; currentMonth: string; suggestions: PurchaseProjectOption[];
  projectHref: (code: string) => string; onYear: (year: string) => void;
}) {
  const current = data.year === currentMonth.slice(0, 4);
  if (!data.count) return <EmptyProject data={data} current={current} suggestions={suggestions} projectHref={projectHref} onYear={onYear} />;
  const part = share(data.amount, data.yearLineTotal), list = projectPurchasesPath(data.code, data.year);
  const count = BigInt(data.count), average = (BigInt(data.amount) + count / 2n) / count;
  const peak = data.monthlyTotals.reduce<(typeof data.monthlyTotals)[number] | undefined>((top, month) => !top || BigInt(month.amount) > BigInt(top.amount) ? month : top, undefined);
  const main = data.providers.find(provider => provider.name);
  return <div className="home-project">
    {data.linesWithoutAmount > 0 && <p className="cenit-notice cenit-notice--warning" role="status">{data.linesWithoutAmount} {data.linesWithoutAmount === 1 ? 'ítem no tiene importe y no se suma' : 'ítems no tienen importe y no se suman'} en los montos.</p>}
    <dl className="home-kpis">
      <Figure label={`Gasto en ${data.year}`} value={amountLabel(data.amount)} detail={`${purchasesLabel(data.count)}${data.lastSentDate ? ` · última ${ago(data.lastSentDate)}` : ''}`} />
      <Figure label={`Parte del gasto de ${data.year}`} value={percent(part)} detail={`de ${amountLabel(data.yearLineTotal)}`}>
        <dd className="home-figure__share" aria-hidden="true"><i style={{ width: `${Math.max(part * 100, part > 0 ? 1 : 0)}%` }} /></dd>
      </Figure>
      <Figure label="Promedio por compra" value={amountLabel(average.toString())}
        detail={peak && BigInt(peak.amount) > 0n ? `Mes más alto: ${monthLabel(peak.month)}, ${compactAmount(peak.amount)}` : 'Sin montos registrados'} />
      <Figure label="Proveedores" value={String(data.providerCount)}
        detail={main && BigInt(data.amount) > 0n ? `El mayor concentra ${percent(share(main.amount, data.amount))}` : 'Sin proveedor informado'} />
    </dl>
    <div className="home-project__row home-project__row--chart">
      <section className="home-card" aria-labelledby="spend-title">
        <div className="home-heading"><h2 id="spend-title">Gasto por mes</h2><span>{data.year}</span></div>
        <MonthlyChart months={data.monthlyTotals} current={current ? currentMonth : null} />
      </section>
      <Accounts data={data} />
    </div>
    <div className="home-project__row home-project__row--list">
      <section className="home-card home-card--table" aria-labelledby="ppurchases-title">
        <div className="home-heading"><h2 id="ppurchases-title">Compras del proyecto</h2><Link to={list}>{data.count > data.purchases.length ? `Ver las ${data.count} en Registro de compras` : 'Ver en Registro de compras'}<ArrowRightIcon size={16} aria-hidden="true" /></Link></div>
        <PurchaseRows data={data} />
      </section>
      <Providers data={data} />
    </div>
  </div>;
}

function Figure({ label, value, detail, children }: { label: string; value: string; detail: string; children?: ReactNode }) {
  return <div className="home-figure home-card"><dt>{label}</dt>
    <dd className="home-figure__value" title={value}>{value}</dd>
    <dd className="home-figure__detail" title={detail}>{detail}</dd>
    {children}
  </div>;
}

/** Las tres cuentas con más gasto del proyecto y el resto agrupado. */
function Accounts({ data }: { data: PurchaseProjectSummary }) {
  const shown = data.accounts.slice(0, 3), rest = BigInt(data.amount) - shown.reduce((sum, account) => sum + BigInt(account.amount), 0n);
  const rows = [...shown, ...(rest > 0n ? [{ code: null, name: 'Otras cuentas', amount: rest.toString() }] : [])];
  const largest = largestOf(rows);
  return <section className="home-card" aria-labelledby="accounts-title">
    <div className="home-heading"><h2 id="accounts-title">Por cuenta contable</h2></div>
    {rows.length && BigInt(data.amount) > 0n ? <BarList label="Gasto del proyecto por cuenta contable" items={rows.map(row => ({ key: row.code ?? row.name ?? 'none', code: row.code,
      label: row.name ?? (row.code ? 'Sin nombre en el catálogo' : 'Sin cuenta contable'), amount: row.amount, length: relativeLength(row.amount, largest), muted: !row.code, detail: percent(share(row.amount, data.amount)) }))} />
      : <p className="home-muted">Sin cuentas contables registradas.</p>}
  </section>;
}

/** Los cuatro proveedores con más gasto; los demás se suman en una línea. */
function Providers({ data }: { data: PurchaseProjectSummary }) {
  const shown = data.providers.slice(0, 4), largest = largestOf(shown);
  const rest = BigInt(data.amount) - shown.reduce((sum, provider) => sum + BigInt(provider.amount), 0n);
  const restCount = data.count - shown.reduce((sum, provider) => sum + provider.count, 0);
  const others = data.providerCount - shown.filter(provider => provider.name).length;
  return <section className="home-card" aria-labelledby="providers-title">
    <div className="home-heading"><h2 id="providers-title">Proveedores</h2><span>{data.providerCount}</span></div>
    <BarList label="Proveedores con más gasto" items={shown.map((provider, position) => ({ key: `${position}-${provider.name ?? ''}`, label: provider.name ? nameCase(provider.name) : 'Sin proveedor informado', amount: provider.amount,
      length: relativeLength(provider.amount, largest), detail: percent(share(provider.amount, data.amount)) }))} />
    {restCount > 0 && <p className="home-card__rest">
      <span>{others > 0 ? `Otros ${others} ${others === 1 ? 'proveedor' : 'proveedores'}` : 'Sin proveedor informado'}</span>
      <span>{amountLabel(rest.toString())} · {percent(share(rest, data.amount))}</span>
    </p>}
  </section>;
}

/** Proyecto sin compras en el año: llena el alto disponible y ofrece qué hacer ahora (registrar, ver otro año u otro proyecto). */
function EmptyProject({ data, current, suggestions, projectHref, onYear }: {
  data: PurchaseProjectSummary; current: boolean; suggestions: PurchaseProjectOption[];
  projectHref: (code: string) => string; onYear: (year: string) => void;
}) {
  const others = data.availableYears.filter(year => String(year).padStart(4, '0') !== data.year);
  return <div className="home-project-empty">
    <div className="cenit-empty home-project-empty__message">
      <span className="cenit-empty__icon"><FolderSimpleIcon size={26} aria-hidden="true" /></span>
      <h2>Este proyecto {current ? 'aún no tiene' : 'no tiene'} compras en {data.year}</h2>
      <p>{others.length ? 'Elige otro año con compras registradas.' : `Cuando registres una compra con el código ${data.code}, su gasto, cuentas y proveedores aparecerán aquí.`}</p>
      <div className="cenit-empty__actions">
        <Link className="cenit-button cenit-button--primary" to="/administracion/compras/captura"><UploadSimpleIcon size={18} aria-hidden="true" />Registrar capturas</Link>
        {others.map(year => <button key={year} type="button" className="cenit-button" onClick={() => onYear(String(year).padStart(4, '0'))}>Ver {year}</button>)}
      </div>
    </div>
    {!!suggestions.length && <section className="home-project-empty__others" aria-labelledby="others-title">
      <h3 id="others-title">O revisa un proyecto con gasto en {data.year}</h3>
      <ul>{suggestions.map(project => <li key={project.code}><Link className="home-card" to={projectHref(project.code)}>
        <span title={project.name ?? undefined}>{project.name ?? `Proyecto ${project.code}`}</span>
        <b>{amountLabel(project.amount)}</b>
        <small>{purchasesLabel(project.count)}</small>
      </Link></li>)}</ul>
    </section>}
  </div>;
}

/** Compras recientes del proyecto, una por línea: muestra las filas que caben completas y desplaza el resto dentro de
 *  la tabla. Toda la fila abre la compra; el número es el enlace para teclado y lectores de pantalla. */
function PurchaseRows({ data }: { data: PurchaseProjectSummary }) {
  const [box, list] = useWholeRows<HTMLDivElement, HTMLDivElement>(data.purchases.length);
  const navigate = useNavigate();
  const open = (event: MouseEvent<HTMLTableRowElement>, path: string) => {
    if ((event.target as HTMLElement).closest('a, button') || window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(path, '_blank', 'noopener'); else navigate(path);
  };
  return <div ref={box} className="home-fit"><div ref={list} className="home-fit__scroll home-fit__scroll--table"><table className="home-table home-table--purchases">
    <thead><tr><th scope="col">Documento</th><th scope="col">Fecha</th><th scope="col">Proveedor</th><th scope="col" className="home-table__detail">Detalle</th><th scope="col" className="home-table__account">Cuenta</th><th scope="col" className="home-table__num">Monto</th></tr></thead>
    <tbody>{data.purchases.map(purchase => {
      const path = `/administracion/compras/${purchase.id}`;
      const provider = purchase.provider && nameCase(purchase.provider);
      const detail = `${purchase.documentType ? `${sentenceCase(purchase.documentType)} · ` : ''}${purchase.description}`;
      return <tr key={purchase.id} data-row className="is-link" onClick={event => open(event, path)}>
        <th scope="row" className="home-num" title={purchase.requestNumber}><Link to={path} aria-label={`Abrir la compra ${purchase.requestNumber}${provider ? ` de ${provider}` : ''}`}>{purchase.requestNumber}</Link></th>
        <td className="home-num home-table__muted">{dateLabel(purchase.sentDate)}</td>
        <td title={provider ?? undefined}>{provider ?? 'Sin proveedor'}</td>
        <td className="home-table__muted home-table__detail" title={detail}>{purchase.description}</td>
        <td className="home-num home-table__account" title={purchase.accountName ?? undefined}>{purchase.accountingCode ?? '—'}</td>
        <td className="home-table__num"><b>{amountLabel(purchase.amount)}</b></td>
      </tr>; })}</tbody>
  </table></div></div>;
}

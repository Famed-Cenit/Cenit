import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple';
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple';
import type { PurchaseProjectOption, PurchaseProjectSummary } from '@cenit/contracts/purchases';
import { amountLabel } from '../../purchases/model/fields.js';
import { catalogName, companyName, sentenceCase } from '../../../shared/lib/text-case.js';
import { EmptyPanel } from '../../../shared/components/EmptyPanel.js';
import { useDragScroll } from '../../../shared/lib/use-drag-scroll.js';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { daysFromToday } from '../../assets/model/labels.js';
import { periodRange } from '../../purchases/model/list.js';
import { MonthlyChart } from './MonthlyChart.js';
import { BarList, compactAmount, largestOf, percent, relativeLength, share } from './charts.js';
import { monthLabel, purchasesLabel } from './labels.js';
import { useWholeRows } from './useWholeRows.js';
import { DataList, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { homePurchaseLinkId } from './HomePurchaseSheet.js';
import { useHomePurchase } from '../model/selection.js';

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
        <span className="home-figure__share" aria-hidden="true"><i style={{ width: `${Math.max(part * 100, part > 0 ? 1 : 0)}%` }} /></span>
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
        <div className="home-heading"><h2 id="ppurchases-title" tabIndex={-1}>Compras del proyecto</h2><Link to={list}>{data.count > data.purchases.length ? `Ver las ${data.count} en Registro de compras` : 'Ver en Registro de compras'}<ArrowRightIcon size={16} aria-hidden="true" /></Link></div>
        <PurchaseRows data={data} />
      </section>
      <Providers data={data} />
    </div>
  </div>;
}

function Figure({ label, value, detail, children }: { label: string; value: string; detail: string; children?: ReactNode }) {
  return <div className="home-figure home-card"><dt>{label}</dt>
    <dd className="home-figure__value" title={value}><span>{value}</span>{children}</dd>
    <dd className="home-figure__detail" title={detail}>{detail}</dd>
  </div>;
}

/** Todas las cuentas del proyecto, de mayor a menor; si no caben, la lista desplaza dentro de su tarjeta. */
function Accounts({ data }: { data: PurchaseProjectSummary }) {
  const largest = largestOf(data.accounts);
  const named = data.accounts.map(account => ({ ...account, label: account.name ? catalogName(account.name) : (account.code ? 'Sin nombre en el catálogo' : 'Sin cuenta contable') }));
  return <section className="home-card" aria-labelledby="accounts-title">
    <div className="home-heading"><h2 id="accounts-title">Por cuenta contable</h2><span>{data.accounts.length}</span></div>
    {named.length && BigInt(data.amount) > 0n ? <BarList label="Gasto del proyecto por cuenta contable" items={named.map(row => ({ key: row.code ?? row.label,
      // El código sólo se muestra cuando dos cuentas se llaman igual; siempre está al pasar el cursor.
      code: row.code, showCode: named.filter(other => other.label === row.label).length > 1, label: row.label,
      amount: row.amount, length: relativeLength(row.amount, largest), muted: !row.code, detail: percent(share(row.amount, data.amount)) }))} />
      : <p className="home-muted">Sin cuentas contables registradas.</p>}
  </section>;
}

/** Los proveedores del proyecto, de mayor a menor gasto; si no caben, la lista desplaza dentro de su tarjeta. */
function Providers({ data }: { data: PurchaseProjectSummary }) {
  const largest = largestOf(data.providers);
  const others = data.providerCount - data.providers.filter(provider => provider.name).length;
  return <section className="home-card" aria-labelledby="providers-title">
    <div className="home-heading"><h2 id="providers-title">Proveedores</h2><span>{data.providerCount}</span></div>
    <BarList label="Proveedores con más gasto" items={data.providers.map((provider, position) => ({ key: `${position}-${provider.name ?? ''}`, label: provider.name ? companyName(provider.name) : 'Sin proveedor informado', amount: provider.amount,
      length: relativeLength(provider.amount, largest), detail: percent(share(provider.amount, data.amount)) }))} />
    {others > 0 && <p className="home-card__rest">Y {others} {others === 1 ? 'proveedor' : 'proveedores'} más con montos menores.</p>}
  </section>;
}

/** Los demás proyectos con gasto: cuatro a la vista y el resto arrastrando hacia el lado o con las flechas. */
function OtherProjects({ year, projects, projectHref }: { year: string; projects: PurchaseProjectOption[]; projectHref: (code: string) => string }) {
  const { ref, previous, next, scrollable, dragging, page, handlers } = useDragScroll<HTMLDivElement>(projects.length, undefined, 'li');
  return <section className="home-project-empty__others" aria-labelledby="others-title">
    <div className="home-project-empty__heading">
      <h3 id="others-title">O revisa un proyecto con gasto en {year}</h3>
      {scrollable && <div role="group" aria-label="Más proyectos">
        <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver proyectos anteriores" aria-controls="other-projects" disabled={!previous} onClick={() => page(-1)}><CaretLeftIcon size={16} aria-hidden="true" /></button>
        <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver proyectos siguientes" aria-controls="other-projects" disabled={!next} onClick={() => page(1)}><CaretRightIcon size={16} aria-hidden="true" /></button>
      </div>}
    </div>
    <div ref={ref} id="other-projects" className={`home-project-scroll${scrollable ? ' is-scrollable' : ''}${dragging ? ' is-dragging' : ''}`} {...handlers}>
      <ul className="cenit-panel__cards">{projects.map(project => <li key={project.code}><Link className="home-card" to={projectHref(project.code)}>
        <span title={project.name ? catalogName(project.name) : undefined}>{project.name ? catalogName(project.name) : `Proyecto ${project.code}`}</span>
        <b>{amountLabel(project.amount)}</b>
        <small>{purchasesLabel(project.count)}</small>
      </Link></li>)}</ul>
    </div>
  </section>;
}

/** Proyecto sin compras en el año: llena el alto disponible y ofrece qué hacer ahora (registrar, ver otro año u otro proyecto). */
function EmptyProject({ data, current, suggestions, projectHref, onYear }: {
  data: PurchaseProjectSummary; current: boolean; suggestions: PurchaseProjectOption[];
  projectHref: (code: string) => string; onYear: (year: string) => void;
}) {
  const others = data.availableYears.filter(year => String(year).padStart(4, '0') !== data.year);
  return <EmptyPanel className="home-project-empty" icon={<FolderSimpleIcon size={26} aria-hidden="true" />}
    title={`Este proyecto ${current ? 'aún no tiene' : 'no tiene'} compras en ${data.year}`}
    text={others.length ? 'Elige otro año con compras registradas.' : `Cuando registres una compra con el código ${data.code}, su gasto, cuentas y proveedores aparecerán aquí.`}
    actions={<>
      <Link className="cenit-button cenit-button--primary" to="/administracion/compras/captura"><UploadSimpleIcon size={18} aria-hidden="true" />Registrar capturas</Link>
      {others.map(year => <button key={year} type="button" className="cenit-button" onClick={() => onYear(String(year).padStart(4, '0'))}>Ver {year}</button>)}
    </>}
    footer={!!suggestions.length && <OtherProjects year={data.year} projects={suggestions} projectHref={projectHref} />} />;
}


/** Compras recientes del proyecto, una por línea: muestra las filas que caben completas y desplaza el resto dentro de
 *  la tabla. Toda la fila abre la compra; el número es el enlace para teclado y lectores de pantalla. */
function PurchaseRows({ data }: { data: PurchaseProjectSummary }) {
  const [box, list] = useWholeRows<HTMLDivElement, HTMLDivElement>(data.purchases.length);
  const { selected, path, open } = useHomePurchase();
  const openRow = (event: MouseEvent<HTMLElement>, id: string) => {
    if ((event.target as HTMLElement).closest('a, button') || window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(path(id), '_blank', 'noopener'); else open(id);
  };
  type Purchase = PurchaseProjectSummary['purchases'][number];
  const providerName = (purchase: Purchase) => purchase.provider ? companyName(purchase.provider) : null;
  const columns: DataColumn<Purchase>[] = [
    { key: 'provider', header: 'Proveedor', cell: purchase => <TwoLines main={providerName(purchase) ?? 'Sin proveedor'} sub={sentenceCase(purchase.description)}
      title={`${purchase.documentType ? `${sentenceCase(purchase.documentType)} · ` : ''}${sentenceCase(purchase.description)}`} /> },
    { key: 'account', header: 'Cuenta', track: '64px', optional: true, cell: purchase => <span className="data-muted" title={purchase.accountName ?? undefined}>{purchase.accountingCode ?? '—'}</span> },
    { key: 'number', header: 'Documento', track: '96px', rowHeader: true, cell: purchase => <span className="data-reason" title={purchase.requestNumber}><Link className="data-muted" id={homePurchaseLinkId(purchase.id)} to={path(purchase.id)} state={{ homeSheet: true }} aria-current={purchase.id === selected || undefined} aria-label={`Abrir la compra ${purchase.requestNumber}${providerName(purchase) ? ` de ${providerName(purchase)}` : ''}`}>{purchase.requestNumber}</Link></span> },
    { key: 'amount', header: 'Monto', track: '112px', align: 'end', cell: purchase => <span className="data-strong">{amountLabel(purchase.amount)}</span> },
  ];
  // En la tarjeta no hay espacio para mes ni fecha: van sólo las compras, ya ordenadas de la más reciente.
  const sections = data.purchases.length ? [{ key: 'purchases', groups: [{ key: 'purchases', rows: data.purchases }] }] : [];
  return <div ref={box} className="home-fit"><div ref={list} className="home-fit__scroll home-fit__scroll--table">
    <DataList label="Compras del proyecto" compact columns={columns} sections={sections} rowKey={purchase => purchase.id} selectedKey={selected ?? null} onRowClick={(event, purchase) => openRow(event, purchase.id)} />
  </div></div>;
}

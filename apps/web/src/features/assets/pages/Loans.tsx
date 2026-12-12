import { Link, useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import type { LoanStatus } from '@cenit/contracts/assets';
import { listLoans } from '../api/assets.js';
import { relativeDue, daysFromToday } from '../model/labels.js';
import { LoadState, LoanChip } from '../components/AssetsUi.js';
import { LoanSheet } from '../components/LoanSheet.js';
import { ReturnLoanButton } from '../components/Movements.js';
import { assetsBase, useAssetSheet } from '../model/routes.js';
import { rowOpener, useListParams } from './Deliveries.js';
import { PurchasePagination } from '../../purchases/components/PurchasePagination.js';
import { displayDate } from '../../../shared/lib/dates.js';
import '../assets.css';
import '../../purchases/records.css';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const tabs: { value: LoanStatus | 'all' | 'abierto'; label: string }[] = [{ value: 'abierto', label: 'Por devolver' }, { value: 'vencido', label: 'Vencidos' }, { value: 'devuelto', label: 'Devueltos' }, { value: 'all', label: 'Todos' }];

const loanRowId = (id: string) => `loan-row-${id}`;

export function Loans() {
  const list = useListParams(), navigate = useNavigate(), open = rowOpener(navigate);
  const sheet = useAssetSheet(`${assetsBase}/prestamos`, loanRowId, 'loans-search');
  const view = tabs.some(tab => tab.value === list.params.get('estado')) ? list.params.get('estado') as typeof tabs[number]['value'] : 'abierto';
  // «Por devolver» reúne activos y vencidos; el servidor ordena primero los de devolución más próxima o vencida.
  const filters = { q: list.q || undefined, status: view, page: list.page, pageSize: list.pageSize };
  const query = useQuery({ queryKey: ['assets', 'loans', filters], queryFn: ({ signal }) => listLoans(filters, signal), placeholderData: keepPreviousData });
  const data = query.data, rows = data?.data ?? [];
  const counts = data?.counts, count = (value: typeof view) => !counts ? undefined : value === 'abierto' ? counts.activo + counts.vencido : value === 'all' ? counts.activo + counts.vencido + counts.devuelto : counts[value];
  return <>
    <div className="assets-toolbar">
      <div className="assets-segmented" role="group" aria-label="Mostrar préstamos">{tabs.map(tab => <button key={tab.value} type="button" aria-pressed={view === tab.value}
        onClick={() => list.update({ estado: tab.value === 'abierto' ? undefined : tab.value })}>{tab.label}{count(tab.value) !== undefined && <span className={`assets-count${tab.value === 'vencido' && count('vencido') ? ' assets-count--late' : ''}`}>{count(tab.value)}</span>}</button>)}</div>
      <label className="assets-search" role="search"><span className="assets-sr">Buscar préstamos</span><MagnifyingGlassIcon size={16} aria-hidden="true" />
        <input {...noAutofill('loans')} id="loans-search" className="cenit-input" type="search" value={list.text} onChange={event => list.setText(event.target.value)} placeholder="Número, persona o bien" /></label>
    </div>
    <LoadState query={query} label="los préstamos" columns={[1, 2, 1.5, 1, 1, 1]} />
    {data && !query.isError && (!rows.length ? <div className="cenit-empty cenit-empty--bordered"><span className="cenit-empty__icon"><ArrowsLeftRightIcon size={26} aria-hidden="true" /></span>
      <h3>{list.q ? 'No encontramos préstamos con esa búsqueda' : view === 'vencido' ? 'No hay préstamos vencidos' : view === 'abierto' ? 'No hay préstamos por devolver' : 'Aún no hay préstamos'}</h3>
      <p>{view === 'vencido' || view === 'abierto' ? 'Todo lo prestado ya fue devuelto.' : 'Cuando prestes un bien, aparecerá aquí hasta su devolución.'}</p></div> : <>
      <div className="assets-table-wrap"><table className="assets-table assets-loans assets-uniform"><caption className="assets-sr">Préstamos</caption>
        <thead><tr><th scope="col">N°</th><th scope="col">Bien</th><th scope="col">Prestado a</th><th scope="col">Desde</th><th scope="col">Devolución</th><th scope="col">Estado</th><th scope="col"><span className="assets-sr">Acciones</span></th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} data-href aria-selected={row.id === sheet.selectedId || undefined} onClick={event => open(event, sheet.detail(row.id))}>
          <th scope="row"><Link id={loanRowId(row.id)} className="assets-num" to={sheet.detail(row.id)}>{row.number}</Link></th>
          <td title={row.items.map(item => `${item.code} · ${item.description}`).join('\n')}><span className="assets-clip">{row.items[0]?.description}{row.items.length > 1 && ` y ${row.items.length - 1} más`}</span><span className="assets-sub assets-clip">{[row.items[0]?.code, row.items[0]?.brand, row.items[0]?.model].filter(Boolean).join(' · ')}</span></td>
          <td title={[row.borrowerName, row.borrowerUnit].filter(Boolean).join(' · ')}><span className="assets-clip">{row.borrowerName}</span><span className="assets-sub assets-clip"><span className="assets-narrow-hide">{row.borrowerUnit ?? 'Sin unidad'}</span><span className="assets-narrow-only">Desde el {displayDate(row.loanedOn)}</span></span></td>
          <td className="assets-num">{displayDate(row.loanedOn)}</td>
          <td className="assets-num">{row.returnedOn ? <>Devuelto el {displayDate(row.returnedOn)}</> : row.dueOn ? <>{displayDate(row.dueOn)}<span className={`assets-sub${daysFromToday(row.dueOn) < 0 ? ' assets-due--late' : ''}`}>{relativeDue(row.dueOn)}</span></> : <span className="assets-muted">Sin fecha</span>}</td>
          <td><LoanChip status={row.status} /></td>
          <td className="assets-actions-cell">{row.status !== 'devuelto' && <ReturnLoanButton small loanId={row.id} number={row.number} loanedOn={row.loanedOn} />}</td>
        </tr>)}</tbody></table></div>
      <PurchasePagination title="Préstamos" page={list.page} pageSize={list.pageSize} total={data.pagination.total} updating={query.isFetching}
        setPage={value => list.update({ pagina: String(value) })} setPageSize={value => list.update({ porPagina: String(value) })} />
    </>)}
    {sheet.selectedId && <LoanSheet id={sheet.selectedId} neighbours={rows.map(row => row.id)} onNavigate={sheet.show} onClose={sheet.close} />}
  </>;
}

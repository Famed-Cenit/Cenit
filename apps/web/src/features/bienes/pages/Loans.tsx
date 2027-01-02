import { diasDesdeHoyEnSantiago } from '../../../shared/lib/dates.js';
import { Link, useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import type { LoanListItem, LoanStatus } from '@cenit/contracts/assets';
import { listLoans } from '../api/assets.js';
import { relativeDue } from '../model/labels.js';
import { LoadState } from '../components/AssetsUi.js';
import { DataList, StatePill, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { groupName, groupRows, shortDay } from '../../../shared/lib/list-groups.js';
import { LoanSheet } from '../components/LoanSheet.js';
import { ReturnLoanButton } from '../components/Movements.js';
import { useAssetSheet, rutasBienes } from '../model/routes.js';
import { rowOpener, useListParams } from './Deliveries.js';
import { Paginacion } from '../../../shared/components/Paginacion.js';
import { displayDate } from '../../../shared/lib/dates.js';
import '../assets.css';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const tabs: { value: LoanStatus | 'all' | 'abierto'; label: string }[] = [{ value: 'abierto', label: 'Por devolver' }, { value: 'vencido', label: 'Vencidos' }, { value: 'devuelto', label: 'Devueltos' }, { value: 'anulado', label: 'Anulados' }, { value: 'all', label: 'Todos' }];

const loanRowId = (id: string) => `loan-row-${id}`;

function loanState(row: LoanListItem) {
  if (row.status === 'devuelto') return <StatePill tone="ok" ok label="Devuelto" />;
  if (row.status === 'anulado') return <StatePill tone="muted" label="Anulado" />;
  if (!row.dueOn) return <StatePill tone="muted" label="Sin fecha" />;
  const days = diasDesdeHoyEnSantiago(row.dueOn);
  return days < 0 ? <StatePill tone="late" label={days === -1 ? '1 día' : `${-days} días`} />
    : <StatePill tone="info" label={relativeDue(row.dueOn)} />;
}

export function Loans() {
  const list = useListParams(), navigate = useNavigate(), open = rowOpener(navigate);
  const sheet = useAssetSheet(rutasBienes.prestamos.path, loanRowId, 'loans-search');
  const view = tabs.some(tab => tab.value === list.params.get('estado')) ? list.params.get('estado') as typeof tabs[number]['value'] : 'abierto';
  // «Por devolver» reúne activos y vencidos; el servidor ordena primero los de devolución más próxima o vencida.
  const filters = { q: list.q || undefined, status: view, page: list.page, pageSize: list.pageSize };
  const query = useQuery({ queryKey: ['assets', 'loans', filters], queryFn: ({ signal }) => listLoans(filters, signal), placeholderData: keepPreviousData });
  const data = query.data, rows = data?.data ?? [];
  const counts = data?.counts, count = (value: typeof view) => !counts ? undefined : value === 'abierto' ? counts.activo + counts.vencido : value === 'all' ? counts.activo + counts.vencido + counts.devuelto + counts.anulado : counts[value];
  const columns: DataColumn<LoanListItem>[] = [
    { key: 'due', header: 'Vence', inRail: true, cell: row => row.dueOn ? displayDate(row.dueOn) : 'Sin fecha' },
    { key: 'item', header: 'Bien', track: 'minmax(0, 1.3fr)', cell: row => <TwoLines main={`${row.items[0]?.description ?? ''}${row.items.length > 1 ? ` y ${row.items.length - 1} más` : ''}`}
      sub={[row.items[0]?.code, row.items[0]?.brand, row.items[0]?.model].filter(Boolean).join(' · ')} /> },
    { key: 'borrower', header: 'Prestado a', cell: row => <TwoLines main={row.borrowerName} sub={row.borrowerUnit ?? 'Sin unidad'} /> },
    { key: 'since', header: 'Desde', track: '150px', optional: true, cell: row => <span className="data-two"><span>{displayDate(row.loanedOn)}</span>{row.returnedOn && <span className="data-two__sub">Devuelto el {displayDate(row.returnedOn)}</span>}</span> },
    { key: 'state', header: 'Estado', track: 'var(--data-pill)', align: 'center', cell: row => loanState(row) },
    { key: 'number', header: 'N°', track: '96px', rowHeader: true, cell: row => <Link id={loanRowId(row.id)} className="data-muted" to={sheet.detail(row.id)}>{row.number}</Link> },
    { key: 'actions', header: 'Acciones', headerHidden: true, track: 'var(--data-action)', align: 'center', cell: row => (row.status === 'activo' || row.status === 'vencido') && <ReturnLoanButton icon loanId={row.id} number={row.number} loanedOn={row.loanedOn} /> },
  ];
  // El servidor entrega primero lo atrasado, luego lo que está por vencer y al final lo devuelto.
  const sections = groupRows(rows, row => row.status, row => row.dueOn ?? '').map(section => {
    const status = groupName(section.key) as LoanStatus;
    return { ...section, title: { vencido: 'Atrasados', activo: 'Por vencer', devuelto: 'Devueltos', anulado: 'Anulados' }[status], aside: counts?.[status],
      groups: section.groups.map(group => ({ ...group, label: groupName(group.key) ? shortDay(groupName(group.key)) : 'Sin fecha', tone: status === 'vencido' ? 'late' as const : status === 'activo' ? 'due' as const : undefined })) };
  });
  return <>
    <div className="assets-toolbar">
      <div className="assets-segmented" role="group" aria-label="Mostrar préstamos">{tabs.filter(tab => tab.value !== 'anulado' || view === 'anulado' || !!count('anulado')).map(tab => <button key={tab.value} type="button" aria-pressed={view === tab.value}
        onClick={() => list.update({ estado: tab.value === 'abierto' ? undefined : tab.value })}>{tab.label}{count(tab.value) !== undefined && <span className={`assets-count${tab.value === 'vencido' && count('vencido') ? ' assets-count--late' : ''}`}>{count(tab.value)}</span>}</button>)}</div>
      <label className="assets-search" role="search"><span className="assets-sr">Buscar préstamos</span><MagnifyingGlassIcon size={16} aria-hidden="true" />
        <input {...noAutofill('loans')} id="loans-search" className="cenit-input" type="search" value={list.text} onChange={event => list.setText(event.target.value)} placeholder="Número, persona o bien" /></label>
    </div>
    <LoadState query={query} label="los préstamos" columns={[1, 2, 1.5, 1, 1, 1]} />
    {data && !query.isError && (!rows.length ? <div className="cenit-empty cenit-empty--bordered"><span className="cenit-empty__icon"><ArrowsLeftRightIcon size={26} aria-hidden="true" /></span>
      <h3>{list.q ? 'No encontramos préstamos con esa búsqueda' : view === 'vencido' ? 'No hay préstamos vencidos' : view === 'abierto' ? 'No hay préstamos por devolver' : view === 'anulado' ? 'No hay préstamos anulados' : 'Aún no hay préstamos'}</h3>
      <p>{view === 'vencido' || view === 'abierto' ? 'Todo lo prestado ya fue devuelto.' : 'Cuando prestes un bien, aparecerá aquí hasta su devolución.'}</p></div> : <>
      <DataList label="Préstamos" rail columns={columns} sections={sections} rowKey={row => row.id} selectedKey={sheet.selectedId ?? null} onRowClick={(event, row) => open(event, sheet.detail(row.id))} />
      <Paginacion title="Préstamos" page={list.page} pageSize={list.pageSize} total={data.pagination.total} updating={query.isFetching}
        setPage={value => list.update({ pagina: String(value) })} setPageSize={value => list.update({ porPagina: String(value) })} />
    </>)}
    {sheet.selectedId && <LoanSheet id={sheet.selectedId} neighbours={rows.map(row => row.id)} onNavigate={sheet.show} onClose={sheet.close} />}
  </>;
}

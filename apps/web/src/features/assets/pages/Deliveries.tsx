import { useEffect, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import type { DeliveryListItem, DeliveryListResponse } from '@cenit/contracts/assets';
import { listDeliveries } from '../api/assets.js';
import { today } from '../model/labels.js';
import { DataList, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { dayLabel, groupName, groupRows, monthTitle } from '../../../shared/lib/list-groups.js';
import { LoadState } from '../components/AssetsUi.js';
import { DeliverySheet } from '../components/DeliverySheet.js';
import { assetsBase, useAssetSheet } from '../model/routes.js';
import { PurchasePagination } from '../../purchases/components/PurchasePagination.js';
import { displayDate } from '../../../shared/lib/dates.js';
import '../assets.css';
import '../../purchases/records.css';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

/** Búsqueda con espera de 250 ms y página en la URL, compartida por los listados de documentos. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '', [text, setText] = useState(q);
  const page = Math.max(1, Number(params.get('pagina')) || 1), pageSize = [20, 50, 100].includes(Number(params.get('porPagina'))) ? Number(params.get('porPagina')) : 20;
  const update = (changes: Record<string, string | undefined>) => setParams(current => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    if (!('pagina' in changes)) next.delete('pagina');
    return next;
  }, { replace: true });
  useEffect(() => { setText(current => current.trim() === q ? current : q); }, [q]);
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = window.setTimeout(() => update({ q: text.trim() || undefined }), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  return { params, q, text, setText, page, pageSize, update };
}
export function rowOpener(navigate: (to: string) => void) {
  return (event: MouseEvent<HTMLElement>, to: string) => {
    // Un portal (confirmación anclada) burbujea hacia la fila en React aunque no esté dentro de ella en el DOM.
    const target = event.target as HTMLElement;
    if (event.button || event.metaKey || event.ctrlKey || !event.currentTarget.contains(target) || target.closest('a, button') || window.getSelection()?.toString()) return;
    navigate(to);
  };
}

const deliveryRowId = (id: string) => `delivery-row-${id}`;

export function Deliveries() {
  const list = useListParams(), navigate = useNavigate(), open = rowOpener(navigate);
  const sheet = useAssetSheet(`${assetsBase}/entregas`, deliveryRowId, 'deliveries-search');
  const filters = { q: list.q || undefined, page: list.page, pageSize: list.pageSize };
  const query = useQuery({ queryKey: ['assets', 'deliveries', filters], queryFn: ({ signal }) => listDeliveries(filters, signal), placeholderData: keepPreviousData });
  const data = query.data;
  const columns: DataColumn<DeliveryListItem>[] = [
    { key: 'date', header: 'Fecha', inRail: true, sort: 'descending', cell: row => displayDate(row.deliveredOn) },
    { key: 'items', header: 'Bienes y quién recibe', track: 'minmax(0, 1.5fr)', cell: row => <TwoLines
      main={`${row.items.join(', ')}${row.itemCount > row.items.length ? ` y ${row.itemCount - row.items.length} más` : ''}`}
      sub={[row.receiverName, row.receiverUnit ?? 'Sin unidad'].join(' · ')} title={`${row.itemCount} ${row.itemCount === 1 ? 'bien' : 'bienes'}: ${row.items.join(', ')}`} /> },
    { key: 'reason', header: 'Motivo', cell: row => <TwoLines main={<span className="data-reason">{row.reason}</span>} title={row.reason} /> },
    { key: 'number', header: 'N°', track: '104px', rowHeader: true, cell: row => <Link id={deliveryRowId(row.id)} className="data-muted" to={sheet.detail(row.id)}>{row.number}</Link> },
    { key: 'open', header: 'Abrir', headerHidden: true, track: 'var(--data-action)', align: 'center', cell: () => <CaretRightIcon size={16} className="data-muted" aria-hidden="true" /> },
  ];
  const sections = (list: DeliveryListResponse) => groupRows(list.data, row => row.deliveredOn.slice(0, 7), row => row.deliveredOn).map(section => {
    const month = groupName(section.key), count = list.months?.find(item => item.month === month)?.count;
    return { ...section, title: monthTitle(month, today().slice(0, 4)), aside: count !== undefined && `${count} ${count === 1 ? 'acta' : 'actas'}`,
      groups: section.groups.map(group => ({ ...group, label: dayLabel(groupName(group.key)) })) };
  });
  return <>
    <div className="assets-toolbar" role="search"><label className="assets-search"><span className="assets-sr">Buscar entregas</span><MagnifyingGlassIcon size={16} aria-hidden="true" />
      <input {...noAutofill('deliveries')} id="deliveries-search" className="cenit-input" type="search" value={list.text} onChange={event => list.setText(event.target.value)} placeholder="Número, persona que recibe, motivo o bien" /></label></div>
    <LoadState query={query} label="las entregas" columns={[1, 2, 1.5, 1, 1, 1]} />
    {data && !query.isError && (!data.data.length ? <div className="cenit-empty cenit-empty--bordered"><span className="cenit-empty__icon"><HandArrowDownIcon size={26} aria-hidden="true" /></span>
      <h3>{list.q ? 'No encontramos entregas con esa búsqueda' : 'Aún no hay entregas'}</h3><p>{list.q ? 'Prueba con el nombre de la persona o la descripción del bien.' : 'Cuando entregues un bien a una persona, el acta quedará aquí.'}</p>
      {!list.q && <Link className="cenit-button cenit-button--primary" to="/administracion/bienes/entregas/nueva">Nueva entrega</Link>}</div> : <>
      <DataList label="Entregas" rail columns={columns} sections={sections(data)} rowKey={row => row.id} selectedKey={sheet.selectedId ?? null} onRowClick={(event, row) => open(event, sheet.detail(row.id))} />
      <PurchasePagination title="Entregas" page={list.page} pageSize={list.pageSize} total={data.pagination.total} updating={query.isFetching}
        setPage={value => list.update({ pagina: String(value) })} setPageSize={value => list.update({ porPagina: String(value) })} />
    </>)}
    {sheet.selectedId && <DeliverySheet id={sheet.selectedId} neighbours={data?.data.map(row => row.id) ?? []} onNavigate={sheet.show} onClose={sheet.close} />}
  </>;
}

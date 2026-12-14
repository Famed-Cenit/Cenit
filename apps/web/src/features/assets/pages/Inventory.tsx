import { useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning';
import { PackageIcon } from '@phosphor-icons/react/dist/csr/Package';
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin';
import { UserIcon } from '@phosphor-icons/react/dist/csr/User';
import { RowsIcon } from '@phosphor-icons/react/dist/csr/Rows';
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour';
import { assetKinds, assetStatuses, type AssetKind, type AssetListItem, type AssetStatus, type AssetSummary } from '@cenit/contracts/assets';
import { listAssets, listPeople } from '../api/assets.js';
import { brandLine, daysFromToday, kinds, relativeDue, statuses } from '../model/labels.js';
import { DataList, StatePill, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { groupName, groupRows } from '../../../shared/lib/list-groups.js';
import { AssetTile, LoadState, StatusChip, useAssetSummary } from '../components/AssetsUi.js';
import { AssetSheet } from '../components/AssetSheet.js';
import { assetsBase, useAssetSheet } from '../model/routes.js';
import { Select } from '../../../shared/components/Select.js';
import { FilterChips } from '../../../shared/components/FilterChips.js';
import { Combobox, plain, type ComboOption } from '../../../shared/components/Combobox.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { PurchasePagination } from '../../purchases/components/PurchasePagination.js';
import '../assets.css';
import '../../purchases/records.css';

// Los filtros viven en la URL para volver al mismo listado (q, tipo, estado, ubicacion, responsable, vista, pagina, porPagina).
function useInventoryParams() {
  const [params, setParams] = useSearchParams();
  const update = (changes: Record<string, string | undefined>) => setParams(current => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    if (!('pagina' in changes)) next.delete('pagina');
    return next;
  }, { replace: true });
  // Limpiar conserva la vista elegida (lista o cuadrícula).
  const clear = () => setParams(current => { const view = current.get('vista'); return new URLSearchParams(view ? { vista: view } : {}); }, { replace: true });
  return { params, update, clear };
}

// Lo escrito también sugiere filtros: al elegir uno se aplica y la búsqueda de texto se vacía.
const suggestionParams = { 'Tipo de bien': 'tipo', Estado: 'estado', Ubicación: 'ubicacion', Responsable: 'responsable' } as const;

/** Búsqueda del inventario; vive en la fila de pestañas y escribe `q` en la URL 250 ms después de la última tecla. Sugiere tipos, estados, ubicaciones y responsables. */
export function InventorySearch() {
  const { params, update } = useInventoryParams(), q = params.get('q') ?? '';
  const [text, setText] = useState(q), needle = plain(text.trim());
  const summary = useAssetSummary().data;
  const people = useQuery({ queryKey: ['assets', 'people', 'all'], queryFn: ({ signal }) => listPeople({}, signal), enabled: !!needle });
  useEffect(() => { setText(current => current.trim() === q ? current : q); }, [q]);
  // El temporizador lee la URL más reciente: si no, pisaría con la anterior el filtro que se acaba de elegir de las sugerencias.
  const latest = useRef({ q, update });
  latest.current = { q, update };
  useEffect(() => {
    const value = text.trim();
    if (value === q) return;
    const timer = window.setTimeout(() => { if (value !== latest.current.q) latest.current.update({ q: value || undefined }); }, 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  const options = useMemo<ComboOption[]>(() => {
    if (!needle) return [];
    const pick = (group: keyof typeof suggestionParams, items: ComboOption[]) => items.filter(item => plain(`${item.value} ${item.label ?? ''}`).includes(needle)).slice(0, 4).map(item => ({ ...item, group }));
    return [
      ...pick('Tipo de bien', assetKinds.map(value => ({ id: value, value: kinds[value].label }))),
      ...pick('Estado', statusPills.flatMap(pill => pill.value ? [{ id: pill.value, value: pill.label }] : [])),
      ...pick('Ubicación', (summary?.locations ?? []).map(value => ({ id: value, value }))),
      ...pick('Responsable', (people.data ?? []).map(person => ({ id: person.id, value: person.name, label: person.unit ?? undefined }))),
    ];
  }, [needle, summary, people.data]);
  return <label className="assets-search" role="search"><span className="assets-sr">Buscar bienes</span><MagnifyingGlassIcon size={16} aria-hidden="true" />
    <Combobox className="cenit-input" type="search" value={text} onValueChange={setText} options={options} filter={false} limit={12} menuClassName="assets-suggest"
      placeholder="Buscar por código, serie, persona o lugar" title="Código, N° de inventario, serie, descripción, marca, responsable o ubicación"
      onPick={option => { const param = suggestionParams[option.group as keyof typeof suggestionParams]; if (param && option.id) { update({ [param]: option.id, q: undefined }); setText(''); } }} /></label>;
}

// Niveles de «Por página» guardados en la URL; en cuadrícula se redondean a filas completas sin pasar el máximo del API (100).
const levels = [20, 50, 100];
const fitRows = (value: number, columns: number) => columns * Math.max(1, Math.min(Math.ceil(value / columns), Math.floor(100 / columns)));
const cardMin = 232, cardGap = 14;
/** Columnas de la cuadrícula `repeat(auto-fill, minmax(232px, 1fr))` según el ancho disponible; se recalcula al cambiar el tamaño de la ventana. */
function useGridColumns(target: RefObject<HTMLDivElement | null>) {
  const [columns, setColumns] = useState<number>();
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element), width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (width > 0) setColumns(Math.max(1, Math.floor((width + cardGap) / (cardMin + cardGap))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);
  return columns;
}

const statusPills: { value?: AssetStatus; label: string; count: (summary: AssetSummary) => number }[] = [
  { label: 'Todos', count: summary => summary.total },
  { value: 'asignado', label: 'Asignados', count: summary => summary.assigned },
  { value: 'prestamo', label: 'En préstamo', count: summary => summary.onLoan - summary.overdue },
  { value: 'vencido', label: 'Vencidos', count: summary => summary.overdue },
  { value: 'revisar', label: 'Por revisar', count: summary => summary.review },
  { value: 'sin_responsable', label: 'Sin responsable', count: summary => summary.unassigned },
];

const assetRowId = (id: string) => `asset-row-${id}`;

// Inventario: estados arriba, panel lateral con los tipos de bien, y cuadrícula (o lista) que se desplaza sola.
// La ficha de un bien se abre como panel lateral sobre el inventario (/bienes/:id).
export function Inventory() {
  const { params, update, clear } = useInventoryParams(), navigate = useNavigate();
  const sheet = useAssetSheet(assetsBase, assetRowId, 'assets-kinds-title');
  const summary = useAssetSummary().data;
  const kind = assetKinds.includes(params.get('tipo') as AssetKind) ? params.get('tipo') as AssetKind : undefined;
  const status = assetStatuses.includes(params.get('estado') as AssetStatus) ? params.get('estado') as AssetStatus : undefined;
  const location = params.get('ubicacion') ?? undefined, custodianId = params.get('responsable') ?? undefined, q = params.get('q') ?? '';
  const view = params.get('vista') === 'lista' ? 'lista' : 'cuadricula';
  const page = Math.max(1, Number(params.get('pagina')) || 1), level = levels.includes(Number(params.get('porPagina'))) ? Number(params.get('porPagina')) : 20;
  // En cuadrícula, cada página llena filas completas: la cantidad se ajusta a las columnas que caben (20 con 4 o 5 columnas, 21 con 3, 24 con 6).
  const scroll = useRef<HTMLDivElement>(null), columns = useGridColumns(scroll);
  const grid = view === 'cuadricula', sizes = grid && columns ? levels.map(value => fitRows(value, columns)) : levels;
  const pageSize = sizes[levels.indexOf(level)] ?? level;
  const filters = { q: q || undefined, kind, status, location, custodianId, page, pageSize };
  const query = useQuery({ queryKey: ['assets', 'list', filters], queryFn: ({ signal }) => listAssets(filters, signal), placeholderData: keepPreviousData, enabled: !grid || !!columns });
  const custodian = useQuery({ queryKey: ['assets', 'people', 'all'], queryFn: ({ signal }) => listPeople({}, signal), enabled: !!custodianId });
  const custodianName = custodian.data?.find(person => person.id === custodianId)?.name;
  const data = query.data, filtered = !!(q || kind || status || location || custodianId);
  function open(event: MouseEvent<HTMLElement>, id: string) {
    if (event.button || event.metaKey || event.ctrlKey || (event.target as HTMLElement).closest('a, button') || window.getSelection()?.toString()) return;
    navigate(sheet.detail(id));
  }
  const listColumns: DataColumn<AssetListItem>[] = [
    { key: 'asset', header: 'Bien', lead: true, track: 'minmax(0, 1.5fr)', rowHeader: true, cell: asset => <span className="data-person" title={[asset.description, brandLine(asset), asset.serialNumber && `N° de serie ${asset.serialNumber}`].filter(Boolean).join('\n')}>
      <AssetTile description={asset.description} kind={asset.kind} late={asset.status === 'vencido'} />
      <TwoLines main={`${asset.description}${asset.quantity > 1 ? ` (× ${asset.quantity})` : ''}`}
        sub={<><Link id={assetRowId(asset.id)} to={sheet.detail(asset.id)}>{asset.code}</Link>{brandLine(asset) && ` · ${brandLine(asset)}`}{asset.serialNumber && ` · Serie ${asset.serialNumber}`}</>} /></span> },
    { key: 'holder', header: 'Responsable', cell: asset => asset.custodian ? <TwoLines
      main={<span className="data-reason">{!asset.custodian.active && <WarningIcon size={14} className="data-warn" aria-label="Ya no pertenece a la institución" />}{asset.custodian.name}</span>}
      sub={asset.loan ? `Prestado a ${asset.loan.borrowerName}` : asset.custodian.active ? asset.custodian.unit ?? 'Sin unidad' : 'Ya no pertenece'} title={[asset.custodian.name, asset.custodian.unit].filter(Boolean).join(' · ')} />
      : <TwoLines main={<span className="data-muted data-reason">Sin responsable</span>} sub={asset.loan && `Prestado a ${asset.loan.borrowerName}`} /> },
    { key: 'place', header: 'Ubicación', track: 'minmax(0, .9fr)', optional: true, cell: asset => <TwoLines main={<span className="data-reason">{asset.location}</span>} title={asset.location} /> },
    { key: 'status', header: 'Estado', track: 'var(--data-pill)', align: 'center', cell: asset => asset.status === 'asignado' || asset.status === 'sin_responsable' ? <span className="data-list__sr">{statuses[asset.status].label}</span>
      : asset.status === 'vencido' && asset.loan?.dueOn ? <StatePill tone="late" label={daysFromToday(asset.loan.dueOn) === -1 ? '1 día' : `${-daysFromToday(asset.loan.dueOn)} días`} />
      : <StatePill tone={asset.status === 'prestamo' ? 'info' : asset.status === 'revisar' ? 'warn' : 'late'} label={statuses[asset.status].label} /> },
    { key: 'open', header: 'Abrir', headerHidden: true, track: 'var(--data-action)', align: 'center', cell: () => <CaretRightIcon size={16} className="data-muted" aria-hidden="true" /> },
  ];
  // Los préstamos vencidos vienen primero desde el servidor y van en su propia sección.
  const sectionsOf = (list: AssetListItem[]) => groupRows(list, asset => asset.status === 'vencido' ? 'late' : 'rest', () => '').map((section, _, all) => {
    const late = groupName(section.key) === 'late';
    return { ...section, title: late ? 'Préstamo vencido' : all.length > 1 ? 'El resto del inventario' : undefined, aside: late && !filtered ? summary?.overdue : undefined };
  });
  return <>
    <div className="assets-filters">
      <div className="assets-pills" role="group" aria-label="Filtrar por estado">
        {statusPills.map(pill => <button key={pill.label} type="button" aria-pressed={status === pill.value} onClick={() => update({ estado: pill.value })}>
          {pill.value === 'vencido' && <i className="assets-pills__dot" aria-hidden="true" />}{pill.label}
          {summary ? <b className="assets-num">{pill.count(summary)}</b> : <Skeleton width="1.2rem" height="1em" />}
        </button>)}
      </div>
      <div className="assets-filters__end">
        <div className="assets-place"><MapPinIcon size={16} aria-hidden="true" />
          <Select className="cenit-button assets-place__trigger" menuClassName="assets-place__menu" label="Ubicación" placeholder="Ubicación" value={location ?? ''} onValueChange={value => update({ ubicacion: value || undefined })}
            options={[{ value: '', label: 'Todas las ubicaciones' }, ...(location && !summary?.locations.includes(location) ? [location] : []).concat(summary?.locations ?? []).map(value => ({ value, label: value }))]} /></div>
        <div className="assets-view" role="group" aria-label="Vista">
          <button type="button" aria-label="Lista" title="Lista" aria-pressed={view === 'lista'} onClick={() => update({ vista: 'lista', pagina: params.get('pagina') ?? undefined })}><RowsIcon size={16} aria-hidden="true" /></button>
          <button type="button" aria-label="Cuadrícula" title="Cuadrícula" aria-pressed={view === 'cuadricula'} onClick={() => update({ vista: undefined, pagina: params.get('pagina') ?? undefined })}><SquaresFourIcon size={16} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
    <div className="assets-body">
      <aside className="assets-rail" aria-label="Tipos de bien">
        <nav className="assets-kindlist" aria-labelledby="assets-kinds-title">
          <h2 id="assets-kinds-title">Tipo de bien</h2>
          <button type="button" aria-pressed={!kind} onClick={() => update({ tipo: undefined })}><span><SquaresFourIcon size={16} aria-hidden="true" />Todos los tipos</span><b className="assets-num">{summary?.total}</b></button>
          {assetKinds.map(value => { const Icon = kinds[value].icon, count = summary?.kinds.find(row => row.kind === value)?.count;
            return <button key={value} type="button" aria-pressed={kind === value} onClick={() => update({ tipo: value })}><span><Icon size={16} aria-hidden="true" />{kinds[value].label}</span><b className="assets-num">{count}</b></button>; })}
        </nav>
      </aside>
      <section className="assets-results" aria-label="Bienes">
        {filtered && <FilterChips className="assets-chips" onClear={clear} onRemove={key => update({ [key]: undefined })}
          filters={[...(custodianId ? [{ key: 'responsable', label: `Responsable: ${custodianName ?? '…'}`, removeLabel: 'Quitar filtro de responsable' }] : []),
            ...(location ? [{ key: 'ubicacion', label: location, removeLabel: 'Quitar filtro de ubicación' }] : [])]} />}
        {query.isFetching && !query.isPending && <LoadingLabel>Actualizando resultados…</LoadingLabel>}
        <div className="assets-scroll" ref={scroll} aria-busy={query.isFetching}>
          <LoadState query={query} label="el inventario" columns={[2, 1.5, 1.5, 1, .15]} />
          {data && !query.isError && (!data.data.length ? <div className="cenit-empty cenit-empty--bordered">
            <span className="cenit-empty__icon">{filtered ? <MagnifyingGlassIcon size={26} aria-hidden="true" /> : <PackageIcon size={26} aria-hidden="true" />}</span>
            <h3>{filtered ? 'No encontramos bienes con estos filtros' : 'Aún no hay bienes registrados'}</h3>
            <p>{filtered ? 'Prueba con otra palabra: serie, marca, ubicación o el nombre del responsable.' : 'Registra el primer bien para empezar su trazabilidad.'}</p>
            {filtered ? <button type="button" className="cenit-button" onClick={clear}>Quitar filtros</button>
              : <Link className="cenit-button cenit-button--primary" to="/administracion/bienes/nuevo">Registrar bien</Link>}
          </div> : view === 'cuadricula' ? <ul className="assets-cards" aria-label="Inventario de bienes">
            {data.data.map(asset => <li key={asset.id}><AssetCard asset={asset} to={sheet.detail(asset.id)} selected={asset.id === sheet.selectedId} /></li>)}
          </ul> : <DataList label="Inventario de bienes" columns={listColumns} sections={sectionsOf(data.data)} rowKey={asset => asset.id} selectedKey={sheet.selectedId ?? null} onRowClick={(event, asset) => open(event, asset.id)} />)}
        </div>
        {data && !query.isError && data.data.length > 0 && <PurchasePagination title="Inventario" page={page} pageSize={pageSize} total={data.pagination.total} updating={query.isFetching}
          setPage={value => update({ pagina: String(value) })} sizes={sizes}
          setPageSize={value => update({ porPagina: String(levels[sizes.indexOf(value)] ?? 20) })} />}
      </section>
    </div>
    {sheet.selectedId && <AssetSheet id={sheet.selectedId} neighbours={data?.data.map(asset => asset.id) ?? []} onNavigate={sheet.show} onClose={sheet.close} />}
  </>;
}

/** Tarjeta de un bien. Los vencidos van primero (lo ordena el servidor) y se marcan en rojo con los días de atraso. */
function AssetCard({ asset, to, selected }: { asset: AssetListItem; to: string; selected: boolean }) {
  const late = asset.status === 'vencido';
  return <Link id={assetRowId(asset.id)} className={`assets-card-item${late ? ' assets-card-item--late' : ''}`} to={to} aria-current={selected ? 'true' : undefined}>
    <span className="assets-card-item__top">
      <AssetTile description={asset.description} kind={asset.kind} size="lg" late={late} />
      {late && asset.loan?.dueOn ? <span className="assets-chip assets-chip--overdue">{relativeDue(asset.loan.dueOn)}</span> : <StatusChip status={asset.status} />}
    </span>
    <span className="assets-card-item__name">{asset.description}{asset.quantity > 1 && ` (× ${asset.quantity})`}</span>
    <span className="assets-sub"><span className="assets-num">{asset.code}</span> · {kinds[asset.kind].short}</span>
    <span className="assets-card-item__meta">
      <span className={asset.custodian && !asset.custodian.active ? 'assets-card-item__gone' : undefined} title={asset.custodian && !asset.custodian.active ? 'Ya no pertenece a la institución' : undefined}>
        {asset.custodian && !asset.custodian.active ? <WarningIcon size={14} aria-hidden="true" /> : <UserIcon size={14} aria-hidden="true" />}
        <span className="assets-clip">{asset.loan ? `Prestado a ${asset.loan.borrowerName}` : asset.custodian?.name ?? 'Sin responsable'}</span></span>
      <span title={asset.location}><MapPinIcon size={14} aria-hidden="true" /><span className="assets-clip">{asset.location}</span></span>
    </span>
  </Link>;
}

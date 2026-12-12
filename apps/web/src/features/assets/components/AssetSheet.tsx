import { useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ArrowUUpLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowUUpLeft';
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import type { AssetDetail as Detail, AssetEvent } from '@cenit/contracts/assets';
import { documentPath, getAsset } from '../api/assets.js';
import { kinds, relativeDue, daysFromToday, sheetTones, statuses } from '../model/labels.js';
import { Avatar, PdfButton, StatusChip, useAssetSummary } from './AssetsUi.js';
import { RelocateButton, ReturnLoanButton } from './Movements.js';
import { LoanTerm, SheetBodyLoading, SheetError, SheetFooterLoading, SheetHighlight, SheetIdentity, SheetStatusRow } from './SheetParts.js';
import { SheetCard, SheetFact, SideSheet } from '../../../shared/components/SideSheet.js';
import { displayDate } from '../../../shared/lib/dates.js';

const yesNo = (value: boolean) => value ? 'Sí' : 'No';
export function assetFacts(asset: Detail): [string, string | null, boolean?][] {
  const common: [string, string | null, boolean?][] = [['Cantidad', String(asset.quantity)], ['N° de inventario', asset.inventoryNumber]];
  const specific: [string, string | null][] = asset.kind === 'mueble' ? [['Tipo', asset.furnitureType], ['Material', asset.material], ['Medidas', asset.dimensions], ['Adosado al piso o la pared', yesNo(asset.wallMounted)]]
    : asset.kind === 'construccion' ? [['Medidas', asset.area], ['Materiales', asset.material]]
      : [['Marca', asset.brand], ['Modelo', asset.model], ['N° de serie', asset.serialNumber],
        ...(asset.kind === 'equipo_computacional' ? [['Equipo armado', yesNo(asset.assembled)] as [string, string]] : []),
        ...(['equipo', 'maquinaria', 'equipo_computacional'].includes(asset.kind) ? [['Parte de un sistema', yesNo(asset.systemPart)] as [string, string]] : [])];
  return [...specific, ...common, ['Registrado en Cenit', displayDate(asset.registeredOn)], ['Más datos', asset.notes, true]];
}
const eventIcon = { alta: PlusIcon, entrega: CheckIcon, prestamo: ArrowRightIcon, devolucion: ArrowUUpLeftIcon, ubicacion: MapPinIcon, edicion: PencilSimpleIcon };
function eventText(event: AssetEvent) {
  switch (event.kind) {
    case 'alta': return { title: 'Alta en Cenit', detail: [event.locationTo && `Registrado en ${event.locationTo}`, event.person ? `con ${event.person} como responsable` : 'sin responsable'].filter(Boolean).join(', ') };
    case 'entrega': return { title: `Entregado a ${event.person}`, detail: [event.document && `Entrega N° ${event.document.number}`, event.note, event.locationTo && `${event.locationFrom ?? 'Sin ubicación'} → ${event.locationTo}`].filter(Boolean).join(' · ') };
    case 'prestamo': return { title: `Prestado a ${event.person}`, detail: [event.document && `Préstamo N° ${event.document.number}`, event.locationTo, event.note].filter(Boolean).join(' · ') };
    case 'devolucion': return { title: `Devuelto por ${event.person}`, detail: [event.document && `Préstamo N° ${event.document.number}`, event.note].filter(Boolean).join(' · ') };
    case 'ubicacion': return { title: 'Cambió de ubicación', detail: [`${event.locationFrom} → ${event.locationTo}`, event.note].filter(Boolean).join(' · ') };
    default: return { title: 'Datos actualizados', detail: event.note ?? '' };
  }
}

/** Ficha de un bien, sobre el Inventario: situación actual, datos e historial de movimientos. */
export function AssetSheet({ id, neighbours, onNavigate, onClose }: { id: string; neighbours: string[]; onNavigate: (id: string) => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const from = (useLocation().state as { from?: { label: string } } | null)?.from;
  const query = useQuery({ queryKey: ['assets', 'detail', id], queryFn: ({ signal }) => getAsset(id, signal) });
  const locations = useAssetSummary().data?.locations ?? [];
  const asset = query.isError ? undefined : query.data;
  const state = query.isError ? 'error' : asset ? 'ready' : 'loading';
  const loan = asset?.loan, late = loan?.dueOn ? daysFromToday(loan.dueOn) < 0 : false;
  return <SideSheet id={id} state={state} titleId="asset-sheet-title" loadingLabel="Cargando la ficha del bien…" neighbours={neighbours} onNavigate={onNavigate} onClose={onClose}
    navigationLabels={{ group: 'Recorrer los bienes de esta página', previous: 'Bien anterior', next: 'Bien siguiente' }}
    eyebrow={asset && <>{asset.code}{asset.inventoryNumber ? ` · N° inventario ${asset.inventoryNumber}` : ''} · {kinds[asset.kind].label}</>}
    tone={asset && sheetTones[statuses[asset.status].tone]}
    header={<SheetIdentity state={state} titleId="asset-sheet-title" headingRef={heading} loadingTitle="Ficha del bien" title={asset?.description}
        subtitle={asset && [asset.kind === 'mueble' || asset.kind === 'construccion' ? null : [asset.brand, asset.model].filter(Boolean).join(' '), asset.quantity > 1 ? `× ${asset.quantity}` : null].filter(Boolean).join(' · ')} />}
    summary={<SheetStatusRow state={state}>{asset && <>
        <StatusChip status={asset.status} />
        {loan?.dueOn && <><SheetHighlight label="Vuelve el" value={displayDate(loan.dueOn)} /><LoanTerm loanedOn={loan.loanedOn} dueOn={loan.dueOn} /></>}
        <div className="purchase-sheet__actions">{loan ? <ReturnLoanButton loanId={loan.id} number={loan.number} loanedOn={loan.loanedOn} primary /> : <>
          <Link className="cenit-button" to={`/administracion/bienes/prestamos/nuevo?bien=${asset.id}`}>Prestar</Link>
          <Link className="cenit-button cenit-button--primary" to={`/administracion/bienes/entregas/nueva?bien=${asset.id}`}><HandArrowDownIcon size={16} aria-hidden="true" />Entregar a una persona</Link>
        </>}</div>
      </>}</SheetStatusRow>}
    footer={asset ? <>
      <PdfButton path={documentPath.alta(asset.id)} fileName={`alta-${asset.code}`}>Descargar formulario de alta</PdfButton>
      <Link className="cenit-button" to={`/administracion/bienes/${asset.id}/editar`}><PencilSimpleIcon size={16} aria-hidden="true" />Editar datos</Link>
    </> : <SheetFooterLoading />}>
    {from && <button type="button" className="cenit-button assets-back" onClick={onClose}><ArrowLeftIcon size={14} aria-hidden="true" />{from.label}</button>}
    {query.isError ? <SheetError error={query.error} onRetry={() => { void query.refetch(); }} /> : !asset ? <SheetBodyLoading /> : <>
      {loan && <div className={`assets-alert${late ? ' assets-alert--late' : ''}`} style={{ marginTop: 0 }}>
        <strong>{late ? `Devolución vencida · ${relativeDue(loan.dueOn).replace('Vencido ', '')}` : 'En préstamo'}</strong>
        <p>Prestado a {loan.borrowerName} desde el {displayDate(loan.loanedOn)}. {loan.dueOn ? `Devolución esperada el ${displayDate(loan.dueOn)}.` : 'Sin fecha de devolución.'}</p>
        <Link className="cenit-button" to={`/administracion/bienes/prestamos/${loan.id}`}>Ver préstamo {loan.number}</Link>
      </div>}
      {asset.custodian && !asset.custodian.active && <div className="assets-alert assets-alert--review" style={{ marginTop: 0 }}>
        <strong>Responsable sin vigencia</strong>
        <p>{asset.custodian.name} ya no pertenece a la institución{asset.custodian.inactiveSince ? ` desde el ${displayDate(asset.custodian.inactiveSince)}` : ''}. {loan ? 'Registra primero la devolución del préstamo y luego entrégalo a otra persona para actualizar su responsable.' : 'Entrega el bien a otra persona para actualizar su responsable.'}</p>
        {!loan && <Link className="cenit-button" to={`/administracion/bienes/entregas/nueva?desde=${asset.custodian.id}`}>Entregar sus bienes</Link>}
      </div>}
      <SheetCard title="Situación actual">
        <dl className="assets-now" style={{ margin: 0 }}>
          <dt>Responsable</dt>
          <dd>{asset.custodian ? <div className="assets-person"><Avatar name={asset.custodian.name} inactive={!asset.custodian.active} /><div><strong>{asset.custodian.name}</strong><span className="assets-sub">{[asset.custodian.position, asset.custodian.unit].filter(Boolean).join(' · ') || 'Sin cargo ni unidad'}</span></div></div> : <span className="assets-muted">Sin responsable</span>}</dd>
          <dt>Ubicación</dt>
          <dd className="assets-location"><span>{asset.location}</span><RelocateButton asset={asset} locations={locations} /></dd>
        </dl>
        <p className="purchase-sheet__hint purchase-sheet__hint--card">Para cambiar el responsable usa «Entregar a una persona»{loan ? ', después de registrar la devolución' : ''}. Para cambiar el lugar usa «Cambiar ubicación». Todo queda anotado en el historial del bien.</p>
      </SheetCard>
      <SheetCard title="Datos del bien">
        <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
          {assetFacts(asset).map(([label, value]) => <SheetFact key={label} label={label} value={value} empty="Sin información" />)}
          <SheetFact label="Compra asociada" value={asset.purchase ? <Link to={`/administracion/compras/${asset.purchase.id}`}>{asset.purchase.requestNumber}</Link> : null} empty="Sin compra asociada" detail={asset.purchase?.description} />
        </dl>
      </SheetCard>
      <SheetCard title="Historial del bien" aside={`${asset.events.length} ${asset.events.length === 1 ? 'movimiento' : 'movimientos'}`}>
        <ol className="assets-timeline">{asset.events.map(event => {
          const EventIcon = eventIcon[event.kind], text = eventText(event);
          return <li key={event.id}>
            <span className={`assets-dot assets-dot--${event.kind}`}><EventIcon size={15} aria-hidden="true" /></span>
            <div><strong>{text.title}</strong>{text.detail && <p>{text.detail}</p>}
              {event.document && <Link to={`/administracion/bienes/${event.document.type === 'delivery' ? 'entregas' : 'prestamos'}/${event.document.id}`}>{event.document.type === 'delivery' ? 'Ver entrega' : 'Ver préstamo'}</Link>}</div>
            <time dateTime={event.occurredOn} title={`Registrado por ${event.createdBy}`}>{displayDate(event.occurredOn)}</time>
          </li>;
        })}</ol>
      </SheetCard>
    </>}
  </SideSheet>;
}

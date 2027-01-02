import { rutasBienes, enlaceBienes } from '../model/routes.js';
import { useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { ArrowUUpLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowUUpLeft';
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin';
import { UserIcon } from '@phosphor-icons/react/dist/csr/User';
import { CurrencyDollarIcon } from '@phosphor-icons/react/dist/csr/CurrencyDollar';
import { ProhibitIcon } from '@phosphor-icons/react/dist/csr/Prohibit';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import type { AssetDetail as Detail, AssetEvent } from '@cenit/contracts/assets';
import { documentPath, getAsset } from '../api/assets.js';
import { kinds, sheetTones, statuses } from '../model/labels.js';
import { ConditionChip, conditionOf } from './ValueCondition.js';
import { amountLabel } from '../../compras/model/fields.js';
import { AssetTile, Avatar, PdfButton, StatusChip, useAssetFormOptions } from './AssetsUi.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { RelocateButton, ReturnLoanButton } from './Movements.js';
import { LoanDue, SheetBodyLoading, SheetError, SheetFooterLoading, SheetIdentity, SheetStatusRow } from './SheetParts.js';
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
const eventIcon = { alta: PlusIcon, entrega: CheckIcon, prestamo: ArrowRightIcon, devolucion: ArrowUUpLeftIcon, ubicacion: MapPinIcon, edicion: PencilSimpleIcon, anulacion: ProhibitIcon };
function eventText(event: AssetEvent) {
  switch (event.kind) {
    case 'alta': return { title: 'Alta en Cenit', detail: [event.locationTo && `Registrado en ${event.locationTo}`, event.person ? `con ${event.person} como responsable` : 'sin responsable'].filter(Boolean).join(', ') };
    case 'entrega': return { title: `Entregado a ${event.person}`, detail: [event.document && `Entrega N° ${event.document.number}`, event.note, event.locationTo && `${event.locationFrom ?? 'Sin ubicación'} → ${event.locationTo}`].filter(Boolean).join(' · ') };
    case 'prestamo': return { title: `Prestado a ${event.person}`, detail: [event.document && `Préstamo N° ${event.document.number}`, event.locationTo, event.note].filter(Boolean).join(' · ') };
    case 'devolucion': return { title: `Devuelto por ${event.person}`, detail: [event.document && `Préstamo N° ${event.document.number}`, event.note].filter(Boolean).join(' · ') };
    case 'ubicacion': return { title: 'Cambió de ubicación', detail: [`${event.locationFrom} → ${event.locationTo}`, event.note].filter(Boolean).join(' · ') };
    case 'anulacion': return { title: event.document?.type === 'loan' ? `Se anuló el préstamo a ${event.person}` : `Se anuló la entrega a ${event.person}`, detail: [event.document && `${event.document.type === 'loan' ? 'Préstamo' : 'Entrega'} N° ${event.document.number}`, event.note, event.locationTo && `${event.locationFrom} → ${event.locationTo}`].filter(Boolean).join(' · ') };
    default: return { title: 'Datos actualizados', detail: event.note ?? '' };
  }
}

/** Valor unitario y condición en una fila; la condición se distingue por color e ícono. */
function AssetValue({ asset }: { asset: Detail }) {
  const condition = asset.unitValue ? conditionOf(asset.unitValue, asset.uf) : null;
  return <ul className="assets-situation">
    <li className={`assets-value assets-value--${condition ?? 'empty'}`}>
      <span className="assets-situation__icon" aria-hidden="true"><CurrencyDollarIcon size={20} weight="duotone" /></span>
      <div><p>Valor unitario</p><strong className={asset.unitValue ? undefined : 'assets-muted'}>{asset.unitValue ? amountLabel(asset.unitValue) : 'Sin valor registrado'}</strong>
        {asset.unitValue && asset.quantity > 1 && <span>{asset.quantity} unidades: {amountLabel(String(BigInt(asset.unitValue) * BigInt(asset.quantity)))}</span>}</div>
      {condition && <ConditionChip condition={condition} />}
    </li>
  </ul>;
}

/** Ficha de un bien, sobre el Inventario: situación actual, datos e historial de movimientos. */
export function AssetSheet({ id, neighbours, onNavigate, onClose }: { id: string; neighbours: string[]; onNavigate: (id: string) => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const from = (useLocation().state as { from?: { label: string } } | null)?.from;
  const query = useQuery({ queryKey: ['assets', 'detail', id], queryFn: ({ signal }) => getAsset(id, signal) });
  const locations = useAssetFormOptions()?.locations ?? [];
  const asset = query.isError ? undefined : query.data;
  const state = query.isError ? 'error' : asset ? 'ready' : 'loading';
  const loan = asset?.loan;
  return <SideSheet id={id} state={state} titleId="asset-sheet-title" loadingLabel="Cargando la ficha del bien…" neighbours={neighbours} onNavigate={onNavigate} onClose={onClose}
    navigationLabels={{ group: 'Recorrer los bienes de esta página', previous: 'Bien anterior', next: 'Bien siguiente' }}
    eyebrow={asset && <>{asset.code}{asset.inventoryNumber ? ` · N° inventario ${asset.inventoryNumber}` : ''} · {kinds[asset.kind].label}</>}
    tone={asset && sheetTones[statuses[asset.status].tone]}
    header={<SheetIdentity state={state} titleId="asset-sheet-title" headingRef={heading} loadingTitle="Ficha del bien" title={asset?.description}
        icon={asset ? <AssetTile description={asset.description} kind={asset.kind} size="lg" late={asset.status === 'vencido'} /> : state === 'loading' ? <Skeleton width="52px" height="52px" /> : undefined}
        subtitle={asset && [asset.kind === 'mueble' || asset.kind === 'construccion' ? null : [asset.brand, asset.model].filter(Boolean).join(' '), asset.quantity > 1 ? `× ${asset.quantity}` : null].filter(Boolean).join(' · ')} />}
    summary={<SheetStatusRow state={state}>{asset && (loan ? <LoanDue dueOn={loan.dueOn} action={<ReturnLoanButton loanId={loan.id} number={loan.number} loanedOn={loan.loanedOn} primary />} /> : <>
        <StatusChip status={asset.status} />
        <div className="purchase-sheet__actions">
          <Link className="cenit-button" to={`${rutasBienes.nuevoPrestamo.path}?bien=${asset.id}`}>Prestar</Link>
          <Link className="cenit-button cenit-button--primary" to={`${rutasBienes.nuevaEntrega.path}?bien=${asset.id}`}><HandArrowDownIcon size={16} aria-hidden="true" />Entregar a una persona</Link>
        </div>
      </>)}</SheetStatusRow>}
    footer={asset ? <>
      <PdfButton path={documentPath.alta(asset.id)} fileName={`alta-${asset.code}`}>Descargar formulario de alta</PdfButton>
      <Link className="cenit-button" to={enlaceBienes('editarBien', asset.id)}><PencilSimpleIcon size={16} aria-hidden="true" />Editar datos</Link>
    </> : <SheetFooterLoading />}>
    {from && <button type="button" className="cenit-button assets-back" onClick={onClose}><ArrowLeftIcon size={14} aria-hidden="true" />{from.label}</button>}
    {query.isError ? <SheetError error={query.error} onRetry={() => { void query.refetch(); }} /> : !asset ? <SheetBodyLoading /> : <>
      {asset.custodian && !asset.custodian.active && <div className="assets-alert assets-alert--review" style={{ marginTop: 0 }}>
        <strong>Responsable sin vigencia</strong>
        <p>{asset.custodian.name} ya no pertenece a la institución{asset.custodian.inactiveSince ? ` desde el ${displayDate(asset.custodian.inactiveSince)}` : ''}. {loan ? 'Registra primero la devolución del préstamo y luego entrégalo a otra persona para actualizar su responsable.' : 'Entrega el bien a otra persona para actualizar su responsable.'}</p>
        {!loan && <Link className="cenit-button" to={`${rutasBienes.nuevaEntrega.path}?desde=${asset.custodian.id}`}>Entregar sus bienes</Link>}
      </div>}
      <SheetCard title="Situación actual">
        <ul className="assets-situation">
          {loan && <li>
            <Avatar name={loan.borrowerName} />
            <div><p>Prestado a</p><strong>{loan.borrowerName}</strong><span>Desde el {displayDate(loan.loanedOn)}</span></div>
            <Link className="cenit-button" to={enlaceBienes('fichaPrestamo', loan.id)}>Ver préstamo {loan.number}<ArrowRightIcon size={14} aria-hidden="true" /></Link>
          </li>}
          <li>
            {asset.custodian ? <Avatar name={asset.custodian.name} inactive={!asset.custodian.active} /> : <span className="assets-situation__icon" aria-hidden="true"><UserIcon size={20} weight="duotone" /></span>}
            <div><p>Responsable</p><strong className={asset.custodian ? undefined : 'assets-muted'}>{asset.custodian?.name ?? 'Sin responsable'}</strong>
              <span>{asset.custodian ? [asset.custodian.position, asset.custodian.unit].filter(Boolean).join(' · ') || 'Sin cargo ni unidad' : loan ? 'El préstamo no asigna responsable' : 'Se asigna al entregar el bien'}</span></div>
          </li>
          <li>
            <span className="assets-situation__icon" aria-hidden="true"><MapPinIcon size={20} weight="duotone" /></span>
            <div><p>Ubicación</p><strong>{asset.location}</strong></div>
            <RelocateButton asset={asset} locations={locations} />
          </li>
        </ul>
      </SheetCard>
      <SheetCard title="Valor del bien"><AssetValue asset={asset} /></SheetCard>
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
              {event.document && <Link to={enlaceBienes(event.document.type === 'delivery' ? 'fichaEntrega' : 'fichaPrestamo', event.document.id)}>{event.document.type === 'delivery' ? 'Ver entrega' : 'Ver préstamo'}</Link>}</div>
            <time dateTime={event.occurredOn}>{displayDate(event.occurredOn)}</time>
          </li>;
        })}</ol>
      </SheetCard>
    </>}
  </SideSheet>;
}

import { useRef } from 'react';
import { useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { documentPath, getDelivery } from '../api/assets.js';
import { PdfButton } from './AssetsUi.js';
import { PersonCard } from './Pickers.js';
import { ItemsTable } from './Documents.js';
import { AssetPeek, useAssetPeek } from './AssetPeek.js';
import { enlaceBienes } from '../model/routes.js';
import { AnnulButton } from './Movements.js';
import { SheetBodyLoading, SheetError, SheetFooterLoading, SheetHighlight, SheetIdentity, SheetStatusRow } from './SheetParts.js';
import { SheetCard, SheetFact, SideSheet } from '../../../shared/components/SideSheet.js';
import { displayDate, displayInstantDate } from '../../../shared/lib/dates.js';

/** Ficha de una entrega, sobre el listado de Entregas. */
export function DeliverySheet({ id, neighbours, onNavigate, onClose }: { id: string; neighbours: string[]; onNavigate: (id: string) => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const peek = useAssetPeek(id), { search } = useLocation();
  const query = useQuery({ queryKey: ['assets', 'delivery', id], queryFn: ({ signal }) => getDelivery(id, signal) });
  const delivery = query.isError ? undefined : query.data;
  const state = query.isError ? 'error' : delivery ? 'ready' : 'loading';
  const count = delivery?.items.length ?? 0;
  return <SideSheet id={id} state={state} titleId="delivery-sheet-title" loadingLabel="Cargando la entrega…" neighbours={neighbours} onNavigate={onNavigate} onClose={onClose} onAsideClose={peek.close}
    aside={peek.assetId && delivery && <AssetPeek id={peek.assetId} label="Bien entregado" backTo={`${enlaceBienes('fichaEntrega', delivery.id)}${search}`} backLabel={`Volver a la entrega ${delivery.number}`} closing={peek.closing} onClose={peek.close} onExited={peek.exited} />}
    navigationLabels={{ group: 'Recorrer las entregas de esta página', previous: 'Entrega anterior', next: 'Entrega siguiente' }}
    eyebrow={delivery && <>Entrega N° {delivery.number} · Fecha {displayDate(delivery.deliveredOn)}</>}
    header={<SheetIdentity state={state} titleId="delivery-sheet-title" headingRef={heading} loadingTitle="Ficha de entrega" label="Recibe"
      title={delivery?.receiver.name} subtitle={[delivery?.receiver.position, delivery?.receiver.unit].filter(Boolean).join(' · ') || 'Sin cargo ni unidad'} />}
    summary={<SheetStatusRow state={state}>{delivery && <>
      <SheetHighlight label="Entregados" value={`${count} ${count === 1 ? 'bien' : 'bienes'}`} />
      <SheetHighlight label={delivery.annulment ? 'Estado' : 'Fecha de entrega'} value={delivery.annulment ? 'Anulada' : displayDate(delivery.deliveredOn)} />
    </>}</SheetStatusRow>}
    footer={delivery?.annulment ? <span className="purchase-sheet__hint">Esta entrega está anulada: su acta ya no se descarga.</span> : delivery ? <>
      <AnnulButton type="delivery" id={delivery.id} number={delivery.number} />
      <PdfButton primary path={documentPath.delivery(delivery.id)} fileName={`entrega-${delivery.number.replace('/', '-')}`}>Descargar acta para firmar</PdfButton>
    </> : <SheetFooterLoading />}>
    {query.isError ? <SheetError error={query.error} onRetry={() => { void query.refetch(); }} /> : !delivery ? <SheetBodyLoading /> : <>
      <SheetCard title="Bienes entregados"><ItemsTable items={delivery.items.map(item => ({ key: item.assetId, ...item }))} peeked={peek.expanded} onPeek={peek.toggle} /></SheetCard>
      <SheetCard title="Detalle">
        <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
          {delivery.annulment && <SheetFact label="Anulada el" value={displayInstantDate(delivery.annulment.at)} detail={`por ${delivery.annulment.by}`} />}
          {delivery.annulment && <SheetFact label="Motivo de la anulación" value={delivery.annulment.reason} />}
          <SheetFact label="Motivo" value={delivery.reason} />
          <SheetFact label="Nueva ubicación" value={delivery.destination} empty="Conservaron su ubicación" />
          <SheetFact label="Entrega" value={delivery.giverName} detail={[delivery.giverPosition, delivery.giverUnit].filter(Boolean).join(' · ')} />
          <SheetFact label="Registrada en Cenit" value={displayInstantDate(delivery.createdAt)} detail={`por ${delivery.createdBy}`} />
          {delivery.notes && <SheetFact label="Observaciones" value={delivery.notes} />}
        </dl>
      </SheetCard>
      <SheetCard title="Recibe conforme"><PersonCard person={delivery.receiver} /></SheetCard>
    </>}
  </SideSheet>;
}

import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { getAsset } from '../api/assets.js';
import { kinds, sheetTones, statuses } from '../model/labels.js';
import { rutaBaseBienes } from '../model/routes.js';
import { AssetTile, Avatar, StatusChip } from './AssetsUi.js';
import { assetFacts } from './AssetSheet.js';
import { ConditionChip, conditionOf } from './ValueCondition.js';
import { amountLabel } from '../../compras/model/fields.js';
import { SheetError } from './SheetParts.js';
import { SheetFact, type SheetTone } from '../../../shared/components/SideSheet.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { SidePeek, usePeek } from '../../../shared/components/SidePeek.js';

/** Cuánto se ve el marcador de carga al pasar de un bien a otro, para que el cambio se note sin saltos. */
const switchMs = 220;

/** Qué bien se está mirando desde una ficha; se olvida al pasar a otra y el foco vuelve a donde se abrió. */
export function useAssetPeek(sheetId: string) {
  const peek = usePeek(sheetId);
  return { ...peek, assetId: peek.id };
}

/**
 * Tarjeta flotante con lo esencial de un bien, junto a la ficha de un préstamo o una entrega, para mirarlo sin salir de ella.
 */
export function AssetPeek({ id, label, backTo, backLabel, closing, onClose, onExited }: {
  id: string; label: string; backTo: string; backLabel: string; closing: boolean; onClose: () => void; onExited: () => void;
}) {
  const tone = useRef<SheetTone>('neutral');
  const [shownId, setShownId] = useState(id);
  // Al abrirse sólo se mueve la tarjeta, como la ficha; el fundido del contenido y el alto son para el cambio de bien.
  const firstId = useRef(id), switched = useRef(false);
  if (id !== firstId.current) switched.current = true;
  const fade = switched.current ? 'cenit-swap' : undefined, waiting = switched.current ? undefined : 'purchase-sheet__placeholder';
  const query = useQuery({ queryKey: ['assets', 'detail', id], queryFn: ({ signal }) => getAsset(id, signal) });
  const switching = shownId !== id;
  const asset = switching || query.isError ? undefined : query.data;
  const failed = !switching && query.isError;
  if (asset) tone.current = sheetTones[statuses[asset.status].tone] ?? 'neutral';
  useEffect(() => {
    if (shownId === id) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShownId(id), still ? 0 : switchMs);
    return () => window.clearTimeout(timer);
  }, [id, shownId]);
  const contentKey = asset ? asset.id : 'loading';
  const model = asset && ([asset.brand, asset.model].filter(Boolean).join(' ') || asset.furnitureType || asset.material);
  return <SidePeek tone={tone.current} titleId="asset-peek-title" busy={!failed && !asset} closing={closing} closeLabel="Cerrar el bien" focusKey={id} contentKey={contentKey}
    smooth={switched.current} onClose={onClose} onExited={onExited}
    eyebrow={asset ? `${asset.code} · ${kinds[asset.kind].label}` : <Skeleton width="10rem" />}
    header={<div key={contentKey} className={`side-peek__identity ${asset ? fade ?? '' : waiting ?? fade}`}>
      {asset ? <AssetTile description={asset.description} kind={asset.kind} size="lg" late={asset.status === 'vencido'} /> : !failed && <Skeleton width="52px" height="52px" />}
      <div>
        <p>{label}</p>
        <h3 id="asset-peek-title">{asset?.description ?? (failed ? 'No pudimos cargar el bien' : <><span className="purchase-sr-only">Cargando el bien…</span><Skeleton width="11rem" height="23px" /></>)}</h3>
        {asset ? model && <span>{model}</span> : !failed && <Skeleton width="8rem" />}
      </div>
    </div>}
    summary={<div key={contentKey} className={asset ? fade : waiting ?? fade}>{asset ? <>
      <span className="assets-situation__icon" aria-hidden="true"><MapPinIcon size={20} weight="duotone" /></span>
      <div><p>Ubicación</p><strong>{asset.location ?? 'Sin información'}</strong><StatusChip status={asset.status} /></div>
    </> : !failed && <><Skeleton width="40px" height="40px" /><div><Skeleton width="4rem" /><Skeleton width="8rem" height="18px" /></div></>}</div>}
    footer={<Link className="cenit-button" to={`${rutaBaseBienes}/${id}`} state={{ from: { to: backTo, label: backLabel } }}>Abrir ficha completa<ArrowRightIcon size={14} aria-hidden="true" /></Link>}>
    <div key={contentKey} className={asset ? fade : waiting ?? fade}>
      {failed ? <SheetError error={query.error} onRetry={() => { void query.refetch(); }} /> : !asset ? <>
        <div className="assets-peek__person"><Skeleton width="40px" height="40px" /><div><Skeleton width="5rem" /><Skeleton width="10rem" height="18px" /></div></div>
        <div className="assets-peek__rows">{[0, 1, 2, 3, 4].map(row => <div key={row}><Skeleton width="6rem" /><Skeleton width="8rem" /></div>)}</div>
      </> : <>
        <div className="assets-peek__person">
          {asset.custodian ? <Avatar name={asset.custodian.name} inactive={!asset.custodian.active} /> : <span className="assets-avatar" aria-hidden="true">—</span>}
          <div><p>Responsable</p><strong className={asset.custodian ? undefined : 'purchase-sheet__empty'}>{asset.custodian?.name ?? 'Sin responsable'}</strong>
            {asset.custodian && <span>{asset.custodian.unit ?? 'Sin unidad'}</span>}</div>
        </div>
        <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
          {asset.unitValue && <SheetFact label="Valor unitario" value={amountLabel(asset.unitValue)} detail={<ConditionChip condition={conditionOf(asset.unitValue, asset.uf)} />} />}
          {assetFacts(asset).map(([label, value]) => value !== null && <SheetFact key={label} label={label} value={value} />)}
        </dl>
      </>}
    </div>
  </SidePeek>;
}

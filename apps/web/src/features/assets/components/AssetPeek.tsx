import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { getAsset } from '../api/assets.js';
import { kinds, sheetTones, statuses } from '../model/labels.js';
import { assetsBase } from '../model/routes.js';
import { AssetTile, Avatar, StatusChip } from './AssetsUi.js';
import { assetFacts } from './AssetSheet.js';
import { SheetError } from './SheetParts.js';
import { SheetFact, type SheetTone } from '../../../shared/components/SideSheet.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';

/** Cuánto se ve el marcador de carga al pasar de un bien a otro, para que el cambio se note sin saltos. */
const switchMs = 220;

/** Qué bien se está mirando desde una ficha; se olvida al pasar a otra y el foco vuelve a donde se abrió. */
export function useAssetPeek(sheetId: string) {
  const [open, setOpen] = useState<{ id: string; closing: boolean } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => setOpen(null), [sheetId]);
  const close = () => { setOpen(current => current && { ...current, closing: true }); trigger.current?.focus(); };
  return {
    assetId: open?.id ?? null,
    expanded: open && !open.closing ? open.id : null,
    closing: open?.closing ?? false,
    close,
    /** La tarjeta terminó de salir. */
    exited: () => setOpen(current => current?.closing ? null : current),
    toggle: (id: string, element: HTMLElement) => {
      trigger.current = element;
      setOpen(current => ({ id, closing: current?.id === id && !current.closing }));
    },
  };
}

/** Alto de la franja de la ficha: la de la tarjeta parte pareja y crece si su texto lo pide. */
function useSheetBand(card: React.RefObject<HTMLElement | null>) {
  const [band, setBand] = useState<number>();
  useLayoutEffect(() => {
    const header = card.current!.closest('dialog')!.querySelector<HTMLElement>('.purchase-sheet__header')!;
    const measure = () => setBand(header.offsetHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    return () => observer.disconnect();
  }, [card]);
  return band;
}

/** La tarjeta mide lo que ocupa su texto; al cambiar de bien, el alto se desliza en vez de saltar. */
function useSmoothHeight(card: React.RefObject<HTMLElement | null>, contentKey: string, enabled: boolean) {
  const height = useRef(0), shownKey = useRef(contentKey);
  useLayoutEffect(() => {
    const element = card.current!, previous = height.current;
    height.current = element.offsetHeight;
    if (shownKey.current === contentKey) return;
    shownKey.current = contentKey;
    if (enabled && previous && previous !== height.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.animate([{ height: `${previous}px` }, { height: `${height.current}px` }], { duration: 220, easing: 'ease-out' });
    }
  });
}

/**
 * Tarjeta flotante con lo esencial de un bien, junto a la ficha de un préstamo o una entrega, para mirarlo sin salir de ella.
 * Va dentro del diálogo de esa ficha y en la capa superior (`popover`), así se puede usar sin que el diálogo la recorte.
 * Repite el marco de la ficha (franja, tarjeta cruzada, cuerpo y pie).
 */
export function AssetPeek({ id, label, backTo, backLabel, closing, onClose, onExited }: {
  id: string; label: string; backTo: string; backLabel: string; closing: boolean; onClose: () => void; onExited: () => void;
}) {
  const card = useRef<HTMLElement>(null), dismiss = useRef<HTMLButtonElement>(null), tone = useRef<SheetTone>('neutral');
  const band = useSheetBand(card);
  const [shownId, setShownId] = useState(id);
  // Al abrirse sólo se mueve la tarjeta, como la ficha; el fundido del contenido y el alto son para el cambio de bien.
  const firstId = useRef(id), switched = useRef(false);
  if (id !== firstId.current) switched.current = true;
  const fade = switched.current ? 'assets-peek__fade' : undefined, waiting = switched.current ? undefined : 'purchase-sheet__placeholder';
  const query = useQuery({ queryKey: ['assets', 'detail', id], queryFn: ({ signal }) => getAsset(id, signal) });
  const switching = shownId !== id;
  const asset = switching || query.isError ? undefined : query.data;
  const failed = !switching && query.isError;
  if (asset) tone.current = sheetTones[statuses[asset.status].tone] ?? 'neutral';
  useEffect(() => { card.current!.showPopover(); }, []);
  useEffect(() => { dismiss.current!.focus({ preventScroll: true }); }, [id]);
  useEffect(() => {
    if (shownId === id) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShownId(id), still ? 0 : switchMs);
    return () => window.clearTimeout(timer);
  }, [id, shownId]);
  useEffect(() => {
    if (!closing) return;
    let active = true;
    void Promise.allSettled(card.current!.getAnimations().map(animation => animation.finished)).then(() => { if (active) onExited(); });
    return () => { active = false; };
  }, [closing]);
  const contentKey = asset ? asset.id : 'loading';
  const model = asset && ([asset.brand, asset.model].filter(Boolean).join(' ') || asset.furnitureType || asset.material);
  useSmoothHeight(card, contentKey, switched.current);
  return <section ref={card} popover="manual" data-sheet-tone={tone.current} className={`assets-peek${closing ? ' assets-peek--closing' : ''}`} inert={closing} aria-labelledby="asset-peek-title" aria-busy={!failed && !asset}>
    <header className="assets-peek__header" style={{ minHeight: band }}>
      <div className="assets-peek__bar"><p>{asset ? `${asset.code} · ${kinds[asset.kind].label}` : <Skeleton width="10rem" />}</p>
        <button ref={dismiss} type="button" className="cenit-button cenit-button--icon cenit-button--quiet" aria-label="Cerrar el bien" onClick={onClose}><XIcon size={20} aria-hidden="true" /></button></div>
      <div key={contentKey} className={`assets-peek__identity ${asset ? fade ?? '' : waiting ?? fade}`}>
        {asset ? <AssetTile description={asset.description} kind={asset.kind} size="lg" late={asset.status === 'vencido'} /> : !failed && <Skeleton width="52px" height="52px" />}
        <div>
          <p>{label}</p>
          <h3 id="asset-peek-title">{asset?.description ?? (failed ? 'No pudimos cargar el bien' : <><span className="purchase-sr-only">Cargando el bien…</span><Skeleton width="11rem" height="23px" /></>)}</h3>
          {asset ? model && <span>{model}</span> : !failed && <Skeleton width="8rem" />}
        </div>
      </div>
    </header>
    <div className="assets-peek__summary">
      <div key={contentKey} className={asset ? fade : waiting ?? fade}>{asset ? <>
        <span className="assets-situation__icon" aria-hidden="true"><MapPinIcon size={20} weight="duotone" /></span>
        <div><p>Ubicación</p><strong>{asset.location ?? 'Sin información'}</strong><StatusChip status={asset.status} /></div>
      </> : !failed && <><Skeleton width="40px" height="40px" /><div><Skeleton width="4rem" /><Skeleton width="8rem" height="18px" /></div></>}</div>
    </div>
    <div className="assets-peek__body">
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
            {assetFacts(asset).map(([label, value]) => value !== null && <SheetFact key={label} label={label} value={value} />)}
          </dl>
        </>}
      </div>
    </div>
    <footer className="assets-peek__footer">
      <Link className="cenit-button" to={`${assetsBase}/${id}`} state={{ from: { to: backTo, label: backLabel } }}>Abrir ficha completa<ArrowRightIcon size={14} aria-hidden="true" /></Link>
    </footer>
  </section>;
}

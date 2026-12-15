import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { SheetTone } from './SideSheet.js';
import './side-peek.css';

/** Qué se está mirando al lado de una ficha; se olvida al pasar a otra ficha y el foco vuelve a donde se abrió. */
export function usePeek(sheetId: string) {
  const [open, setOpen] = useState<{ id: string; closing: boolean } | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => setOpen(null), [sheetId]);
  const close = () => { setOpen(current => current && { ...current, closing: true }); trigger.current?.focus(); };
  return {
    id: open?.id ?? null,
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
function useSheetBand(card: RefObject<HTMLElement | null>) {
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

/** La tarjeta mide lo que ocupa su texto; al cambiar de registro, el alto se desliza en vez de saltar. */
function useSmoothHeight(card: RefObject<HTMLElement | null>, contentKey: string, enabled: boolean) {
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
 * Marco de la tarjeta que flota junto a una ficha. Va dentro del diálogo de esa ficha y en la capa superior (`popover`),
 * así se puede usar sin que el diálogo la recorte. Al cambiar `focusKey` el foco pasa a su botón de cerrar.
 */
export function SidePeek({ tone, titleId, busy, closing, closeLabel, focusKey, contentKey, smooth, tall = false, eyebrow, header, summary, footer, onClose, onExited, children }: {
  tone: SheetTone; titleId: string; busy: boolean; closing: boolean; closeLabel: string; focusKey: string;
  /** Cambia cuando cambia lo que se muestra; con `smooth`, el alto pasa de uno a otro sin saltar. */
  contentKey: string; smooth: boolean;
  /** Mide siempre lo que la ficha: al pasar de un registro a otro nada crece ni se encoge. */
  tall?: boolean;
  eyebrow: ReactNode; header: ReactNode; summary: ReactNode; footer: ReactNode;
  onClose: () => void; onExited: () => void; children: ReactNode;
}) {
  const card = useRef<HTMLElement>(null), dismiss = useRef<HTMLButtonElement>(null);
  const band = useSheetBand(card);
  useEffect(() => { card.current!.showPopover(); }, []);
  useEffect(() => { dismiss.current!.focus({ preventScroll: true }); }, [focusKey]);
  useEffect(() => {
    if (!closing) return;
    let active = true;
    void Promise.allSettled(card.current!.getAnimations().map(animation => animation.finished)).then(() => { if (active) onExited(); });
    return () => { active = false; };
  }, [closing]);
  useSmoothHeight(card, contentKey, smooth);
  return <section ref={card} popover="manual" data-sheet-tone={tone} className={`side-peek${tall ? ' side-peek--tall' : ''}${closing ? ' side-peek--closing' : ''}`} inert={closing} aria-labelledby={titleId} aria-busy={busy}>
    <header className="side-peek__header" style={{ minHeight: band }}>
      <div className="side-peek__bar"><p>{eyebrow}</p>
        <button ref={dismiss} type="button" className="cenit-button cenit-button--icon cenit-button--quiet" aria-label={closeLabel} onClick={onClose}><XIcon size={20} aria-hidden="true" /></button></div>
      {header}
    </header>
    <div className="side-peek__summary">{summary}</div>
    <div className="side-peek__body">{children}</div>
    <footer className="side-peek__footer">{footer}</footer>
  </section>;
}

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { useSheetDialog } from '../lib/use-sheet-dialog.js';
import { useArrival } from '../lib/use-enter-on-change.js';
import { glide, glideTarget } from '../lib/glide.js';
import { Skeleton } from './Skeleton.js';

export type SheetTone = 'neutral' | 'ok' | 'warn' | 'info' | 'danger';

// Donde ← y → ya sirven para otra cosa (escribir, elegir o desplazar algo de lado) no cambian de ficha.
const usesArrows = (target: Element, sheet: Element) => {
  if (target.closest('input, textarea, select, [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"], [role="grid"], [role="alertdialog"]')) return true;
  for (let element: Element | null = target; element && element !== sheet; element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(element).overflowX)) return true;
  }
  return false;
};

/**
 * Deja a la vista, en la parte que la ficha no tapa, la fila o el bloque de lo que está abierto en ella: desliza el
 * contenedor que haga falta en cada sentido.
 */
function revealBehind(sheet: HTMLDialogElement) {
  const open = [...document.querySelectorAll<HTMLElement>('[data-row][aria-selected="true"], [aria-current="true"]')].find(element => !sheet.contains(element));
  if (!open) return false;
  const margin = parseFloat(getComputedStyle(open).scrollMarginTop) || 0, page = document.scrollingElement;
  const moves = new Map<Element, { left?: number; top?: number }>();
  let vertical = false, sideways = false;
  for (let scroller = open.parentElement; scroller; scroller = scroller.parentElement) {
    const style = getComputedStyle(scroller), whole = scroller === page;
    // Se mide como si el movimiento en curso ya hubiera terminado, y se avanza sólo lo que falta para verlo.
    const box = open.getBoundingClientRect(), goal = glideTarget(scroller);
    if (!vertical && scroller.scrollHeight > scroller.clientHeight + 1 && (whole || /auto|scroll/.test(style.overflowY))) {
      vertical = true;
      const frame = whole ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const shift = goal.top - scroller.scrollTop, top = box.top - shift, bottom = box.bottom - shift;
      const delta = top < frame.top + margin ? top - frame.top - margin : Math.max(0, bottom - frame.bottom + margin);
      if (delta) moves.set(scroller, { ...moves.get(scroller), top: goal.top + delta });
    }
    if (!sideways && scroller.scrollWidth > scroller.clientWidth + 1 && /auto|scroll/.test(style.overflowX)) {
      sideways = true;
      // `offsetLeft` no cuenta el desplazamiento de la entrada animada de la ficha.
      const frame = scroller.getBoundingClientRect(), onLeft = sheet.classList.contains('purchase-sheet--left');
      const from = onLeft ? Math.max(frame.left, sheet.offsetLeft + sheet.offsetWidth) : frame.left, until = onLeft ? frame.right : Math.min(frame.right, sheet.offsetLeft);
      const shift = goal.left - scroller.scrollLeft, left = box.left - shift, right = box.right - shift, air = 24;
      const delta = box.width + 2 * air > until - from ? 0 : left < from + air ? left - from - air : Math.max(0, right - until + air);
      if (delta) moves.set(scroller, { ...moves.get(scroller), left: goal.left + delta });
    }
  }
  for (const [scroller, to] of moves) void glide(scroller, to);
  return true;
}

/**
 * Ficha lateral: un <dialog> modal que se abre sobre el listado, desde un borde y con el fondo oscurecido.
 * Pone el marco (barra con «anterior / siguiente» (también con ← y → del teclado) y cerrar, encabezado, cuerpo con desplazamiento y pie) y deja el contenido a quien la usa.
 * Los estilos son los `purchase-sheet*` de `features/purchases/records.css`, el mismo diseño que la ficha de una compra.
 */
export function SideSheet({ id, side = 'right', state, titleId, eyebrow, loadingLabel, neighbours, navigationLabels, onNavigate, onClose, tone = 'neutral', header, summary, footer, arrival = false, aside, onAsideClose, children }: {
  /** Registro abierto; al cambiarlo el contenido hace la transición entre fichas. */
  id: string;
  side?: 'left' | 'right';
  state: 'loading' | 'ready' | 'error';
  /** Id del título (h2) del encabezado, que nombra el diálogo. */
  titleId: string;
  /** Línea superior del encabezado; se muestra cuando el registro ya cargó. */
  eyebrow: ReactNode;
  loadingLabel: string;
  /** Ids del listado que se está viendo, para recorrerlos con las flechas. */
  neighbours: string[];
  navigationLabels: { group: string; previous: string; next: string };
  onNavigate: (id: string) => void;
  onClose: () => void;
  /** Color de la franja superior según el estado del registro. */
  tone?: SheetTone;
  header: ReactNode;
  /** Tarjeta que cruza la franja: el dato clave, el estado y su acción. */
  summary?: ReactNode;
  footer?: ReactNode;
  /** El cuerpo entra con un fundido propio cuando llegan los datos. Apagado, el panel ya se anuncia con su propia entrada y no se suma otro fundido. */
  arrival?: boolean;
  /** Tarjeta que flota junto a la ficha; mientras está, Escape y el fondo la cierran a ella antes que a la ficha. */
  aside?: ReactNode;
  onAsideClose?: () => void;
  children: ReactNode;
}) {
  const { dialog, closing, close } = useSheetDialog();
  const top$ = useRef<HTMLDivElement>(null);
  const [previousTopHeight, setPreviousTopHeight] = useState<number>();
  const loading = state === 'loading', ready = state === 'ready';
  const contentKey = ready ? id : `loading-${id}`;
  const arrived = useArrival(loading);
  const transition = previousTopHeight !== undefined && ready ? 'purchase-sheet__change' : undefined;
  const index = neighbours.indexOf(id);
  const go = (step: number) => {
    const next = neighbours[index + step];
    if (!next) return;
    setPreviousTopHeight(top$.current?.getBoundingClientRect().height);
    onNavigate(next);
  };
  const arrows = (event: KeyboardEvent<HTMLDialogElement>) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0, sheet = event.currentTarget;
    if (!step || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || closing || index < 0
      || usesArrows(event.target as Element, sheet)) return;
    event.preventDefault();
    if (!neighbours[index + step]) return;
    // Lo enfocado en el cuerpo se reemplaza al cambiar; el foco queda en la ficha para que la tecla siga sirviendo.
    // Si la flecha se pulsó con el foco en los botones de la barra, el foco sigue la dirección (← al botón anterior, → al siguiente) en vez de quedarse marcado en el otro.
    const buttons = sheet.querySelectorAll<HTMLElement>('.purchase-sheet__nav button');
    if ((event.target as Element).closest('.purchase-sheet__nav') && buttons.length === 2) buttons[step < 0 ? 0 : 1]!.focus({ preventScroll: true });
    else if (!(event.target as Element).closest('.purchase-sheet__bar')) sheet.focus({ preventScroll: true });
    go(step);
  };
  // El listado de detrás acompaña al recorrer: lo abierto no se pierde de vista.
  useEffect(() => {
    if (revealBehind(dialog.current!)) return;
    // Con un enlace directo el listado puede dibujarse un instante después que la ficha.
    const later = window.setTimeout(() => revealBehind(dialog.current!), 300);
    return () => window.clearTimeout(later);
  }, [id, neighbours.length]);
  const dismiss = () => { if (aside && onAsideClose) onAsideClose(); else close(); };
  return <dialog ref={dialog} data-sheet-tone={ready ? tone : 'neutral'} className={`purchase-sheet${side === 'left' ? ' purchase-sheet--left' : ''}${closing ? ' purchase-sheet--closing' : ''}`} aria-labelledby={titleId} onClose={onClose}
    tabIndex={-1} onKeyDown={arrows}
    onCancel={event => { event.preventDefault(); dismiss(); }} onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className="purchase-sheet__surface" inert={closing}>
      <div className="purchase-sheet__top" ref={top$} style={loading ? { minHeight: previousTopHeight } : undefined}>
      <header className={`purchase-sheet__header${summary && state !== 'error' ? ' purchase-sheet__header--summary' : ''}`}>
        <div className="purchase-sheet__bar">
          <p className="purchase-sheet__eyebrow" role="status">{ready ? eyebrow : loading && <><span className="purchase-sr-only">{loadingLabel}</span><Skeleton className="purchase-sheet__placeholder" width="16rem" height="18px" /></>}</p>
          {neighbours.length > 1 && index >= 0 && <div className="purchase-sheet__nav" role="group" aria-label={navigationLabels.group}>
            <button type="button" className="cenit-button cenit-button--icon" aria-label={navigationLabels.previous} aria-disabled={index <= 0} onClick={() => go(-1)}><CaretLeftIcon size={16} aria-hidden="true" /></button>
            <span>{index + 1} de {neighbours.length}</span>
            <button type="button" className="cenit-button cenit-button--icon" aria-label={navigationLabels.next} aria-disabled={index >= neighbours.length - 1} onClick={() => go(1)}><CaretRightIcon size={16} aria-hidden="true" /></button>
          </div>}
          <button type="button" className="cenit-button cenit-button--icon cenit-button--quiet" aria-label="Cerrar ficha" autoFocus onClick={close}><XIcon size={20} aria-hidden="true" /></button>
        </div>
        <div key={contentKey} className={loading ? 'purchase-sheet__placeholder' : transition}>{header}</div>
      </header>
      {state !== 'error' && summary && <div key={contentKey} className={`purchase-sheet__summary${loading ? ' purchase-sheet__placeholder' : transition ? ` ${transition}` : ''}`}>{summary}</div>}
      </div>
      <div key={contentKey} aria-busy={loading} className={`purchase-sheet__body${transition ? ` ${transition}` : ready && arrival ? arrived : ''}`}>{children}</div>
      {state !== 'error' && footer && <footer className="purchase-sheet__footer">{footer}</footer>}
    </div>
    {aside}
  </dialog>;
}

/** Dato con su etiqueta; sin valor se muestra «Sin dato». `detail` es una línea menor bajo el valor. */
export function SheetFact({ label, value, detail, empty = 'Sin dato' }: { label: string; value: ReactNode | null; detail?: ReactNode; empty?: string }) {
  return <div><dt>{label}</dt><dd className={value === null ? 'purchase-sheet__empty' : undefined}><span>{value ?? empty}</span>{detail && <small>{detail}</small>}</dd></div>;
}

/** Tarjeta con título de la ficha; `aside` queda a la derecha del título. */
export function SheetCard({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <section className="purchase-sheet__card" aria-labelledby={id}>
    <div className="purchase-sheet__card-heading"><h3 id={id}>{title}</h3>{aside && <span>{aside}</span>}</div>
    {children}
  </section>;
}

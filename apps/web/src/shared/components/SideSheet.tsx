import { useId, useRef, useState, type ReactNode } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { useSheetDialog } from '../lib/use-sheet-dialog.js';
import { useArrival } from '../lib/use-enter-on-change.js';
import { Skeleton } from './Skeleton.js';

export type SheetTone = 'neutral' | 'ok' | 'warn' | 'info' | 'danger';

/**
 * Ficha lateral: un <dialog> modal que se abre sobre el listado, desde un borde y con el fondo oscurecido.
 * Pone el marco (barra con «anterior / siguiente» y cerrar, encabezado, cuerpo con desplazamiento y pie) y deja el contenido a quien la usa.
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
  const dismiss = () => { if (aside && onAsideClose) onAsideClose(); else close(); };
  return <dialog ref={dialog} data-sheet-tone={ready ? tone : 'neutral'} className={`purchase-sheet${side === 'left' ? ' purchase-sheet--left' : ''}${closing ? ' purchase-sheet--closing' : ''}`} aria-labelledby={titleId} onClose={onClose}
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

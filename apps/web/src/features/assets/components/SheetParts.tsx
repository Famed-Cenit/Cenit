import type { ReactNode, RefObject } from 'react';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { daysFromToday, relativeDue } from '../model/labels.js';

/** Identidad de la ficha (quién o qué es), sobre la franja de color. */
export function SheetIdentity({ state, titleId, headingRef, loadingTitle, label, title, subtitle }: {
  state: 'loading' | 'ready' | 'error'; titleId: string; headingRef: RefObject<HTMLHeadingElement | null>; loadingTitle: string;
  label?: string; title: ReactNode; subtitle?: ReactNode;
}) {
  const ready = state === 'ready';
  return <div className="purchase-sheet__identity" hidden={state === 'error'}>
    <div>
      {ready && label && <p className="purchase-sheet__label">{label}</p>}
      <h2 id={titleId} className={ready ? undefined : 'purchase-sr-only'} ref={headingRef} tabIndex={-1}>{ready ? title : loadingTitle}</h2>
      {ready ? subtitle && <p className="purchase-sheet__rut">{subtitle}</p>
        : state === 'loading' && <div className="purchase-sheet__identity-placeholder"><Skeleton width="16rem" height="23px" /><Skeleton width="8rem" /></div>}
    </div>
  </div>;
}

/** Dato grande de la tarjeta. */
export function SheetHighlight({ label, value }: { label: string; value: string }) {
  return <div className="purchase-sheet__amount" data-long={value.length > 16 || undefined}><p className="purchase-sheet__label">{label}</p><strong>{value}</strong></div>;
}

/** Contenido de la tarjeta: el estado a la izquierda y la acción principal a la derecha. */
export function SheetStatusRow({ state, children }: { state: 'loading' | 'ready' | 'error'; children: ReactNode }) {
  if (state === 'loading') return <div className="purchase-sheet__payment"><Skeleton width="11rem" height="40px" /><Skeleton width="11rem" height="44px" /></div>;
  return state === 'ready' ? <div className="purchase-sheet__payment">{children}</div> : null;
}

/** Cuánto del plazo de un préstamo ya pasó. */
export function LoanTerm({ loanedOn, dueOn }: { loanedOn: string; dueOn: string }) {
  const left = daysFromToday(dueOn), total = left - daysFromToday(loanedOn);
  const text = left < 0 ? relativeDue(dueOn) : left === 0 ? 'Vence hoy' : `${left === 1 ? 'Queda 1' : `Quedan ${left}`} de ${total} ${total === 1 ? 'día' : 'días'}`;
  const elapsed = total > 0 ? Math.min(100, Math.max(0, (total - left) / total * 100)) : 100;
  return <div className="assets-term">
    <div className="assets-term__track" aria-hidden="true"><div style={{ width: `${elapsed}%` }} /></div>
    <span>{text}</span>
  </div>;
}

export function SheetBodyLoading() {
  return <div className="purchase-sheet__loading purchase-sheet__placeholder">
    <div className="purchase-sheet__card"><Skeleton width="5rem" /><Skeleton width="85%" /><Skeleton width="55%" /></div>
    <div className="purchase-sheet__card"><Skeleton width="9rem" /><Skeleton width="75%" height="22px" /><Skeleton width="60%" /></div>
  </div>;
}

export function SheetFooterLoading() {
  return <>
    <Skeleton className="purchase-sheet__placeholder" width="9rem" height="40px" />
    <Skeleton className="purchase-sheet__placeholder" width="6rem" height="40px" />
  </>;
}

export function SheetError({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  return <div className="assets-state" role="alert"><p>{error?.message ?? 'No pudimos cargar la ficha.'}</p><button type="button" className="cenit-button" onClick={onRetry}>Reintentar</button></div>;
}

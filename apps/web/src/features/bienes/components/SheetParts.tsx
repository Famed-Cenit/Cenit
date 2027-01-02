import { diasDesdeHoyEnSantiago } from '../../../shared/lib/dates.js';
import type { ReactNode, RefObject } from 'react';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { displayDate } from '../../../shared/lib/dates.js';

/** Identidad de la ficha (quién o qué es), sobre la franja de color. */
export function SheetIdentity({ state, titleId, headingRef, loadingTitle, label, title, subtitle, icon }: {
  state: 'loading' | 'ready' | 'error'; titleId: string; headingRef: RefObject<HTMLHeadingElement | null>; loadingTitle: string;
  label?: string; title: ReactNode; subtitle?: ReactNode; icon?: ReactNode;
}) {
  const ready = state === 'ready';
  return <div className="purchase-sheet__identity" hidden={state === 'error'}>
    {icon}
    <div>
      {ready && label && <p className="purchase-sheet__label">{label}</p>}
      <h2 id={titleId} className={ready ? undefined : 'assets-sr'} ref={headingRef} tabIndex={-1}>{ready ? title : loadingTitle}</h2>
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

/** Lo de un préstamo en la tarjeta: la fecha que importa a la izquierda; cuánto falta o lleva de atraso, y la acción, a la derecha. */
export function LoanDue({ dueOn, returnedOn, annulled = false, action }: { annulled?: boolean; dueOn: string | null; returnedOn?: string | null; action?: ReactNode }) {
  const left = dueOn && !returnedOn && !annulled ? diasDesdeHoyEnSantiago(dueOn) : null, late = left !== null && left < 0;
  const days = (count: number) => `${count} ${count === 1 ? 'día' : 'días'}`;
  const status = annulled ? 'Anulado' : returnedOn ? 'Devuelto' : left === null ? 'En préstamo' : late ? `${days(-left)} de atraso` : left === 0 ? 'Vence hoy' : `${left === 1 ? 'Queda' : 'Quedan'} ${days(left)}`;
  return <>
    <SheetHighlight label={returnedOn ? 'Devuelto el' : annulled ? 'Debía volver el' : late ? 'Debía volver el' : 'Vuelve el'} value={returnedOn ? displayDate(returnedOn) : dueOn ? displayDate(dueOn) : 'Sin fecha'} />
    <div className="purchase-sheet__pay">
      <p className="purchase-sheet__state">{returnedOn ? <CheckIcon size={14} weight="bold" aria-hidden="true" /> : <span className="purchase-sheet__dot" aria-hidden="true" />}{status}</p>
      {action}
    </div>
  </>;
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

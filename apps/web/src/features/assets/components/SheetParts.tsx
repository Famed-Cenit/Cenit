import type { ReactNode, RefObject } from 'react';
import { Skeleton } from '../../../shared/components/Skeleton.js';

/** Identidad de la ficha (quién o qué es) con el dato destacado a la derecha, igual que el proveedor y el monto de una compra. */
export function SheetIdentity({ state, titleId, headingRef, loadingTitle, label, title, subtitle, aside }: {
  state: 'loading' | 'ready' | 'error'; titleId: string; headingRef: RefObject<HTMLHeadingElement | null>; loadingTitle: string;
  label: string; title: ReactNode; subtitle?: ReactNode; aside?: ReactNode;
}) {
  const ready = state === 'ready';
  return <div className="purchase-sheet__identity" hidden={state === 'error'}>
    <div>
      {ready && <p className="purchase-sheet__label">{label}</p>}
      <h2 id={titleId} className={ready ? undefined : 'purchase-sr-only'} ref={headingRef} tabIndex={-1}>{ready ? title : loadingTitle}</h2>
      {ready ? subtitle && <p className="purchase-sheet__rut">{subtitle}</p>
        : state === 'loading' && <div className="purchase-sheet__identity-placeholder"><Skeleton width="5rem" /><Skeleton width="16rem" height="23px" /><Skeleton width="8rem" /></div>}
    </div>
    {ready ? aside : state === 'loading' && <Skeleton width="9rem" height="32px" />}
  </div>;
}

/** Dato grande a la derecha del encabezado. */
export function SheetHighlight({ label, value }: { label: string; value: string }) {
  return <div className="purchase-sheet__amount" data-long={value.length > 16 || undefined}><p className="purchase-sheet__label">{label}</p><strong>{value}</strong></div>;
}

/** Fila bajo la identidad: el estado a la izquierda y la acción principal a la derecha. */
export function SheetStatusRow({ state, children }: { state: 'loading' | 'ready' | 'error'; children: ReactNode }) {
  if (state === 'loading') return <div className="purchase-sheet__payment"><Skeleton width="8rem" height="28px" /><Skeleton width="11rem" height="40px" /></div>;
  return state === 'ready' ? <div className="purchase-sheet__payment">{children}</div> : null;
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

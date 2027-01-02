import type { CSSProperties } from 'react';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';

export function PurchaseDetailSkeleton() {
  return <>
    <LoadingLabel>Cargando detalle…</LoadingLabel>
    <div className="purchase-detail-section purchase-detail-summary" aria-hidden="true">
      <div className="purchase-detail-heading__amount"><Skeleton width="7rem" /><strong><Skeleton width="8rem" height="1em" /></strong></div>
      <div className="purchase-detail-facts">{[0, 1, 2].map(index => <div key={index}><Skeleton width="6rem" /><Skeleton className="purchase-loading__value" width="8rem" /></div>)}</div>
    </div>
    <div className="purchase-detail-section" aria-hidden="true"><div className="purchase-list-heading"><Skeleton width="9rem" height="22px" /></div>
      <div className="purchase-detail-items">{[0, 1, 2].map(index => <div className="purchase-item purchase-loading__item" key={index}><Skeleton width="40%" /><Skeleton width="5rem" /></div>)}</div>
    </div>
    <div className="purchase-detail-columns" aria-hidden="true">{[0, 1].map(index => <div className="purchase-detail-box purchase-loading__panel" key={index}>
      <Skeleton width="60%" height="22px" /><Skeleton width="80%" /><Skeleton width="65%" />
    </div>)}</div>
  </>;
}

/** El formulario de una compra: la compra a la izquierda y el riel de monto y cuenta a la derecha. */
export function PurchaseEditSkeleton() {
  const fields = (count: number, className = '') => Array.from({ length: count }, (_, index) => <div className={`purchase-cell purchase-cell--span3 ${className}`} key={`${className}${index}`}><Skeleton width="6rem" /><Skeleton height="42px" /></div>);
  return <>
    <LoadingLabel>Cargando detalle…</LoadingLabel>
    <div className="purchase-record-form" aria-hidden="true"><div className="purchase-b">
      <div className="purchase-row-card purchase-b__main"><div className="purchase-row-card__heading"><Skeleton width="9rem" height="22px" /></div><div className="purchase-row-grid">{fields(8)}</div></div>
      <div className="purchase-row-card purchase-b__rail"><div className="purchase-row-grid">{fields(4)}</div></div>
    </div></div>
  </>;
}

/** El registro: cabecera, un mes y sus días en el riel, con la misma forma que la lista. */
export function RegisterSkeleton() {
  return <div className="data-list data-list--rail purchase-loading--register" aria-hidden="true" style={{ '--data-cols': 'minmax(0, 1fr) 112px 128px 128px' } as CSSProperties}>
    <div className="data-list__head"><div className="data-list__row" /></div>
    <div className="data-list__section">
      <div className="data-list__title"><div><Skeleton width="8rem" height="22px" /><span className="data-list__rule" /><Skeleton width="7rem" height="20px" /></div></div>
      <div className="data-list__groups">{[2, 1, 3].map((rows, group) => <div className="data-list__group" key={group}>
        <span className="data-list__label"><Skeleton width="3rem" /></span><span className="data-list__dot" />
        <div className="data-list__block">{Array.from({ length: rows }, (_, row) => <div className="data-list__row" key={row}>
          <span className="purchase-loading__lines"><Skeleton width="46%" /><Skeleton width="64%" /></span><Skeleton width="5rem" /><Skeleton width="6rem" /><Skeleton width="7rem" height="28px" />
        </div>)}</div>
      </div>)}</div>
    </div>
  </div>;
}

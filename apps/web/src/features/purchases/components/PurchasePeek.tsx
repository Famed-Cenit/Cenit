import { useRef } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { formatRut } from '@cenit/contracts/purchases';
import { getPurchase, getPurchaseCatalog } from '../api/purchases.js';
import { usePaymentToggle } from '../model/payment.js';
import { amountLabel, dateLabel, isPaid, recordLabels, shownValue, unitName, unpaidLabel } from '../model/fields.js';
import { catalogName, companyName, personName, sentenceCase } from '../../../shared/lib/text-case.js';
import { initials } from '../../../shared/lib/initials.js';
import { SidePeek } from '../../../shared/components/SidePeek.js';
import { SheetFact, type SheetTone } from '../../../shared/components/SideSheet.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { PurchaseReadError } from './PurchaseReadError.js';

/**
 * Lo esencial de una compra, junto a la ficha de su cuenta: se mira, se marca pagada o pendiente sin salir, y «Editar»
 * abre el formulario de siempre, que devuelve aquí.
 */
export function PurchasePeek({ id, label, returnTo, closing, onClose, onExited }: {
  id: string; label: string; returnTo: string; closing: boolean; onClose: () => void; onExited: () => void;
}) {
  const query = useQuery({ queryKey: ['purchases', 'detail', id], queryFn: ({ signal }) => getPurchase(id, signal) });
  const catalog = useQuery({ queryKey: ['purchases', 'catalog'], queryFn: ({ signal }) => getPurchaseCatalog(signal), staleTime: Infinity });
  const record = query.isError ? undefined : query.data?.data;
  const payment = usePaymentToggle();
  const paymentPending = payment.isPending && payment.variables?.id === id;
  const editable = !!record && record.source !== 'contract_example';
  const firstId = useRef(id), switched = useRef(false);
  if (id !== firstId.current) switched.current = true;
  const fade = switched.current ? 'side-peek__fade' : undefined, waiting = 'purchase-sheet__placeholder';
  const tone = useRef<SheetTone>('neutral');
  const values = record?.record;
  const paid = values ? isPaid(values.paymentSituation) : false;
  if (values) tone.current = paid ? 'ok' : 'warn';
  const situation = !values ? '' : paid ? 'Pagado' : values.paymentSituation === 'PENDIENTE' ? 'Pendiente de pago' : unpaidLabel(values.paymentSituation);
  const named = (list: 'units' | 'projects', code: string | null) => {
    const found = code ? (catalog.data?.data[list] as { code: string; name: string; unitCode?: string }[] | undefined)
      ?.find(item => item.code === code && (list !== 'projects' || !values?.unitCode || item.unitCode === values.unitCode))?.name : undefined;
    return found ? catalogName(found) : null;
  };
  const requester = record?.oracle.sender ? personName(record.oracle.sender) : null;
  const contentKey = record?.id ?? 'loading';

  return <SidePeek tone={tone.current} titleId="purchase-peek-title" busy={!record && !query.isError} closing={closing} closeLabel="Cerrar la compra" focusKey={id} contentKey={contentKey}
    smooth={false} tall onClose={onClose} onExited={onExited}
    eyebrow={values ? `Solicitud ${values.requestNumber} · Fecha ${dateLabel(values.recordDate)}` : !query.isError && <Skeleton width="12rem" />}
    header={<div key={contentKey} className={`side-peek__identity ${record ? fade ?? '' : waiting}`}><div>
      <p>{label}</p>
      <h3 id="purchase-peek-title">{values ? values.provider ? companyName(values.provider) : 'Proveedor sin dato'
        : query.isError ? 'No pudimos cargar la compra' : <><span className="purchase-sr-only">Cargando la compra…</span><Skeleton width="13rem" height="23px" /></>}</h3>
      {values ? <span>{values.rut ? `RUT ${formatRut(values.rut)}` : 'RUT sin dato'}</span> : !query.isError && <Skeleton width="8rem" />}
    </div></div>}
    summary={<div key={contentKey} className={record ? fade : waiting}>{values ? <div>
      <p>{recordLabels.totalAmount}</p>
      <strong className="purchase-peek__amount">{amountLabel(values.totalAmount)}</strong>
      <span className="purchase-peek__state">{paid ? <CheckIcon size={13} weight="bold" aria-hidden="true" /> : <span className="purchase-sheet__dot" aria-hidden="true" />}{situation}</span>
      {editable && <button type="button" className="cenit-button purchase-peek__pay" aria-disabled={paymentPending} aria-busy={paymentPending}
        onClick={() => { if (!paymentPending) payment.mutate({ id: record!.id, version: record!.version, paymentSituation: values.paymentSituation, requestNumber: values.requestNumber }); }}>
        {paymentPending ? 'Guardando…' : paid ? 'Volver a pendiente' : <><CheckIcon size={16} weight="bold" aria-hidden="true" />Marcar como pagado</>}</button>}
    </div> : !query.isError && <div><Skeleton width="4rem" /><Skeleton width="9rem" height="30px" /></div>}</div>}
    footer={<div className="purchase-peek__actions">
      {editable && <Link className="cenit-button" to={`/administracion/compras/${id}/editar`} state={{ purchasesReturnTo: returnTo }}><PencilSimpleIcon size={16} aria-hidden="true" />Editar</Link>}
      <Link className="cenit-button" to={`/administracion/compras/${id}`} state={{ purchasesReturnTo: returnTo }}>Abrir ficha completa<ArrowRightIcon size={14} aria-hidden="true" /></Link>
    </div>}>
    <div key={contentKey} className={record ? fade : query.isError ? undefined : 'purchase-sheet__placeholder'}>
      {query.isError ? <PurchaseReadError error={query.error} returnTo={returnTo} onRetry={() => { void query.refetch(); }} /> : !record || !values ? <div className="purchase-peek__rows">
        {[0, 1, 2, 3].map(row => <div key={row}><Skeleton width="5rem" /><Skeleton width="80%" /></div>)}
      </div> : <>
        <section className="purchase-peek__detail">
          <h4>{recordLabels.description}</h4>
          <p>{sentenceCase(values.description)}</p>
        </section>
        <div className="purchase-peek__person">
          <span className="purchase-sheet__avatar" aria-hidden="true">{requester ? initials(requester) : '—'}</span>
          <div><p>Responsable</p><strong className={requester ? undefined : 'purchase-sheet__empty'}>{requester ?? 'Sin dato'}</strong></div>
        </div>
        <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
          <SheetFact label={recordLabels.unitCode!} value={values.unitCode} detail={unitName(values.area, named('units', values.unitCode))} />
          <SheetFact label={recordLabels.projectCode!} value={values.projectCode} detail={named('projects', values.projectCode)} />
          {(['documentType', 'document', 'item'] as const).map(key => <SheetFact key={key} label={recordLabels[key]!} value={values[key] && shownValue[key]!(values[key]!)} />)}
        </dl>
      </>}
    </div>
  </SidePeek>;
}

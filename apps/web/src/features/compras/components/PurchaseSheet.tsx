import { useRef } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { formatRut, lineFieldLabels, splitChargeAccount, type PurchaseRecord } from '@cenit/contracts/purchases';
import { getPurchase, getPurchaseCatalog } from '../api/purchases.js';
import { usePaymentToggle } from '../model/payment.js';
import { amountLabel, dateLabel, isPaid, oracleLabels, recordLabels, shownValue, unitName, unpaidLabel } from '../model/fields.js';
import { catalogName, companyName, personName, sentenceCase } from '../../../shared/lib/text-case.js';
import { initials } from '../../../shared/lib/initials.js';
import { displayDateTime } from '../../../shared/lib/dates.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { SheetFact, SideSheet } from '../../../shared/components/SideSheet.js';
import { DeleteRecord } from './DeleteRecord.js';
import { PurchaseReadError } from './PurchaseReadError.js';
import { SheetsSyncStatus } from './SheetsSyncStatus.js';
import { CopyButton } from '../../../shared/components/CopyButton.js';

// La cuenta de cargo completa sólo se muestra tal como la trae una línea de Oracle con los mismos códigos de la compra.
const chargeAccount = ({ record, lines }: PurchaseRecord) => lines.find(line => {
  const parts = splitChargeAccount(line.chargeAccount);
  return parts?.unitCode === record.unitCode && parts.projectCode === record.projectCode && parts.accountingCode === record.accountingCode;
})?.chargeAccount ?? null;
const source = (record: PurchaseRecord) => record.source === 'image_capture' ? 'Desde una captura revisada' : record.source === 'manual' ? 'Registrada a mano' : record.source === 'spreadsheet' ? 'Importada desde la planilla' : 'Registro precargado';

/**
 * Ficha de una compra: se abre sobre el registro, desde la derecha y con el fondo oscurecido, como el detalle de una asignatura.
 * Primero lo que importa para revisar (proveedor, monto, pago, detalle y cuenta de cargo); lo de Oracle queda plegado al final.
 */
export function PurchaseSheet({ id, neighbours, onNavigate, onClose, returnTo, side = 'right' }: {
  side?: 'left' | 'right';
  id: string; neighbours: string[]; onNavigate: (id: string) => void; onClose: (deleted?: boolean) => void; returnTo: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const query = useQuery({ queryKey: ['purchases', 'detail', id], queryFn: ({ signal }) => getPurchase(id, signal) });
  const catalog = useQuery({ queryKey: ['purchases', 'catalog'], queryFn: ({ signal }) => getPurchaseCatalog(signal), staleTime: Infinity });
  const payment = usePaymentToggle();
  const paymentPending = payment.isPending && payment.variables?.id === id;
  const record = query.isError ? undefined : query.data?.data;
  const loading = !record && !query.isError;
  const name = (list: 'units' | 'projects' | 'accounts', code: string | null) => code ? (catalog.data?.data[list] as { code: string; name: string; unitCode?: string }[] | undefined)
    ?.find(item => item.code === code && (list !== 'projects' || !record?.record.unitCode || item.unitCode === record.record.unitCode))?.name : undefined;
  const catalogued = (list: 'units' | 'projects' | 'accounts', code: string | null) => { const found = name(list, code); return found ? catalogName(found) : null; };
  const fact = (label: string, value: string | null) => <SheetFact label={label} value={value} />;
  const paid = record ? isPaid(record.record.paymentSituation) : false;
  const situation = !record ? '' : paid ? 'Pagado' : record.record.paymentSituation === 'PENDIENTE' ? 'Pendiente de pago' : unpaidLabel(record.record.paymentSituation);
  const codes = record ? [
    { label: recordLabels.unitCode!, code: record.record.unitCode, name: unitName(record.record.area, catalogued('units', record.record.unitCode)) },
    { label: recordLabels.projectCode!, code: record.record.projectCode, name: catalogued('projects', record.record.projectCode) },
    { label: recordLabels.accountingCode!, code: record.record.accountingCode, name: catalogued('accounts', record.record.accountingCode) },
  ] : [];
  // Se copia la cuenta completa sólo si Oracle la trae; si no, los códigos con su nombre, sin completar tramos.
  const account = record ? chargeAccount(record) : null;
  const accountText = account ?? codes.filter(item => item.code).map(item => `${item.label}: ${item.code}`).join(' · ');
  const provider = record?.record.provider ? companyName(record.record.provider) : 'Sin dato';
  // Quien hizo la compra es quien envió la solicitud en Oracle («Desde»).
  const requester = record?.oracle.sender ? personName(record.oracle.sender) : null;
  const summaryText = !record ? '' : [`Solicitud ${record.record.requestNumber} · Fecha ${dateLabel(record.record.recordDate)}`,
    `${recordLabels.provider}: ${provider}${record.record.rut ? ` (RUT ${formatRut(record.record.rut)})` : ''}`,
    `${recordLabels.totalAmount}: ${amountLabel(record.record.totalAmount)} · ${situation}`,
    requester && `Responsable: ${requester}`, sentenceCase(record.record.description), accountText && `Cuenta de cargo: ${accountText}`].filter(Boolean).join('\n');

  return <SideSheet arrival id={id} side={side} titleId="purchase-sheet-title" state={query.isError ? 'error' : record ? 'ready' : 'loading'} loadingLabel="Cargando la compra…"
    neighbours={neighbours} navigationLabels={{ group: 'Recorrer las compras de esta página', previous: 'Compra anterior', next: 'Compra siguiente' }} onNavigate={onNavigate} onClose={() => onClose()}
    eyebrow={record && <>Solicitud {record.record.requestNumber} · Fecha {dateLabel(record.record.recordDate)}{record.record.documentType ? ` · ${sentenceCase(record.record.documentType)}` : ''}</>}
    tone={paid ? 'ok' : 'warn'}
    header={<div className="purchase-sheet__identity" hidden={query.isError}>
      <div>
        <h2 id="purchase-sheet-title" className={!record ? 'purchase-sr-only' : undefined} ref={heading} tabIndex={-1}>{record ? record.record.provider ? companyName(record.record.provider) : 'Proveedor sin dato' : 'Ficha de compra'}</h2>
        {record ? record.record.rut && <p className="purchase-sheet__rut">RUT {formatRut(record.record.rut)}</p>
          : loading && <div className="purchase-sheet__identity-placeholder"><Skeleton width="16rem" height="23px" /><Skeleton width="8rem" /></div>}
      </div>
    </div>}
    summary={record ? <>
      <div className="purchase-sheet__amount" data-long={record.record.totalAmount.length > 16 || undefined}><p className="purchase-sheet__label">{recordLabels.totalAmount}</p><strong>{amountLabel(record.record.totalAmount)}</strong></div>
      <div className="purchase-sheet__pay">
        <p className="purchase-sheet__state">{paid ? <CheckIcon size={14} weight="bold" aria-hidden="true" /> : <span className="purchase-sheet__dot" aria-hidden="true" />}{situation}</p>
        {record.source !== 'contract_example' && <button type="button" className={`cenit-button${paid ? ' cenit-button--outline' : ' cenit-button--primary'}`} aria-disabled={paymentPending} aria-busy={paymentPending}
          onClick={() => { if (!paymentPending) payment.mutate({ id: record.id, version: record.version, paymentSituation: record.record.paymentSituation, requestNumber: record.record.requestNumber }); }}>
          {paymentPending ? 'Guardando…' : paid ? 'Volver a pendiente' : <><CheckIcon size={16} weight="bold" aria-hidden="true" />Marcar como pagado</>}</button>}
      </div>
    </> : loading ? <><Skeleton width="11rem" height="40px" /><Skeleton width="11rem" height="44px" /></> : null}
    footer={!query.isError && <>
        {record ? <>
          <DeleteRecord id={record.id} version={record.version} requestNumber={record.record.requestNumber} fallbackFocus={heading} onDeleted={() => onClose(true)}
            summary={<><div><dt>Proveedor</dt><dd>{record.record.provider ? companyName(record.record.provider) : 'Sin dato'}</dd></div><div><dt>Monto</dt><dd>{amountLabel(record.record.totalAmount)}</dd></div></>} />
          <div className="purchase-sheet__actions">
            <CopyButton key={record.id} label="Copiar resumen" text={summaryText} />
            {record.source === 'contract_example' ? <span className="purchase-origin-badge">Solo lectura</span>
              : <Link className="cenit-button" to={`/administracion/compras/${record.id}/editar`} state={{ purchasesReturnTo: returnTo }}><PencilSimpleIcon size={16} aria-hidden="true" />Editar</Link>}
          </div>
        </> : <>
          <Skeleton className="purchase-sheet__placeholder" width="40px" height="40px" />
          <Skeleton className="purchase-sheet__placeholder" width="6rem" height="40px" />
        </>}
    </>}>
    {query.isError ? <PurchaseReadError error={query.error} returnTo={returnTo} onRetry={() => { void query.refetch(); }} /> : !record ? <div className="purchase-sheet__loading purchase-sheet__placeholder">
      <div className="purchase-sheet__card"><Skeleton width="5rem" /><Skeleton width="85%" /><Skeleton width="55%" /></div>
      <div className="purchase-sheet__card"><Skeleton width="9rem" /><Skeleton width="75%" height="22px" /><Skeleton width="60%" /></div>
    </div> : <>
      <SheetsSyncStatus purchaseId={record.id} />
      <section className="purchase-sheet__detail" aria-labelledby="purchase-sheet-description">
        <h3 id="purchase-sheet-description">{recordLabels.description}</h3>
        <p className="purchase-sheet__description">{sentenceCase(record.record.description)}</p>
      </section>
      <dl className="purchase-sheet__parties">
        {([['Responsable', requester], [recordLabels.provider!, record.record.provider ? provider : null]] as const).map(([label, person]) => <div key={label}>
          <span className="purchase-sheet__avatar" aria-hidden="true">{person ? initials(person) : '—'}</span>
          <dt>{label}</dt>
          <dd className={person ? undefined : 'purchase-sheet__empty'}>{person ?? 'Sin dato'}</dd>
        </div>)}
      </dl>
      <section className="purchase-sheet__card" aria-labelledby="purchase-sheet-account">
        <div className="purchase-sheet__card-heading"><h3 id="purchase-sheet-account">Cuenta de cargo</h3>
          {accountText && <CopyButton compact label="Copiar cuenta" text={accountText} />}</div>
        {account && <p className="purchase-sheet__account">{account}</p>}
        <dl className="purchase-sheet__codes">{codes.map(item => <SheetFact key={item.label} label={item.label} value={item.code} detail={item.name} />)}</dl>
      </section>
      <dl className="purchase-sheet__list">
        {(['documentType', 'document', 'item'] as const).map(key => <SheetFact key={key} label={recordLabels[key]!} value={record.record[key] && shownValue[key]!(record.record[key]!)} />)}
        {fact(recordLabels.bi!, record.record.bi)}
      </dl>
      <div className="purchase-sheet__folds">
        <details>
          <summary><CaretRightIcon className="purchase-chevron" size={14} aria-hidden="true" />Datos de Oracle<span>Envío, ID, anexos{record.lines.length ? ` y ${record.lines.length} ${record.lines.length === 1 ? 'línea' : 'líneas'}` : ''}</span></summary>
          <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
            {(Object.keys(record.oracle) as (keyof PurchaseRecord['oracle'])[]).map(key => <div key={key}><dt>{oracleLabels[key]}</dt>
              <dd className={record.oracle[key] === null ? 'purchase-sheet__empty' : undefined}>{record.oracle[key] === null ? 'Sin dato' : key === 'sentDate' ? dateLabel(record.oracle[key]!) : key === 'taxAmount' ? amountLabel(record.oracle[key]) : key === 'sender' || key === 'recipient' ? personName(record.oracle[key]!) : record.oracle[key]}</dd></div>)}
          </dl>
          {record.lines.length > 0 && <div className="purchase-oracle__lines" role="region" aria-label="Líneas de la solicitud en Oracle" tabIndex={0}><table>
            <thead><tr><th scope="col">#</th>{(['description', 'provider', 'chargeAccount', 'amount'] as const).map(key => <th key={key} scope="col">{lineFieldLabels[key]}</th>)}</tr></thead>
            <tbody>{record.lines.map((line, position) => <tr key={position}><td>{position + 1}</td><td>{line.description ? sentenceCase(line.description) : '—'}</td><td>{line.provider ? companyName(line.provider) : '—'}</td><td>{line.chargeAccount ?? '—'}</td><td className="purchase-money">{amountLabel(line.amount)}</td></tr>)}</tbody>
          </table></div>}
        </details>
        <details>
          <summary><CaretRightIcon className="purchase-chevron" size={14} aria-hidden="true" />Registro en Cenit<span>{source(record)} · {displayDateTime(record.createdAt)}</span></summary>
          <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
            <div><dt>Registrada por</dt><dd>{record.createdBy.name}<small>{displayDateTime(record.createdAt)}</small></dd></div>
            <div><dt>Procedencia</dt><dd>{source(record)}</dd></div>
            <div><dt>ID Cenit</dt><dd>{record.id}</dd></div>
            {record.capture && <div><dt>Referencia de captura</dt><dd>{record.capture.extractionId}<small>{record.capture.processorVersion} · {displayDateTime(record.capture.processedAt)}</small></dd></div>}
          </dl>
        </details>
      </div>
    </>}
  </SideSheet>;
}

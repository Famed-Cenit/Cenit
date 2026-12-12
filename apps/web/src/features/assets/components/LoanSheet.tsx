import { useRef } from 'react';
import { useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { documentPath, getLoan } from '../api/assets.js';
import { loanStatuses, relativeDue, sheetTones } from '../model/labels.js';
import { LoanChip, PdfButton } from './AssetsUi.js';
import { PersonCard } from './Pickers.js';
import { ItemsTable } from './Documents.js';
import { AssetPeek, useAssetPeek } from './AssetPeek.js';
import { assetsBase } from '../model/routes.js';
import { ReturnLoanButton } from './Movements.js';
import { LoanTerm, SheetBodyLoading, SheetError, SheetFooterLoading, SheetHighlight, SheetIdentity, SheetStatusRow } from './SheetParts.js';
import { SheetCard, SheetFact, SideSheet } from '../../../shared/components/SideSheet.js';
import { displayDate, displayInstantDate } from '../../../shared/lib/dates.js';

/** Ficha de un préstamo, sobre el listado de Préstamos. La devolución se registra aquí mismo. */
export function LoanSheet({ id, neighbours, onNavigate, onClose }: { id: string; neighbours: string[]; onNavigate: (id: string) => void; onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const peek = useAssetPeek(id), { search } = useLocation();
  const query = useQuery({ queryKey: ['assets', 'loan', id], queryFn: ({ signal }) => getLoan(id, signal) });
  const loan = query.isError ? undefined : query.data;
  const state = query.isError ? 'error' : loan ? 'ready' : 'loading';
  return <SideSheet id={id} state={state} titleId="loan-sheet-title" loadingLabel="Cargando el préstamo…" neighbours={neighbours} onNavigate={onNavigate} onClose={onClose} onAsideClose={peek.close}
    aside={peek.assetId && loan && <AssetPeek id={peek.assetId} label="Bien prestado" backTo={`${assetsBase}/prestamos/${loan.id}${search}`} backLabel={`Volver al préstamo ${loan.number}`} closing={peek.closing} onClose={peek.close} onExited={peek.exited} />}
    navigationLabels={{ group: 'Recorrer los préstamos de esta página', previous: 'Préstamo anterior', next: 'Préstamo siguiente' }}
    eyebrow={loan && <>Préstamo N° {loan.number} · Fecha {displayDate(loan.loanedOn)}</>}
    tone={loan && sheetTones[loanStatuses[loan.status].tone]}
    header={<SheetIdentity state={state} titleId="loan-sheet-title" headingRef={heading} loadingTitle="Ficha de préstamo" label="Prestado a"
        title={loan?.borrower.name} subtitle={[loan?.borrower.position, loan?.borrower.unit].filter(Boolean).join(' · ') || 'Sin cargo ni unidad'} />}
    summary={<SheetStatusRow state={state}>{loan && <>
        <LoanChip status={loan.status} />
        <SheetHighlight label="Devolución esperada" value={loan.dueOn ? displayDate(loan.dueOn) : 'Sin fecha'} />
        {loan.status !== 'devuelto' && loan.dueOn && <LoanTerm loanedOn={loan.loanedOn} dueOn={loan.dueOn} />}
        {loan.status !== 'devuelto' && <ReturnLoanButton primary loanId={loan.id} number={loan.number} loanedOn={loan.loanedOn} />}
      </>}</SheetStatusRow>}
    footer={loan ? <>
      <span />
      <PdfButton path={documentPath.loan(loan.id)} fileName={`prestamo-${loan.number.replace('/', '-')}`}>Descargar documento para firmar</PdfButton>
    </> : <SheetFooterLoading />}>
    {query.isError ? <SheetError error={query.error} onRetry={() => { void query.refetch(); }} /> : !loan ? <SheetBodyLoading /> : <>
      {loan.status === 'vencido' && loan.dueOn && <div className="assets-alert assets-alert--late" style={{ marginTop: 0 }}><strong>La devolución está vencida</strong>
        <p>Se esperaba el {displayDate(loan.dueOn)} ({relativeDue(loan.dueOn).toLocaleLowerCase('es')}). Contacta a {loan.borrower.name} o registra la devolución si ya volvió.</p></div>}
      <SheetCard title="Bienes prestados"><ItemsTable items={loan.items.map(item => ({ key: item.assetId, ...item }))} peeked={peek.expanded} onPeek={peek.toggle} /></SheetCard>
      <SheetCard title="Detalle">
        <dl className="purchase-sheet__facts purchase-sheet__facts--wide">
          <SheetFact label="Devolución esperada" value={loan.dueOn ? displayDate(loan.dueOn) : null} empty="Sin fecha" />
          <SheetFact label="Devuelto" value={loan.returnedOn ? displayDate(loan.returnedOn) : null} empty="Aún no" detail={loan.returnNote} />
          <SheetFact label="¿Dónde se usa?" value={loan.location} empty="Sin información" />
          <SheetFact label="Autoriza" value={loan.authorizerName} detail={loan.authorizerUnit} />
          <SheetFact label="Registrado en Cenit" value={displayInstantDate(loan.createdAt)} detail={`por ${loan.createdBy}`} />
          {loan.notes && <SheetFact label="Observaciones" value={loan.notes} />}
        </dl>
      </SheetCard>
      <SheetCard title="Recibe el préstamo"><PersonCard person={loan.borrower} /></SheetCard>
    </>}
  </SideSheet>;
}

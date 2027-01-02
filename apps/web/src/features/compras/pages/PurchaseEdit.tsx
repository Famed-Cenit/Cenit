import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { toast } from 'sonner';
import type { ContractProblem, PurchaseDraft, PurchaseRecord } from '@cenit/contracts/purchases';
import { errorCode, getPurchase, updatePurchase } from '../api/purchases.js';
import { RecordForm } from '../components/RecordForm.js';
import { SaveNotice } from '../components/SaveNotice.js';
import { PurchaseReadError } from '../components/PurchaseReadError.js';
import { PurchaseEditSkeleton } from '../components/PurchaseSkeletons.js';
import { BackTitle } from '../../../shared/components/BackTitle.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { purchaseDetailPath, usePurchaseReturnTo } from '../model/location.js';
import { payloadProblems, preparePayload } from '../model/submit.js';
import { normalizeDraft } from '../model/normalize.js';
import { mergeDraft } from '../model/merge.js';
import { purchaseProblemLabel } from '../model/fields.js';
import { usePurchaseDraft } from '../model/drafts.js';
import { useAuth } from '../../acceso/model/session.js';
import '../records.css';

const copyOf = (record: PurchaseRecord) => normalizeDraft({ record: { ...record.record }, oracle: { ...record.oracle }, lines: record.lines.map(line => ({ ...line })) });
const listed = new Intl.ListFormat('es', { type: 'conjunction' });

export function PurchaseEdit() {
  const { id = '' } = useParams();
  const accountId = useAuth().session!.account.id;
  const snapshot = usePurchaseDraft();
  const [restored] = useState(() => {
    const current = snapshot.current;
    return current?.kind === 'edit' && current.accountId === accountId && current.purchaseId === id ? current : null;
  });
  const returnToList = usePurchaseReturnTo(), navigate = useNavigate(), guard = useUnsavedChanges(), client = useQueryClient();
  const detailPath = purchaseDetailPath(id, returnToList);
  const query = useQuery({ queryKey: ['purchases', 'detail', id], queryFn: ({ signal }) => getPurchase(id, signal) });
  const record = query.isError ? undefined : query.data?.data;
  const initial = useRef<{ draft: PurchaseDraft; version: number } | null>(restored?.initial ?? null);
  const [draft, setDraft] = useState<PurchaseDraft | null>(restored?.draft ?? null);
  const [problems, setProblems] = useState<ContractProblem[]>([]);
  const [submitted, setSubmitted] = useState(restored?.submitted ?? false);
  // Campos que otra persona también cambió, tras traer lo que guardó; el aviso se muestra hasta el siguiente intento de guardar.
  const [conflicts, setConflicts] = useState<string[]>(restored?.conflicts ?? []), [merged, setMerged] = useState(conflicts.length > 0);
  const saved = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (!record || initial.current) return;
    initial.current = { draft: copyOf(record), version: record.version };
    setDraft(initial.current.draft);
  }, [record]);
  const mutation = useMutation({ mutationFn: (input: Parameters<typeof updatePurchase>[1]) => updatePurchase(id, input), onSuccess: result => {
    if (!active.current) return;
    saved.current = true; snapshot.current = null;
    client.setQueryData(['purchases', 'detail', id], result);
    void client.invalidateQueries({ queryKey: ['purchases'] });
    toast.success('Cambios guardados', { description: `Solicitud ${result.data.record.requestNumber}` });
    guard.leave(() => navigate(detailPath, { replace: true, state: { purchasesReturnTo: returnToList } }));
  } });
  const refresh = useMutation({ mutationFn: () => getPurchase(id, new AbortController().signal), onSuccess: result => {
    if (!active.current || !draft || !initial.current) return;
    const current = copyOf(result.data), next = mergeDraft(initial.current.draft, draft, current);
    initial.current = { draft: current, version: result.data.version };
    client.setQueryData(['purchases', 'detail', id], result);
    setDraft(next.draft); setConflicts(next.conflicts); setMerged(true); setProblems([]); mutation.reset();
    remember(next.draft, submitted, next.conflicts);
  } });
  const busy = mutation.isPending || refresh.isPending, changedElsewhere = errorCode(mutation.error) === 'VERSION_CONFLICT';
  const dirty = !!draft && !!initial.current && JSON.stringify(draft) !== JSON.stringify(initial.current.draft);
  useProtectUnsavedChanges(dirty && !saved.current, mutation.isPending, () => { snapshot.current = null; });
  function remember(next: PurchaseDraft, wasSubmitted: boolean, both = conflicts) {
    if (initial.current) snapshot.current = { kind: 'edit', accountId, purchaseId: id, draft: next, initial: initial.current, submitted: wasSubmitted, conflicts: both };
  }
  function back(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    guard.request(() => navigate(detailPath, { state: { purchasesReturnTo: returnToList } }), event.currentTarget);
  }
  return <form className="purchase-records purchase-entry admin-fill" noValidate aria-busy={busy} onSubmit={event => {
    event.preventDefault();
    if (!record || !draft || !initial.current || busy || !dirty) return;
    const payload = preparePayload(draft), errors = payloadProblems(payload);
    setProblems(errors); if (errors.length) return;
    remember(draft, true);
    setSubmitted(true); setMerged(false); mutation.mutate({ expectedVersion: initial.current.version, ...payload });
  }}>
    <div className="purchase-page-heading"><BackTitle to={detailPath} label="Volver a la compra" title="Editar compra" onClick={back}><p>Corrige la copia guardada en Cenit; en Oracle no cambia nada.</p></BackTitle></div>
    {query.isError ? <PurchaseReadError error={query.error} returnTo={returnToList} onRetry={() => { void query.refetch(); }} />
      : record?.source === 'contract_example' ? <div className="purchase-state"><p>Este registro no se puede editar.</p><Link className="cenit-button" to={detailPath} state={{ purchasesReturnTo: returnToList }}>Volver a la compra</Link></div> : <>
        {mutation.isError && !refresh.isPending && <SaveNotice>{changedElsewhere ? <>
          <p>El registro cambió mientras lo editabas: otra persona guardó antes que tú. Trae los datos nuevos; lo que escribiste se conserva y nada se guarda todavía.</p>
          {refresh.isError && <p>{refresh.error.message}</p>}
          <button className="cenit-button" type="button" onClick={() => refresh.mutate()}>Traer los datos nuevos</button>
        </> : <p>{mutation.error.message} Tus cambios siguen aquí.</p>}</SaveNotice>}
        {merged && !busy && <SaveNotice key={initial.current?.version} tone="info"><p>{conflicts.length
          ? <>Ya tienes los datos nuevos. Otra persona también cambió {listed.format(conflicts.map(purchaseProblemLabel))}: revisa {conflicts.length === 1 ? 'ese campo' : 'esos campos'} antes de guardar.</>
          : dirty ? 'Ya tienes los datos nuevos y tus cambios siguen aquí. Revisa y guarda.' : 'Ya tienes los datos nuevos: la compra quedó igual a lo que escribiste.'}</p></SaveNotice>}
        {record && draft ? <RecordForm purchaseId={id} heading={`Solicitud ${record.record.requestNumber}`} draft={draft} problems={problems} disabled={busy} submitted={submitted}
          conflicts={conflicts.length && initial.current ? { paths: conflicts, saved: initial.current.draft } : undefined}
          onChange={next => { remember(next, submitted); setDraft(next); setProblems([]); mutation.reset(); }}
          actions={<button className="cenit-button cenit-button--primary" type="submit" disabled={!dirty || busy}><CheckIcon size={16} weight="bold" aria-hidden="true" />{mutation.isPending ? 'Guardando cambios…' : 'Guardar cambios'}</button>} /> : <PurchaseEditSkeleton />}
      </>}
  </form>;
}

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { toast } from 'sonner';
import { emptyDraft, type ContractProblem, type PurchaseDraft, type RecordSources } from '@cenit/contracts/purchases';
import { createPurchase } from '../api/purchases.js';
import { RecordForm } from '../components/RecordForm.js';
import { SaveNotice } from '../components/SaveNotice.js';
import { BackTitle } from '../../../shared/components/BackTitle.js';
import { useAuth } from '../../acceso/model/session.js';
import { usePurchaseDraft } from '../model/drafts.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { usePurchaseReturnTo } from '../model/location.js';
import { payloadProblems, preparePayload, todayInSantiago } from '../model/submit.js';
import { normalizeDraft } from '../model/normalize.js';
import '../records.css';

const fresh = (): PurchaseDraft => { const draft = normalizeDraft(emptyDraft()); draft.record.recordDate = todayInSantiago(); return draft; };

export function PurchaseCreate() {
  const snapshot = usePurchaseDraft(), guard = useUnsavedChanges(), client = useQueryClient();
  const returnTo = usePurchaseReturnTo(), navigate = useNavigate(), accountId = useAuth().session!.account.id;
  const [restored] = useState(() => snapshot.current?.accountId === accountId && snapshot.current.kind === 'create' ? snapshot.current : null);
  const [initial, setInitial] = useState(fresh);
  const [draft, setDraft] = useState<PurchaseDraft>(() => restored?.draft ?? initial);
  const [sources, setSources] = useState<RecordSources>({});
  const [operationId, setOperationId] = useState(() => restored?.operationId ?? crypto.randomUUID());
  const [submitted, setSubmitted] = useState(() => restored?.submitted ?? false);
  const [problems, setProblems] = useState<ContractProblem[]>([]);
  const form = useRef<HTMLFormElement>(null), focusFirst = useRef(false);
  const another = useRef(false), saved = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { if (!saved.current) snapshot.current = { kind: 'create', accountId, draft, operationId, submitted }; }, [accountId, draft, operationId, submitted, snapshot]);
  const mutation = useMutation({ mutationFn: createPurchase, onSuccess: result => {
    if (!active.current) return;
    void client.invalidateQueries({ queryKey: ['purchases'] });
    toast.success('Compra guardada', { description: `Solicitud ${result.data.record.requestNumber}` });
    if (another.current) {
      const next = fresh(); setInitial(next); setDraft(next); setSources({}); setOperationId(crypto.randomUUID()); setSubmitted(false); setProblems([]);
      focusFirst.current = true;
      return;
    }
    saved.current = true; snapshot.current = null;
    guard.leave(() => navigate(`/administracion/compras/${result.data.id}`, { replace: true, state: { purchasesReturnTo: returnTo } }));
  } });
  // «Guardar y registrar otra»: los campos se habilitan al terminar el envío; recién ahí se vuelve al primero.
  useEffect(() => {
    if (mutation.isPending || !focusFirst.current) return;
    focusFirst.current = false;
    form.current?.closest('.admin-content')?.scrollTo({ top: 0 });
    form.current?.querySelector<HTMLElement>('#purchase-record-requestNumber')?.focus();
  }, [mutation.isPending]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useProtectUnsavedChanges(dirty && !saved.current, mutation.isPending, () => { snapshot.current = null; });
  function submit(more: boolean) {
    if (mutation.isPending) return;
    const payload = preparePayload(draft), errors = payloadProblems(payload);
    setProblems(errors); if (errors.length) return;
    another.current = more; setSubmitted(true); mutation.mutate({ operationId, origin: { type: 'manual' }, ...payload });
  }
  return <form ref={form} className="purchase-records purchase-entry admin-fill" noValidate aria-busy={mutation.isPending} onSubmit={event => { event.preventDefault(); submit(false); }}>
    <div className="purchase-page-heading"><BackTitle to={returnTo} label="Volver al registro" title="Registrar a mano"
      onClick={event => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); guard.request(() => navigate(returnTo), event.currentTarget); }}>
      <p>Los mismos datos de tu planilla. Cenit completa lo que puede a partir de lo que escribes.</p></BackTitle></div>
    {mutation.isError && <SaveNotice><p>{mutation.error.message} Tus datos siguen aquí.</p></SaveNotice>}
    <RecordForm heading="La fila que se guardará" draft={draft} sources={sources} problems={problems} disabled={mutation.isPending} submitted={submitted}
      onChange={(next, nextSources) => { setDraft(next); setSources(nextSources); setProblems([]); mutation.reset(); }}
      note="Completa Fecha, Nº Documento, Detalle, Monto y Documento. Los códigos se pueden completar después."
      actions={<>
        <button className="cenit-button cenit-button--primary" type="submit" disabled={mutation.isPending}><CheckIcon size={16} weight="bold" aria-hidden="true" />{mutation.isPending ? 'Guardando…' : 'Guardar compra'}</button>
        <button className="cenit-button" type="button" disabled={mutation.isPending} onClick={() => submit(true)}>Guardar y registrar otra</button>
      </>} />
  </form>;
}

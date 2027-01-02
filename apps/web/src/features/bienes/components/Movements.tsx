import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowUUpLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowUUpLeft';
import type { AssetDetail } from '@cenit/contracts/assets';
import { annulDelivery, annulLoan, relocateAsset, returnLoan } from '../api/assets.js';
import { today } from '../model/labels.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { DateField } from '../../../shared/components/DateField.js';
import { HttpError } from '../../../shared/lib/http.js';
import { nullable } from './AssetsUi.js';
import { Combobox } from '../../../shared/components/Combobox.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const message = (cause: unknown) => cause instanceof HttpError ? cause.message : 'No pudimos registrar el movimiento.';

/** Registra la devolución de un préstamo; la confirmación se abre junto al botón. */
export function ReturnLoanButton({ loanId, number, loanedOn, icon = false, primary = false }: { loanId: string; number: string; loanedOn: string; icon?: boolean; primary?: boolean }) {
  const button = useRef<HTMLButtonElement>(null), client = useQueryClient();
  const [open, setOpen] = useState(false), [date, setDate] = useState(today()), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setError('Indica la fecha de devolución.'); return; }
    if (date < loanedOn) { setError('La devolución no puede ser anterior al préstamo.'); return; }
    if (date > today()) { setError('La devolución no puede tener una fecha futura.'); return; }
    setBusy(true); setError('');
    try {
      await returnLoan(loanId, { returnedOn: date, note: nullable(note) });
      await client.invalidateQueries({ queryKey: ['assets'] });
      setOpen(false); toast.success('Devolución registrada', { description: `El préstamo ${number} quedó cerrado.` });
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  return <>
    <button ref={button} type="button" className={icon ? 'data-action' : `cenit-button${primary ? ' cenit-button--primary' : ''}`} aria-label={icon ? 'Registrar devolución' : undefined} data-hint={icon ? 'Registrar devolución' : undefined}
      onClick={() => { setDate(today()); setNote(''); setError(''); setOpen(true); }}><ArrowUUpLeftIcon size={15} aria-hidden="true" />{!icon && 'Registrar devolución'}</button>
    <ContextualConfirm open={open} origin={button.current} wide title={`Registrar devolución del préstamo ${number}`} description="El bien queda disponible otra vez con su responsable y ubicación."
      confirmLabel="Registrar" cancelLabel="Cancelar" busy={busy} busyLabel="Registrando…" onCancel={() => setOpen(false)} onConfirm={() => { void confirm(); }}>
      <div className="assets-field" style={{ marginTop: 14 }}><label htmlFor={`return-${loanId}`}>Fecha de devolución</label>
        <DateField id={`return-${loanId}`} label="Fecha de devolución" value={date} onValueChange={setDate} onValidationError={setError} /></div>
      <div className="assets-field" style={{ marginTop: 10 }}><label htmlFor={`return-note-${loanId}`}>Observación <small>(opcional)</small></label>
        <input {...noAutofill('return-note')} id={`return-note-${loanId}`} className="cenit-input" value={note} maxLength={500} placeholder="Estado del bien al volver" onChange={event => setNote(event.target.value)} /></div>
      {error && <p className="cenit-dialog-error" role="alert">{error}</p>}
    </ContextualConfirm>
  </>;
}

/** Anula una entrega o un préstamo registrado por error; pide el motivo, que queda en el historial de cada bien. */
export function AnnulButton({ type, id, number }: { type: 'delivery' | 'loan'; id: string; number: string }) {
  const button = useRef<HTMLButtonElement>(null), client = useQueryClient(), delivery = type === 'delivery';
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    if (!reason.trim()) { setError('Escribe por qué se anula.'); return; }
    setBusy(true); setError('');
    try {
      await (delivery ? annulDelivery : annulLoan)(id, reason.trim());
      await client.invalidateQueries({ queryKey: ['assets'] });
      setOpen(false); toast.success(delivery ? 'Entrega anulada' : 'Préstamo anulado', { description: delivery ? 'Los bienes volvieron a como estaban antes de esta entrega.' : 'El bien está disponible otra vez.' });
    } catch (cause) { setError(cause instanceof HttpError ? cause.message : 'No pudimos anular el documento.'); } finally { setBusy(false); }
  }
  return <>
    <button ref={button} type="button" className="cenit-button" onClick={() => { setReason(''); setError(''); setOpen(true); }}>{delivery ? 'Anular entrega' : 'Anular préstamo'}</button>
    <ContextualConfirm open={open} origin={button.current} wide destructive title={delivery ? `Anular la entrega ${number}` : `Anular el préstamo ${number}`}
      description={delivery ? 'Úsalo si se registró por error. Los bienes vuelven a su responsable y ubicación anteriores, y el número no se reutiliza. Los que se agregaron con esta entrega siguen en el inventario, sin responsable.'
        : 'Úsalo si se registró por error. El bien queda disponible y el número no se reutiliza. Si el bien ya volvió, registra su devolución.'}
      confirmLabel="Anular" cancelLabel="Cancelar" busy={busy} busyLabel="Anulando…" onCancel={() => setOpen(false)} onConfirm={() => { void confirm(); }}>
      <div className="assets-field" style={{ marginTop: 14 }}><label htmlFor={`annul-${id}`}>Motivo</label>
        <input {...noAutofill('annul-reason')} id={`annul-${id}`} className="cenit-input" value={reason} maxLength={500} placeholder="Por ejemplo: se eligió otra persona" onChange={event => setReason(event.target.value)} /></div>
      {error && <p className="cenit-dialog-error" role="alert">{error}</p>}
    </ContextualConfirm>
  </>;
}

/** Cambia la ubicación del bien y deja el movimiento en su trazabilidad. */
export function RelocateButton({ asset, locations }: { asset: AssetDetail; locations: string[] }) {
  const button = useRef<HTMLButtonElement>(null), client = useQueryClient();
  const [open, setOpen] = useState(false), [location, setLocation] = useState(''), [date, setDate] = useState(today()), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    if (!location.trim()) { setError('Escribe la nueva ubicación.'); return; }
    if (location.trim() === asset.location) { setError('El bien ya está en esa ubicación.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { setError('Indica la fecha del cambio.'); return; }
    setBusy(true); setError('');
    try {
      await relocateAsset(asset.id, { expectedVersion: asset.version, location: location.trim(), occurredOn: date, note: nullable(note) });
      await client.invalidateQueries({ queryKey: ['assets'] });
      setOpen(false); toast.success('Ubicación actualizada', { description: `${asset.code} está ahora en ${location.trim()}.` });
    } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  return <>
    <button ref={button} type="button" className="cenit-button"
      onClick={() => { setLocation(''); setDate(today()); setNote(''); setError(''); setOpen(true); }}><ArrowsLeftRightIcon size={14} aria-hidden="true" />Cambiar ubicación</button>
    <ContextualConfirm open={open} origin={button.current} wide title="Cambiar ubicación" description={`Hoy está en ${asset.location}. El cambio queda anotado en el historial del bien.`}
      confirmLabel="Guardar ubicación" cancelLabel="Cancelar" busy={busy} busyLabel="Guardando…" onCancel={() => setOpen(false)} onConfirm={() => { void confirm(); }}>
      <div className="assets-field" style={{ marginTop: 14 }}><label htmlFor="relocate-place">Nueva ubicación</label>
        <Combobox id="relocate-place" className="cenit-input" value={location} maxLength={255} placeholder="Recinto, pabellón o unidad" onValueChange={setLocation}
          options={locations.filter(place => place !== asset.location).map(place => ({ value: place }))} /></div>
      <div className="assets-field" style={{ marginTop: 10 }}><label htmlFor="relocate-date">Fecha del cambio</label><DateField id="relocate-date" label="Fecha del cambio" value={date} onValueChange={setDate} onValidationError={setError} /></div>
      <div className="assets-field" style={{ marginTop: 10 }}><label htmlFor="relocate-note">Motivo <small>(opcional)</small></label>
        <input {...noAutofill('relocate-note')} id="relocate-note" className="cenit-input" value={note} maxLength={500} onChange={event => setNote(event.target.value)} /></div>
      {error && <p className="cenit-dialog-error" role="alert">{error}</p>}
    </ContextualConfirm>
  </>;
}

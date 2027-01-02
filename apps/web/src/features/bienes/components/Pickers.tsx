import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { ReceiptIcon } from '@phosphor-icons/react/dist/csr/Receipt';
import type { AssetListItem, Person } from '@cenit/contracts/assets';
import { createPerson, listAssets, listPeople } from '../api/assets.js';
import { brandLine, statuses } from '../model/labels.js';
import { Avatar, PersonFields, nullable, personError, type PersonDraft } from './AssetsUi.js';
import { HttpError } from '../../../shared/lib/http.js';
import { displayDate } from '../../../shared/lib/dates.js';
import { companyName, sentenceCase } from '../../../shared/lib/text-case.js';
import { listPurchases } from '../../compras/api/purchases.js';
import { amountLabel } from '../../compras/model/fields.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

function useDebounced(value: string, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(value), delay); return () => window.clearTimeout(timer); }, [value, delay]);
  return debounced;
}

// Combobox accesible con resultados del servidor: flechas, Enter y Escape; la última opción puede ser una acción.
function Combo<T>({ id, label, placeholder, text, setText, results, loading, render, disabled, onPick, extra, error }: {
  id: string; label: string; placeholder: string; text: string; setText: (value: string) => void; results: T[]; loading: boolean;
  render: (item: T) => { key: string; content: ReactNode; disabled?: boolean }; disabled?: boolean; onPick: (item: T) => void;
  extra?: { label: ReactNode; run: () => void }; error?: string;
}) {
  const listId = useId(), [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const options = results.map(render), count = options.length + (extra ? 1 : 0);
  const shown = open && text.trim().length >= 2;
  function choose(index: number) {
    if (index === options.length && extra) { extra.run(); setOpen(false); return; }
    const item = results[index];
    if (item !== undefined && !options[index]!.disabled) { onPick(item); setOpen(false); }
  }
  return <div className="assets-field">
    <label htmlFor={id}>{label}</label>
    <div className="assets-combo">
      <MagnifyingGlassIcon size={16} aria-hidden="true" />
      <input {...noAutofill(id)} id={id} className="cenit-input" type="search" value={text} placeholder={placeholder} spellCheck={false} disabled={disabled}
        role="combobox" aria-expanded={shown} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={shown && count ? `${listId}-${active}` : undefined}
        aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => { setText(event.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={event => {
          // Sin lista a la vista, Escape borraría lo escrito: es lo que hace el navegador en un campo de búsqueda.
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return; }
          // Mientras busca, Enter elegiría un resultado anterior o «agregar como nueva» a quien ya está en la lista.
          if (event.key === 'Enter' && shown && loading) { event.preventDefault(); return; }
          if (!shown || !count) { if (event.key === 'ArrowDown') setOpen(true); return; }
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive((active + 1) % count); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((active - 1 + count) % count); }
          else if (event.key === 'Enter') { event.preventDefault(); choose(active); }
        }} />
      {shown && <ul id={listId} role="listbox" aria-label={label} className="assets-options">
        {loading && !options.length && <li className="assets-options__note" role="presentation">Buscando…</li>}
        {!loading && !options.length && <li className="assets-options__note" role="presentation">Sin coincidencias.</li>}
        {options.map((option, index) => <li key={option.key} id={`${listId}-${index}`} role="option" aria-selected={index === active} aria-disabled={option.disabled || undefined}
          onMouseDown={event => { event.preventDefault(); choose(index); }} onMouseEnter={() => setActive(index)}>{option.content}</li>)}
        {extra && <li id={`${listId}-${options.length}`} role="option" aria-selected={active === options.length} className="assets-options__add"
          onMouseDown={event => { event.preventDefault(); choose(options.length); }} onMouseEnter={() => setActive(options.length)}><UserPlusIcon size={16} aria-hidden="true" /><div><span>{extra.label}</span></div></li>}
      </ul>}
    </div>
    {error && <p className="assets-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

const personDetail = (person: Person) => [person.rut, person.position, person.unit].filter(Boolean).join(' · ');
export function PersonCard({ person, action }: { person: Person; action?: ReactNode }) {
  return <div className="assets-picked">
    <Avatar name={person.name} inactive={!person.active} />
    <div><strong>{person.name}</strong><span className="assets-sub">{personDetail(person) || 'Sin RUT, cargo ni unidad registrados'}</span>
      {!person.active && <span className="assets-sub" style={{ color: 'var(--color-warning)' }}>Ya no pertenece a la institución</span>}</div>
    {action}
  </div>;
}

/** Elige a una persona de la lista de responsables o la agrega en el momento. Quien ya no pertenece no se puede elegir. */
export function PersonPicker({ id, label, value, onChange, error, onPending }: { id: string; label: string; value: Person | null; onChange: (person: Person | null) => void; error?: string;
  /** Hay un nombre escrito o una persona nueva sin agregar: todavía no se eligió a nadie. */
  onPending?: (pending: boolean) => void }) {
  const [text, setText] = useState(''), q = useDebounced(text.trim());
  const [draft, setDraft] = useState<PersonDraft | null>(null);
  const [saving, setSaving] = useState(false), [saveError, setSaveError] = useState('');
  const pending = !value && (!!text.trim() || !!draft), notify = useRef(onPending);
  notify.current = onPending;
  useEffect(() => { notify.current?.(pending); }, [pending]);
  const client = useQueryClient();
  const results = useQuery({ queryKey: ['assets', 'people', 'search', q], queryFn: ({ signal }) => listPeople({ q }, signal), enabled: q.length >= 2 && !value, placeholderData: keepPreviousData });
  if (value) return <div className="assets-field"><span style={{ color: 'var(--color-ink-label)', fontSize: 13, fontWeight: 500 }}>{label}</span>
    <PersonCard person={value} action={<button type="button" className="cenit-button cenit-button--quiet" onClick={() => onChange(null)}>Cambiar</button>} /></div>;
  async function save() {
    if (!draft) return;
    const problem = personError(draft);
    if (problem) { setSaveError(problem); return; }
    setSaving(true); setSaveError('');
    try {
      const person = await createPerson({ name: draft.name.trim(), rut: nullable(draft.rut), unit: nullable(draft.unit), position: nullable(draft.position) });
      void client.invalidateQueries({ queryKey: ['assets'] });
      setDraft(null); setText(''); onChange(person);
    } catch (cause) { setSaveError(cause instanceof HttpError ? cause.message : 'No pudimos agregar a la persona.'); } finally { setSaving(false); }
  }
  return <div>
    <Combo id={id} label={label} placeholder="Busca por nombre, RUT, cargo o unidad" text={text} setText={setText} error={error}
      results={text.trim().length >= 2 ? results.data ?? [] : []} loading={results.isFetching || q !== text.trim()}
      render={person => ({ key: person.id, disabled: !person.active, content: <><Avatar name={person.name} inactive={!person.active} /><div><span>{person.name}</span><small>{person.active ? personDetail(person) || 'Sin datos adicionales' : 'Ya no pertenece a la institución'}</small></div></> })}
      onPick={person => { setText(''); onChange(person); }}
      extra={{ label: `Agregar «${text.trim()}» como persona nueva`, run: () => { setSaveError(''); setDraft({ name: text.trim(), rut: '', unit: '', position: '' }); } }} />
    {draft && <div className="assets-newperson" role="group" aria-label="Persona nueva">
      <p>Persona nueva</p>
      <div className="assets-grid">
        <PersonFields id={id} draft={draft} onChange={setDraft} />
      </div>
      {saveError && <p className="assets-error" role="alert">{saveError}</p>}
      <div><button type="button" className="cenit-button" disabled={saving} onClick={() => { void save(); }}>{saving ? 'Agregando…' : 'Agregar persona'}</button><button type="button" className="cenit-button cenit-button--quiet" onClick={() => setDraft(null)}>Cancelar</button></div>
    </div>}
  </div>;
}

/** Busca en el inventario por código, serie o descripción. `forLoan` excluye los bienes ya prestados. */
export function AssetPicker({ id, label, exclude, onPick, forLoan = false, disabled, error }: {
  id: string; label: string; exclude: string[]; onPick: (asset: AssetListItem) => void; forLoan?: boolean; disabled?: boolean; error?: string;
}) {
  const [text, setText] = useState(''), q = useDebounced(text.trim());
  const results = useQuery({ queryKey: ['assets', 'pick', q, forLoan], queryFn: ({ signal }) => listAssets({ q, page: 1, pageSize: 8, available: forLoan ? 'loan' : undefined }, signal), enabled: q.length >= 2, placeholderData: keepPreviousData });
  const items = (results.data?.data ?? []).filter(asset => !exclude.includes(asset.id));
  return <Combo id={id} label={label} placeholder="Busca en el inventario por código, serie, descripción o marca" text={text} setText={setText} disabled={disabled} error={error}
    results={items} loading={results.isFetching || q !== text.trim()}
    render={asset => ({ key: asset.id, disabled: !forLoan && !!asset.loan, content: <div>
      <span><b className="assets-num" style={{ fontWeight: 500 }}>{asset.code}</b> · {asset.description}</span>
      <small>{[brandLine(asset), asset.serialNumber && `Serie ${asset.serialNumber}`].filter(Boolean).join(' · ')}</small>
      <small>{asset.loan ? `En préstamo a ${asset.loan.borrowerName}; registra la devolución antes de entregarlo` : asset.custodian ? `Hoy con ${asset.custodian.name}` : statuses[asset.status].label}</small>
    </div> })}
    onPick={asset => { setText(''); onPick(asset); }} />;
}

export type LinkedPurchase = { id: string; requestNumber: string; description: string; provider?: string | null; totalAmount?: string | null; recordDate?: string };
const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
const purchaseLine = (purchase: LinkedPurchase) => [purchase.provider ? companyName(purchase.provider) : null,
  purchase.totalAmount ? amountLabel(purchase.totalAmount) : null, purchase.recordDate ? displayDate(purchase.recordDate) : null].filter(Boolean).join(' · ');

/**
 * Busca la compra por número de solicitud, proveedor, detalle o RUT, y se pueden combinar palabras («dell notebook 2026»).
 * El servidor busca la palabra más larga con letras (o el número/RUT si no hay); las demás se cotejan aquí contra número, proveedor, detalle, fecha y monto.
 */
export function PurchasePicker({ id, label, value, onChange, text, setText, error }: {
  id: string; label: string; value: LinkedPurchase | null; onChange: (purchase: LinkedPurchase | null) => void; text: string; setText: (value: string) => void; error?: string;
}) {
  // El servidor recibe una palabra (con pausa); lo demás se filtra al instante sobre los últimos resultados, que se conservan al borrar o seguir escribiendo.
  const serverWord = (value: string) => [...plain(value).split(/\s+/).filter(Boolean)].sort((a, b) => Number(!/[a-zñ]/.test(a)) - Number(!/[a-zñ]/.test(b)) || b.length - a.length)[0] ?? '';
  const server = serverWord(useDebounced(text.trim()));
  const results = useQuery({ queryKey: ['assets', 'purchase-lookup', server], enabled: server.length >= 2 && !value, placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => ({ word: server, data: (await listPurchases(1, signal, { q: server }, { sort: 'dateDesc', pageSize: 100 })).data }) });
  const words = plain(text.trim()).split(/\s+/).filter(Boolean), fetched = results.data;
  const matches = !fetched ? [] : fetched.data.filter(record => {
    const haystack = plain([record.requestNumber, record.provider ?? '', record.description, displayDate(record.recordDate), record.totalAmount ?? '', amountLabel(record.totalAmount)].join(' '));
    // La palabra que buscó el servidor puede coincidir por RUT, que no viene en la lista.
    return words.every(word => haystack.includes(word) || fetched.word.startsWith(word) || word.startsWith(fetched.word));
  }).slice(0, 8);
  if (value) return <div className="assets-field"><span style={{ color: 'var(--color-ink-label)', fontSize: 13, fontWeight: 500 }}>{label}</span>
    <div className="assets-picked">
      <span className="assets-icon assets-icon--sm" aria-hidden="true"><ReceiptIcon size={18} weight="duotone" /></span>
      <div><strong>N° {value.requestNumber}</strong><span className="assets-sub">{sentenceCase(value.description)}</span>{purchaseLine(value) && <span className="assets-sub">{purchaseLine(value)}</span>}</div>
      <button type="button" className="cenit-button cenit-button--quiet" onClick={() => onChange(null)}>Cambiar</button>
    </div></div>;
  return <Combo id={id} label={label} placeholder="Busca por N° de solicitud, proveedor, detalle o RUT" text={text} setText={setText} error={error}
    results={matches} loading={results.isFetching || serverWord(text.trim()) !== server}
    render={record => ({ key: record.id, content: <><span className="assets-icon assets-icon--sm" aria-hidden="true"><ReceiptIcon size={18} weight="duotone" /></span>
      <div><span>N° {record.requestNumber} · {sentenceCase(record.description)}</span><small>{purchaseLine(record)}</small></div></> })}
    onPick={record => { setText(''); onChange(record); }} />;
}

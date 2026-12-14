import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { UserMinusIcon } from '@phosphor-icons/react/dist/csr/UserMinus';
import { UserCheckIcon } from '@phosphor-icons/react/dist/csr/UserCheck';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import type { PeopleQuery, Person } from '@cenit/contracts/assets';
import { createPerson, listPeople, setPersonStatus } from '../api/assets.js';
import { LoadState, TextField, nullable } from '../components/AssetsUi.js';
import { DataList, StatePill, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { groupName, groupRows, initialLetter } from '../../../shared/lib/list-groups.js';
import { initials } from '../../../shared/lib/initials.js';
import { useListParams } from './Deliveries.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { HttpError } from '../../../shared/lib/http.js';
import { displayDate } from '../../../shared/lib/dates.js';
import '../assets.css';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

type View = NonNullable<PeopleQuery['status']>;
const views: { value: View; label: string }[] = [{ value: 'all', label: 'Todas' }, { value: 'review', label: 'Por revisar' }, { value: 'active', label: 'Vigentes' }, { value: 'inactive', label: 'Ya no pertenecen' }];

/** Cambia la vigencia de una persona. Quien ya no pertenece conserva sus bienes hasta entregarlos a otra persona. */
function StatusButton({ person }: { person: Person }) {
  const button = useRef<HTMLButtonElement>(null), client = useQueryClient();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    setBusy(true); setError('');
    try {
      await setPersonStatus(person.id, !person.active);
      await client.invalidateQueries({ queryKey: ['assets'] });
      setOpen(false);
      toast.success(person.active ? 'Marcada como «ya no pertenece»' : 'Marcada como vigente', { description: person.active && person.assetCount ? 'Sus bienes quedaron por revisar. Entrégalos a otra persona.' : undefined });
    } catch (cause) { setError(cause instanceof HttpError ? cause.message : 'No pudimos guardar el cambio.'); } finally { setBusy(false); }
  }
  return <>
    <button ref={button} type="button" className="data-action" aria-label={person.active ? 'Ya no pertenece' : 'Volver a vigente'} data-hint={person.active ? 'Ya no pertenece' : 'Volver a vigente'} onClick={() => { setError(''); setOpen(true); }}>
      {person.active ? <UserMinusIcon size={16} aria-hidden="true" /> : <UserCheckIcon size={16} aria-hidden="true" />}</button>
    <ContextualConfirm open={open} origin={button.current} caution={person.active} title={person.active ? `¿${person.name} ya no pertenece a la institución?` : `¿${person.name} vuelve a estar vigente?`}
      description={person.active ? (person.assetCount ? `Sus ${person.assetCount} bienes quedarán «por revisar» hasta que los entregues a otra persona.` : 'No podrá recibir nuevas entregas ni préstamos.') : 'Podrá volver a recibir entregas y préstamos.'}
      confirmLabel={person.active ? 'Sí, ya no pertenece' : 'Sí, está vigente'} cancelLabel="Cancelar" busy={busy} busyLabel="Guardando…" onCancel={() => setOpen(false)} onConfirm={() => { void confirm(); }}>
      {error && <p className="cenit-dialog-error" role="alert">{error}</p>}
    </ContextualConfirm>
  </>;
}

export function AddPerson() {
  const button = useRef<HTMLButtonElement>(null), client = useQueryClient();
  const [open, setOpen] = useState(false), [draft, setDraft] = useState({ name: '', rut: '', unit: '', position: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function confirm() {
    if (!draft.name.trim()) { setError('Escribe el nombre completo.'); return; }
    setBusy(true); setError('');
    try {
      await createPerson({ name: draft.name.trim(), rut: nullable(draft.rut), unit: nullable(draft.unit), position: nullable(draft.position) });
      await client.invalidateQueries({ queryKey: ['assets'] });
      setOpen(false); toast.success('Persona agregada', { description: draft.name.trim() });
    } catch (cause) { setError(cause instanceof HttpError ? cause.message : 'No pudimos agregar a la persona.'); } finally { setBusy(false); }
  }
  return <>
    <button ref={button} type="button" className="cenit-button cenit-button--primary" onClick={() => { setDraft({ name: '', rut: '', unit: '', position: '' }); setError(''); setOpen(true); }}><UserPlusIcon size={16} aria-hidden="true" />Agregar persona</button>
    <ContextualConfirm open={open} origin={button.current} wide title="Agregar persona" description="Podrá recibir bienes en entregas y préstamos." confirmLabel="Agregar" cancelLabel="Cancelar" busy={busy} busyLabel="Agregando…" onCancel={() => setOpen(false)} onConfirm={() => { void confirm(); }}>
      <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
        <TextField id="person-name" label="Nombre completo" value={draft.name} onChange={name => setDraft({ ...draft, name })} />
        <TextField id="person-rut" label="RUT" optional value={draft.rut} onChange={rut => setDraft({ ...draft, rut })} placeholder="12.345.678-9" />
        <TextField id="person-unit" label="Unidad" optional value={draft.unit} onChange={unit => setDraft({ ...draft, unit })} />
        <TextField id="person-position" label="Cargo" optional value={draft.position} onChange={position => setDraft({ ...draft, position })} />
      </div>
      {error && <p className="cenit-dialog-error" role="alert">{error}</p>}
    </ContextualConfirm>
  </>;
}

export function People() {
  const list = useListParams();
  const view = views.some(item => item.value === list.params.get('estado')) ? list.params.get('estado') as View : 'all';
  const query = useQuery({ queryKey: ['assets', 'people', 'list', list.q, view], queryFn: ({ signal }) => listPeople({ q: list.q || undefined, status: view }, signal) });
  const people = query.data;
  const columns: DataColumn<Person>[] = [
    { key: 'person', header: 'Persona', lead: true, track: 'minmax(0, 1.3fr)', rowHeader: true, cell: person => <span className="data-person" title={person.name}><span className={`data-avatar${person.active ? '' : ' data-avatar--off'}`} aria-hidden="true">{initials(person.name)}</span>
      <TwoLines main={person.name} sub={[person.rut ?? 'Sin RUT', person.inactiveSince && `desde el ${displayDate(person.inactiveSince)}`].filter(Boolean).join(' · ')} /></span> },
    { key: 'unit', header: 'Unidad y cargo', cell: person => <TwoLines main={<span className="data-reason">{person.unit ?? 'Sin unidad'}</span>} sub={person.position ?? 'Sin cargo'} title={[person.unit, person.position].filter(Boolean).join(' · ')} /> },
    { key: 'goods', header: 'Bienes a cargo', track: '112px', align: 'center', cell: person => person.assetCount ? <Link className="data-link" to={`/administracion/bienes?responsable=${person.id}`}>{person.assetCount} {person.assetCount === 1 ? 'bien' : 'bienes'}</Link> : <span className="data-muted">Ninguno</span> },
    // Sólo se marcan las excepciones: quien está vigente no necesita etiqueta.
    { key: 'status', header: 'Situación', track: 'var(--data-pill)', align: 'center', cell: person => person.active ? <span className="data-list__sr">Vigente</span> : <StatePill tone={person.assetCount ? 'warn' : 'muted'} label="Ya no pertenece" /> },
    { key: 'actions', header: 'Acciones', headerHidden: true, track: '72px', align: 'center', cell: person => <span className="data-actions">
      {!person.active && person.assetCount > 0 ? <Link className="data-action" aria-label="Entregar sus bienes" data-hint="Entregar sus bienes" to={`/administracion/bienes/entregas/nueva?desde=${person.id}`}><HandArrowDownIcon size={16} aria-hidden="true" /></Link> : <span />}
      <StatusButton person={person} />
    </span> },
  ];
  // Primero lo que hay que resolver; los vigentes van por inicial.
  const sectionsOf = (list: Person[]) => {
    const part = (key: string, title: string, rows: Person[]) => rows.length ? [{ key, title, aside: rows.length,
      groups: key === 'active' ? groupRows(rows, () => key, person => initialLetter(person.name))[0]!.groups.map(group => ({ ...group, label: groupName(group.key) })) : [{ key, rows }] }] : [];
    return [...part('review', 'Por revisar', list.filter(person => !person.active && person.assetCount > 0)), ...part('active', 'Vigentes', list.filter(person => person.active)),
      ...part('inactive', 'Ya no pertenecen', list.filter(person => !person.active && !person.assetCount))];
  };
  return <>
    <div className="assets-toolbar">
      <div className="assets-segmented" role="group" aria-label="Mostrar personas">{views.map(item => <button key={item.value} type="button" aria-pressed={view === item.value} onClick={() => list.update({ estado: item.value === 'all' ? undefined : item.value })}>{item.label}</button>)}</div>
      <label className="assets-search" role="search"><span className="assets-sr">Buscar personas</span><MagnifyingGlassIcon size={16} aria-hidden="true" />
        <input className="cenit-input" type="search" value={list.text} onChange={event => list.setText(event.target.value)} placeholder="Nombre, RUT, unidad o cargo" {...noAutofill('people')} /></label>
    </div>
    {view === 'review' && <p className="assets-sub" style={{ margin: '-4px 0 12px', fontSize: 13 }}>Personas que ya no pertenecen a la institución pero todavía tienen bienes a cargo. Usa «Entregar sus bienes» para pasarlos a otra persona de una vez.</p>}
    <LoadState query={query} label="las personas" columns={[2, 1.5, 1, 1, 1]} />
    {people && !query.isError && (!people.length ? <div className="cenit-empty cenit-empty--bordered"><span className="cenit-empty__icon"><UsersIcon size={26} aria-hidden="true" /></span>
      <h3>{view === 'review' ? 'No hay responsables por revisar' : 'No encontramos personas'}</h3><p>{view === 'review' ? 'Todos los bienes tienen un responsable vigente.' : 'Agrega a una persona o prueba con otra búsqueda.'}</p></div>
      : <DataList label="Responsables" rail columns={columns} sections={sectionsOf(people)} rowKey={person => person.id} />)}
  </>;
}

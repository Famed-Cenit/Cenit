import { useState, type CSSProperties, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { BooksIcon } from '@phosphor-icons/react/dist/csr/Books';
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { CatalogSummary } from '@cenit/contracts/academic';
import { useAuth } from '../../acceso/model/session.js';
import { Combobox } from '../../../shared/components/Combobox.js';
import { FolderBody, FolderIcon } from '../../../shared/components/Folder.js';
import { FolderDialog } from '../../../shared/components/FolderDialog.js';
import { Select } from '../../../shared/components/Select.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { createCatalog, getCatalog, listCatalogs } from '../api/catalogs.js';
import { catalogLabel } from '../model/catalog-versions.js';
import '../catalog-editor.css';

export const catalogsPath = '/administracion/usuarios/mallas';
export const catalogPath = ({ planId, version }: { planId: string; version: string }) => `${catalogsPath}/${planId}/${version}`;
export const catalogStatus = { published: 'Publicada', draft: 'Borrador' } as const;
const faculty = ['Nutrición y Dietética', 'Medicina', 'Enfermería', 'Kinesiología'];
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function NewCatalog({ catalogs, close }: { catalogs: CatalogSummary[]; close: () => void }) {
  const account = useAuth().session!.account, client = useQueryClient(), navigate = useNavigate();
  const [name, setName] = useState(''), [label, setLabel] = useState(''), [copy, setCopy] = useState(false), [from, setFrom] = useState('0');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const careers = [...new Set([...catalogs.map(item => item.name), ...faculty])].map(value => ({ value }));
  async function send(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const origin = copy ? catalogs[Number(from)] : undefined;
    try {
      const created = await createCatalog({ name: name.trim(), label: label.trim(), ...(origin ? { from: { planId: origin.planId, version: origin.version } } : {}) });
      client.setQueryData(['catalogs', account.id, created.planId, created.version], created);
      void client.invalidateQueries({ queryKey: ['catalogs', account.id], exact: true });
      navigate(catalogPath(created));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos crear la malla.'); setBusy(false); }
  }
  return <form className="ficha" onSubmit={event => { void send(event); }}>
    <header><FolderIcon><BooksIcon weight="fill" /></FolderIcon><div><h2 id="new-catalog">Nueva malla</h2><p>Queda en borrador hasta que la publiques</p></div>
      <button type="button" className="data-action" data-close aria-label="Cerrar" disabled={busy} onClick={close}><XIcon size={15} aria-hidden="true" /></button></header>
    <fieldset disabled={busy}>
      <label className="ficha-field">Carrera<Combobox className="cenit-input" autoFocus required maxLength={200} aria-label="Carrera" placeholder="Elige una o escribe otra" value={name} onValueChange={setName} options={careers} emptyText="Se creará como carrera nueva" /></label>
      <label className="ficha-field">Nombre de la malla<input {...noAutofill('catalog-label')} className="cenit-input" required maxLength={80} placeholder="Malla 2027" value={label} onChange={event => setLabel(event.target.value)} /></label>
      <div role="radiogroup" aria-labelledby="catalog-start"><h3 id="catalog-start">Empezar</h3><div className="ficha-choices">
        <label className="ficha-choice"><input type="radio" name="catalog-start" checked={!copy} onChange={() => setCopy(false)} /><PlusIcon size={24} weight="bold" aria-hidden="true" /><strong>En blanco</strong></label>
        <label className="ficha-choice"><input type="radio" name="catalog-start" checked={copy} disabled={!catalogs.length} onChange={() => setCopy(true)} /><CopyIcon size={24} weight="fill" aria-hidden="true" /><strong>Copiar otra malla</strong></label>
      </div></div>
      {copy && <div className="ficha-field cenit-swap"><span>Malla que se copia</span><Select label="Malla que se copia" value={from} onValueChange={setFrom} options={catalogs.map((item, index) => ({ value: String(index), label: `${item.name} · ${catalogLabel(item.version, item.label)}` }))} /></div>}
    </fieldset>
    {error && <div className="admin-error"><p role="alert">{error}</p></div>}
    <footer><button type="button" className="cenit-button" disabled={busy} onClick={close}>Cancelar</button><button type="submit" className="cenit-button cenit-button--primary" disabled={busy || !name.trim() || !label.trim()}>{busy ? 'Creando…' : 'Crear malla'}</button></footer>
  </form>;
}

/** Mallas de todas las carreras, una carpeta cada una: abierta si está publicada y cerrada mientras es borrador. */
export function CatalogList() {
  const account = useAuth().session!.account, client = useQueryClient();
  const catalogs = useQuery({ queryKey: ['catalogs', account.id], queryFn: ({ signal }) => listCatalogs(signal), retry: false, refetchOnMount: 'always' });
  const [creating, setCreating] = useState(false);
  if (catalogs.isPending) return <><LoadingLabel>Consultando mallas…</LoadingLabel><div className="folder-grid" aria-hidden="true">{[0, 1, 2, 3].map(item => <Skeleton key={item} height="100%" />)}</div></>;
  if (catalogs.isError) return <div className="admin-error"><p role="alert">{catalogs.error.message}</p><button className="cenit-button" onClick={() => { void catalogs.refetch(); }}>Reintentar</button></div>;
  // Se adelanta la consulta al acercarse, para que la carpeta se abra con sus ramos adentro.
  const prepare = ({ planId, version }: CatalogSummary) => void client.prefetchQuery({ queryKey: ['catalogs', account.id, planId, version], queryFn: () => getCatalog({ planId, version }), staleTime: 15_000 });
  return <>
    <nav className="folder-grid" aria-label="Mallas">
      {catalogs.data.map(item => <Link key={`${item.planId}/${item.version}`} className="folder" data-tone={item.status === 'draft' ? 'closed' : undefined} to={catalogPath(item)} onPointerEnter={() => prepare(item)} onFocus={() => prepare(item)}><FolderBody>
        <div className="folder-row folder-row--top"><FolderIcon><GraduationCapIcon weight="fill" /></FolderIcon><span className="folder-title"><strong>{item.name}</strong><span>{catalogLabel(item.version, item.label)}</span></span>
          <span className="catalog-state" data-status={item.status}>{catalogStatus[item.status]}</span></div>
        <div className="catalog-map" aria-hidden="true" style={{ '--rows': Math.max(1, ...item.load) } as CSSProperties}>{item.load.map((count, column) => <span key={column}>{Array.from({ length: count }, (_, row) => <i key={row} />)}</span>)}</div>
        <div className="folder-row folder-row--end"><span className="catalog-facts"><span><strong>{item.courses}</strong>{item.courses === 1 ? 'ramo' : 'ramos'}</span><span><strong>{item.semesters}</strong>{item.semesters === 1 ? 'semestre' : 'semestres'}</span>{item.students > 0 && <span><strong>{item.students}</strong>{item.students === 1 ? 'estudiante' : 'estudiantes'}</span>}</span>
          <PencilSimpleIcon size={22} aria-hidden="true" /></div>
      </FolderBody></Link>)}
      <button type="button" className="catalog-new" onClick={() => setCreating(true)}><span><PlusIcon size={26} weight="bold" aria-hidden="true" /></span><strong>Nueva malla</strong></button>
    </nav>
    <p role="status" className="data-list__sr">{plural(catalogs.data.length, 'malla', 'mallas')}</p>
    {creating && <FolderDialog titleId="new-catalog" onClose={() => setCreating(false)}>{close => <NewCatalog catalogs={catalogs.data} close={close} />}</FolderDialog>}
  </>;
}

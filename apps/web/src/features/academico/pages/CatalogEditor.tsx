import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash';
import { LinkSimpleIcon } from '@phosphor-icons/react/dist/csr/LinkSimple';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash';
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple';
import type { EditableCatalog } from '@cenit/contracts/academic';
import { useAuth } from '../../acceso/model/session.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { FolderBody } from '../../../shared/components/Folder.js';
import { FolderDialog } from '../../../shared/components/FolderDialog.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { HttpError } from '../../../shared/lib/http.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { useFlip } from '../../../shared/lib/use-flip.js';
import { getCatalog, removeCatalog, saveCatalog, saveCatalogStatus, type CatalogKey } from '../api/catalogs.js';
import { CourseForm } from '../components/CourseForm.js';
import { addCourse, columns, countChanges, lastSemester, MAX_SEMESTERS, moveCourse, readRule, type Draft } from '../model/catalog-draft.js';
import { catalogLabel } from '../model/catalog-versions.js';
import { courseLabel, courseTitle } from '../model/course-label.js';
import { creditsText } from '../model/credits.js';
import { semesterLabel } from '../model/group-by-semester.js';
import { catalogsPath, catalogStatus } from './CatalogList.js';
import '../../acceso/admin.css';
import '../catalog-editor.css';

const nothing = () => {};
type Question = { title: string; description: string; label: string; destructive?: boolean; run: () => Promise<void> };
type Column = ReturnType<typeof columns>[number];
const draftOf = ({ name, label, courses, relations }: EditableCatalog): Draft => ({ name, label, courses, relations });

/** Alta rápida al pie de cada semestre: escribir, Enter y seguir con el siguiente. */
function AddCourse({ title, onAdd }: { title: string; onAdd: (name: string) => void }) {
  const [open, setOpen] = useState(false), [name, setName] = useState('');
  const add = () => { if (name.trim()) onAdd(name.trim()); setName(''); };
  if (!open) return <button type="button" className="catalog-add" aria-label={`Agregar ramo en ${title}`} onClick={() => setOpen(true)}><PlusIcon size={16} weight="bold" aria-hidden="true" />Ramo</button>;
  return <input {...noAutofill('new-course')} className="cenit-input catalog-add__field" autoFocus maxLength={200} aria-label={`Nombre del ramo nuevo en ${title}`} placeholder="Nombre y Enter" value={name} onChange={event => setName(event.target.value)}
    onBlur={() => { add(); setOpen(false); }}
    onKeyDown={(event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); if (name.trim()) add(); else setOpen(false); } else if (event.key === 'Escape') { setName(''); setOpen(false); } }} />;
}

function Editor({ catalog, onSaved, onReload }: { catalog: EditableCatalog; onSaved: (catalog: EditableCatalog) => void; onReload: () => Promise<void> }) {
  const key: CatalogKey = { planId: catalog.planId, version: catalog.version }, account = useAuth().session!.account;
  const client = useQueryClient(), navigate = useNavigate(), guard = useUnsavedChanges();
  const saved = useMemo(() => draftOf(catalog), [catalog]);
  const [draft, setDraft] = useState(saved), [extra, setExtra] = useState(catalog.courses.length ? 0 : 10);
  const [editing, setEditing] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [conflict, setConflict] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null), [dragged, setDragged] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const asked = useRef<HTMLElement | null>(null), board = useRef<HTMLDivElement>(null);
  const changes = countChanges(saved, draft), published = catalog.status === 'published';
  const groups = columns(draft.courses, Math.max(lastSemester(draft.courses), extra)), last = Math.max(0, ...groups.map(group => group.semesterEnd));
  const course = draft.courses.find(item => item.code === editing), label = catalogLabel(catalog.version, draft.label);
  useProtectUnsavedChanges(changes > 0, busy, nothing);
  useFlip(board);
  async function run(action: () => Promise<EditableCatalog>, done: string) {
    setBusy(true); setError(''); setConflict(false);
    try { const next = await action(); onSaved(next); setDraft(draftOf(next)); toast.success(done); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar la malla.'); setConflict(cause instanceof HttpError && (cause.body as { error?: { code?: string } } | null)?.error?.code === 'CATALOG_CONFLICT'); }
    finally { setBusy(false); setQuestion(null); }
  }
  const ask = (event: MouseEvent<HTMLElement>, next: Question) => { asked.current = event.currentTarget; setQuestion(next); };
  const save = () => run(() => saveCatalog(key, { expectedRevision: catalog.revision, name: draft.name, label: draft.label?.trim() || null, courses: draft.courses.map((item, index) => ({ ...item, displayOrder: index + 1 })), relations: draft.relations }), 'Malla guardada');
  const setStatus = (status: EditableCatalog['status']) => run(() => saveCatalogStatus(key, { expectedRevision: catalog.revision, status }), status === 'published' ? 'Malla publicada' : 'Malla oculta');
  async function remove() {
    setBusy(true);
    try {
      await removeCatalog(key, catalog.revision);
      client.removeQueries({ queryKey: ['catalogs', account.id, key.planId, key.version] });
      toast.success('Malla eliminada'); guard.leave(() => navigate(catalogsPath));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos eliminar la malla.'); setBusy(false); setQuestion(null); }
  }
  const drop = (event: DragEvent, column: Column, before?: string) => { event.preventDefault(); event.stopPropagation(); if (dragged) setDraft(moveCourse(draft, dragged, column, before)); setDragged(null); setOver(null); };
  const target = (place: string) => ({ 'data-over': over === place || undefined, onDragOver: (event: DragEvent) => { if (!dragged) return; event.preventDefault(); event.stopPropagation(); if (over !== place) setOver(place); } });
  return <>
    <header className="admin-heading catalog-heading">
      <Link className="cenit-button cenit-button--icon" to={catalogsPath} aria-label="Volver a Mallas"><ArrowLeftIcon size={22} aria-hidden="true" /></Link>
      <div className="catalog-names"><h1 className="data-list__sr">{draft.name}, {label}</h1>
        <input {...noAutofill('career-name')} aria-label="Nombre de la carrera" maxLength={200} disabled={busy} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
        <input {...noAutofill('catalog-name')} aria-label="Nombre de la malla" maxLength={80} disabled={busy} placeholder={catalogLabel(catalog.version)} value={draft.label ?? catalogLabel(catalog.version)} onChange={event => setDraft({ ...draft, label: event.target.value })} /></div>
      <div className="admin-heading__end cenit-swap" key={changes ? 'changes' : catalog.status}>{changes > 0 ? <>
        <span role="status">{changes} {changes === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</span>
        <button type="button" className="cenit-button" disabled={busy} onClick={event => ask(event, { title: '¿Descartar los cambios?', description: 'La malla volverá a como estaba guardada.', label: 'Descartar', run: async () => { setDraft(saved); setError(''); setQuestion(null); } })}>Descartar</button>
        <button type="button" className="cenit-button cenit-button--primary" disabled={busy} onClick={event => { if (published) ask(event, { title: '¿Guardar en la malla publicada?', description: catalog.students ? `${catalog.students === 1 ? 'Un estudiante la verá' : `${catalog.students} estudiantes la verán`} con los cambios enseguida.` : 'Quienes la consultan verán los cambios enseguida.', label: 'Guardar cambios', run: save }); else void save(); }}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
      </> : <>
        <span className="catalog-state" data-status={catalog.status}>{catalogStatus[catalog.status]}</span>
        {!published && <button type="button" className="cenit-button" disabled={busy} onClick={event => ask(event, { title: '¿Eliminar esta malla?', description: 'Se borrará el borrador con todos sus ramos. No se puede deshacer.', label: 'Eliminar malla', destructive: true, run: remove })}><TrashIcon size={18} aria-hidden="true" />Eliminar</button>}
        {published && catalog.students === 0 && <button type="button" className="cenit-button" disabled={busy} onClick={event => ask(event, { title: '¿Ocultar esta malla?', description: 'Volverá a ser un borrador y sólo la verán los administradores.', label: 'Ocultar malla', run: () => setStatus('draft') })}><EyeSlashIcon size={18} aria-hidden="true" />Ocultar</button>}
        {!published && <button type="button" className="cenit-button cenit-button--primary" disabled={busy || !draft.courses.length} onClick={event => ask(event, { title: '¿Publicar esta malla?', description: 'Docentes y estudiantes podrán consultarla. Podrás seguir editándola.', label: 'Publicar malla', run: () => setStatus('published') })}><UploadSimpleIcon size={18} aria-hidden="true" />Publicar</button>}
      </>}</div>
    </header>
    {error && <div className="admin-error"><p role="alert">{error}</p>{conflict && <button type="button" className="cenit-button" onClick={event => guard.request(() => { void onReload(); }, event.currentTarget, { description: 'Se descartarán tus cambios y se consultará la versión actual.', confirmLabel: 'Recargar' })}>Recargar malla</button>}</div>}
    <div className="folder catalog-folder"><FolderBody>
      <div ref={board} className="catalog-board" role="region" aria-label="Ramos por semestre" tabIndex={0} data-dragging={dragged ? true : undefined}>
        {groups.map(group => { const title = semesterLabel(group.semester, group.semesterEnd), place = `${group.semester}-${group.semesterEnd}`, total = group.courses.reduce((sum, item) => sum + (item.credits ?? 0), 0);
          return <section key={place} className="catalog-column" aria-label={title} {...target(place)} onDrop={event => drop(event, group)}>
            <header><h2 aria-label={title}>{title.replace(/^Semestres? /, '')}</h2><span>{total ? `${String(Math.round(total * 100) / 100).replace('.', ',')} SCT` : ' '}</span></header>
            <ul>{group.courses.map(item => { const rule = readRule(item, draft.relations), title = courseTitle(item.name) || 'Ramo sin nombre';
              return <li key={item.code} data-flip={item.code} data-dragged={dragged === item.code || undefined} draggable={!busy} {...target(item.code)} onDrop={event => drop(event, group, item.code)}
                onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', title); setDragged(item.code); }} onDragEnd={() => { setDragged(null); setOver(null); }}>
                <button type="button" className="catalog-course" aria-label={`Editar ${title}`} disabled={busy} onClick={() => setEditing(item.code)}>
                  <span>{courseLabel(item.name) || title}</span><span><span>{creditsText(item, 'SCT', 'Sin SCT')}</span>{rule.codes.length > 0 && <span title={`${rule.codes.length === 1 ? 'Pide un ramo' : `Pide ${rule.codes.length} ramos`}`}><LinkSimpleIcon size={14} weight="bold" aria-hidden="true" />{rule.codes.length}</span>}</span></button></li>; })}</ul>
            {!busy && <AddCourse title={title} onAdd={name => setDraft(current => addCourse(current, name, group.semester))} />}
          </section>; })}
        {last < MAX_SEMESTERS && <button type="button" className="catalog-semester" disabled={busy} onClick={() => { setExtra(last + 1); requestAnimationFrame(() => board.current?.scrollTo({ left: board.current.scrollWidth, behavior: 'smooth' })); }}><PlusIcon size={20} weight="bold" aria-hidden="true" />Semestre</button>}
      </div>
    </FolderBody></div>
    {course && <FolderDialog titleId="course-title" onClose={() => setEditing(null)}>{close => <CourseForm course={course} draft={draft} used={catalog.usedCourses.includes(course.code)} onChange={setDraft} close={close} />}</FolderDialog>}
    <ContextualConfirm open={question !== null} origin={asked.current} busy={busy} destructive={question?.destructive} title={question?.title ?? ''} description={question?.description ?? ''} confirmLabel={question?.label} cancelLabel="Volver" onCancel={() => setQuestion(null)} onConfirm={() => { void question?.run(); }} />
  </>;
}

/** Editor de una malla completa: nombres, ramos, semestres, créditos y requisitos. */
export function CatalogEditor() {
  const { planId = '', version = '' } = useParams(), account = useAuth().session!.account, client = useQueryClient();
  const queryKey = ['catalogs', account.id, planId, version];
  const catalog = useQuery({ queryKey, queryFn: ({ signal }) => getCatalog({ planId, version }, signal), retry: false, staleTime: 15_000, refetchOnWindowFocus: false });
  const [loads, setLoads] = useState(0);
  // Las mallas que ven docentes y estudiantes salen de otras consultas: se vuelven a pedir tras guardar.
  useEffect(() => () => { void client.invalidateQueries({ queryKey: ['academic'] }); }, [client]);
  return <div className="admin-page admin-fill">
    {catalog.isPending && <><LoadingLabel>Consultando la malla…</LoadingLabel><Skeleton width="22rem" height="44px" /><div className="folder catalog-folder"><FolderBody>{null}</FolderBody></div></>}
    {catalog.isError && !catalog.data && <div className="admin-error"><p role="alert">{catalog.error.message}</p><Link className="cenit-button" to={catalogsPath}>Volver a Mallas</Link></div>}
    {catalog.data && <Editor key={`${planId}/${version}/${loads}`} catalog={catalog.data} onSaved={next => client.setQueryData(queryKey, next)} onReload={async () => { await catalog.refetch(); setLoads(count => count + 1); }} />}
  </div>;
}

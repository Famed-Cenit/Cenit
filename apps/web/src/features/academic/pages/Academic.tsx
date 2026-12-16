import { accountRoleLabels } from '@cenit/contracts/auth';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, useSearchParams } from 'react-router';
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info';
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour';
import type { AcademicCourse, AcademicPlan } from '@cenit/contracts/academic';
import { useAuth } from '../../auth/model/session.js';
import { SessionWarning } from '../../auth/components/SessionWarning.js';
import { AccountProfileLink } from '../../auth/components/AccountProfileLink.js';
import { HttpError } from '../../../shared/lib/http.js';
import { getPlans, getPlan, getProgress, retryAcademicRead } from '../api/academic.js';
import { groupBySemester, semesterLabel } from '../model/group-by-semester.js';
import { courseLabel, courseTitle } from '../model/course-label.js';
import { useDragScroll } from '../../../shared/lib/use-drag-scroll.js';
import { CatalogDetails } from '../components/CatalogDetails.js';
import { StudentLookup, type StudentLookupHandle, type Student } from '../components/StudentLookup.js';
import { StudentProgressSummary } from '../components/StudentProgressSummary.js';
import { progressLabels } from '../model/progress-presentation.js';
import { courseRelations, type CourseRelation } from '../model/course-relations.js';
import { useSidebar } from '../../../shared/lib/use-sidebar.js';
import { WorkspaceShell } from '../../../shared/components/WorkspaceShell.js';
import { Select } from '../../../shared/components/Select.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { useArrival } from '../../../shared/lib/use-enter-on-change.js';
import '../academic.css';

// Estado de la fuente principal del catálogo; una malla validada institucionalmente no necesita etiqueta.
// La cabecera sólo avisa cuando el catálogo es inventado; la revisión de cada fuente se lee en el detalle del ramo.
const RELATION_LEAVE_DELAY = 180;
const catalogStatusLabels = { example: 'Catálogo de ejemplo', teamReviewed: null, clientValidated: null } as const;
const catalogLabel = (version: string) => version === 'argos-201810' ? 'Malla antigua · 201810'
  : /^argos-202610(?:-r2)?$/.test(version) ? 'Malla nueva · 202610'
  : version === 'diagrama-r2' ? 'Malla nueva · referencia' : `Malla · ${version}`;

function BoardSkeleton() {
  return <>
    <LoadingLabel>Cargando la malla…</LoadingLabel>
    <div className="academic-board academic-board--loading" aria-hidden="true">
      <div className="academic-columns" style={{ '--semester-count': 9 } as CSSProperties}>
        {Array.from({ length: 9 }, (_, semester) => <div className="academic-semester" key={semester}>
          <div className="academic-semester__header"><Skeleton width="24px" /></div>
          <ul>{Array.from({ length: 5 }, (_, course) => <li key={course} className="academic-course academic-course--loading">
            <Skeleton width={course % 2 === 0 ? '88%' : '68%'} /><Skeleton width="36px" />
          </li>)}</ul>
        </div>)}
      </div>
    </div>
  </>;
}

function ProgressSkeleton() {
  return <>
    <LoadingLabel>Cargando el avance curricular…</LoadingLabel>
    <div className="academic-student-summary" aria-hidden="true">
      <div className="academic-student-card"><div className="academic-student-summary__person"><Skeleton className="academic-loading-avatar" width="40px" height="40px" /><div><Skeleton width="8rem" /><Skeleton width="6rem" /></div></div></div>
      <div className="academic-student-card academic-student-summary__credits"><Skeleton width="56%" height="18px" /><Skeleton height="8px" /></div>
      <div className="academic-student-card"><Skeleton width="18rem" height="34px" /></div>
    </div>
  </>;
}

export function Academic() {
  const auth = useAuth();
  const account = auth.session!.account;
  const heading = useRef<HTMLHeadingElement>(null);
  const sidebarState = useSidebar();
  const [pointerFocus, setPointerFocus] = useState(false);
  const [detail, setDetail] = useState<AcademicCourse | null>(null);
  const lookup = useRef<StudentLookupHandle>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  // El docente conserva al estudiante elegido en la URL para que recargar o volver no pierda el contexto.
  const [params, setParams] = useSearchParams();
  const requestedStudent = account.role === 'docente' && /^[0-9a-f-]{36}$/i.test(params.get('estudiante') ?? '') ? params.get('estudiante') : null;
  // Sólo la URL de llegada restaura una selección; después manda lo que el docente elige.
  const [pendingStudent, setPendingStudent] = useState(() => requestedStudent);
  const studentId = selectedStudent?.id ?? pendingStudent;
  function selectStudent(student: Student | null) {
    setDetail(null); setPendingStudent(null); setSelectedStudent(student);
    setParams(previous => { const next = new URLSearchParams(previous); if (student) next.set('estudiante', student.id); else next.delete('estudiante'); return next; }, { replace: true });
  }
  const [relationPreview, setRelationPreview] = useState<{ plan: AcademicPlan; code: string } | null>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { document.title = 'Cenit · Malla curricular'; return () => { document.title = 'Cenit'; }; }, []);
  const plans = useQuery({ queryKey: ['academic', account.id, 'plans'], queryFn: ({ signal }) => getPlans(signal), retry: retryAcademicRead });
  const available = plans.data?.find(plan => plan.planId === 'nutricion-dietetica');
  const hasStudent = account.role === 'estudiante' || studentId !== null;
  const progress = useQuery({
    queryKey: ['academic', account.id, 'progress', account.role === 'estudiante' ? 'me' : studentId],
    queryFn: ({ signal }) => getProgress(account.role === 'estudiante' ? null : studentId, signal),
    enabled: hasStudent, retry: retryAcademicRead,
  });
  const published = new Set(available?.versions.map(v=>v.version));
  const currentVersion = ['argos-202610-r2','argos-202610','diagrama-r2'].find(v=>published.has(v));
  const previewVersions = [published.has('argos-201810') ? 'argos-201810' : undefined,currentVersion].filter((v):v is string=>Boolean(v));
  const fallbackVersion=currentVersion ?? previewVersions[0];
  const requestedPreview=params.get('malla');
  const previewVersion=account.role==='docente' && requestedPreview && previewVersions.includes(requestedPreview) ? requestedPreview : fallbackVersion;
  const importedProgress = hasStudent && progress.data?.origin === 'imported' ? progress.data : undefined;
  const importedVersion = importedProgress?.plan.planId === available?.planId ? importedProgress?.plan.version : undefined;
  const version = importedVersion ?? previewVersion;
  const catalog = useQuery({
    queryKey: ['academic', account.id, available?.planId, version],
    queryFn: ({ signal }) => getPlan(available!.planId, version!, signal), enabled: Boolean(available && version), retry: retryAcademicRead,
  });
  const plan = catalog.data;
  const relationOrigin = detail?.code ?? (relationPreview?.plan === plan ? relationPreview?.code : undefined);
  const relations = useMemo(() => plan && relationOrigin ? courseRelations(plan, relationOrigin) : new Map<string, CourseRelation>(), [plan, relationOrigin]);
  function showRelations(code: string) {
    cancelClear();
    if (plan) setRelationPreview(previous => previous?.plan === plan && previous.code === code ? previous : { plan, code });
  }
  // Al pasar de un ramo a otro el mouse cruza el espacio entre tarjetas: se espera un instante antes de limpiar la cadena para que la malla no parpadee a todo color.
  const clearTimer = useRef<number | undefined>(undefined);
  function cancelClear() { window.clearTimeout(clearTimer.current); clearTimer.current = undefined; }
  function clearRelations(delay: number) {
    cancelClear();
    if (delay === 0) setRelationPreview(null); else clearTimer.current = window.setTimeout(() => { clearTimer.current = undefined; setRelationPreview(null); }, delay);
  }
  useEffect(() => () => window.clearTimeout(clearTimer.current), []);
  // Con el foco de teclado dentro de la malla, la cadena vuelve a ese ramo; si no, se limpia.
  function relationsAfterLeaving(delay: number) {
    const focused = document.activeElement;
    const focusedCode = !pointerFocus && focused instanceof HTMLElement && board.current?.contains(focused) && focused.matches(':focus-visible') ? focused.dataset.courseCode : undefined;
    if (focusedCode) showRelations(focusedCode); else clearRelations(delay);
  }
  const restoredStudent = !selectedStudent && pendingStudent && progress.data?.student.id === pendingStudent ? progress.data.student : null;
  useEffect(() => { if (restoredStudent) { setSelectedStudent(restoredStudent); setPendingStudent(null); } }, [restoredStudent]);
  const restoringStudent = Boolean(pendingStudent) && !selectedStudent && !progress.error;
  const matchingProgress = progress.data?.plan.planId === plan?.planId && progress.data?.plan.version === plan?.version ? progress.data : undefined;
  const courseProgress = useMemo(() => new Map(matchingProgress?.courses.map(course => [course.code, course])), [matchingProgress]);
  const groups = useMemo(() => plan ? groupBySemester(plan.courses) : [], [plan]);
  const error = plans.error ?? catalog.error;
  const loading = plans.isPending || (Boolean(version) && catalog.isPending);
  const arrived = useArrival(loading);
  const role = accountRoleLabels[account.role];
  const { ref: board, previous, next, scrollable, dragging, cancel: cancelDrag, wasDragged, page: pageBoard, handlers: boardHandlers } =
    useDragScroll<HTMLDivElement>(plan, () => setRelationPreview(null));

  return <WorkspaceShell sidebarState={sidebarState} className={`academic-workspace${pointerFocus ? ' academic-workspace--pointer' : ''}`}
    rootProps={{ onPointerDownCapture: () => setPointerFocus(true), onKeyDownCapture: () => setPointerFocus(false) }}
    skip={{ href: '#academic-content', label: 'Ir a la malla' }} navigationId="academic-navigation" navigationLabel="Área académica"
    account={{ name: account.name, role }} accountActions={<AccountProfileLink to="/academico/perfil" />} logout={auth.logout}
    brand={<div className="workspace-brand">Cenit<span>Consulta académica</span></div>}
    navigation={<nav className="workspace-nav" aria-label="Navegación académica">
      <p className="workspace-eyebrow">Académico</p>
      <details className="academic-nav-group" open>
        <summary><CaretRightIcon className="academic-nav-group__caret" size={12} aria-hidden="true" /><GraduationCapIcon size={18} weight="regular" aria-hidden="true" /><span>Nutrición y Dietética</span></summary>
        <div className="academic-nav-group__items"><NavLink to="/academico" className={({ isActive }) => `workspace-nav-item${isActive ? ' workspace-nav-item--active' : ''}`}>
          {({ isActive }) => <><SquaresFourIcon size={18} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />Malla curricular</>}
        </NavLink></div>
      </details>
    </nav>}
    toolbarClassName="academic-toolbar cenit-page-enter"
    toolbarStart={<>
      <div><h1 ref={heading} tabIndex={-1}>Malla curricular</h1><p className="academic-toolbar__subtitle">{plan?.name ?? 'Nutrición y Dietética'}</p></div>
      {account.role === 'docente' && !restoringStudent && !error && (loading || plan) && <StudentLookup ref={lookup} accountId={account.id} selected={selectedStudent} onSelect={selectStudent} />}
    </>}
    toolbarEnd={version && !error && <div className="academic-toolbar__meta">
      {account.role === 'docente' && previewVersions.length > 1 ? <div className="academic-version">
        <Select label="Malla previsualizada" className="cenit-select-trigger academic-version__trigger"
          value={version==='argos-202610' && currentVersion==='argos-202610-r2' ? currentVersion : version}
          options={previewVersions.map(v=>({value:v,label:catalogLabel(v)}))} onValueChange={nextVersion=>{
          if(!previewVersions.includes(nextVersion) || nextVersion===version)return;
          if(lookup.current)lookup.current.drop(false);else selectStudent(null);
          setDetail(null);setRelationPreview(null);
          setParams(previous=>{const next=new URLSearchParams(previous);next.delete('estudiante');next.set('malla',nextVersion);return next;},{replace:true});
        }} />
      </div> : <span className="academic-tag" aria-label="Malla previsualizada">{catalogLabel(version)}</span>}
      {plan && scrollable && <div className="academic-board-actions" role="group" aria-label="Navegación de semestres">
        <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver semestres anteriores" aria-controls="academic-semesters" disabled={!previous} onClick={() => pageBoard(-1)}><CaretLeftIcon size={16} weight="regular" aria-hidden="true" /></button>
        <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver semestres siguientes" aria-controls="academic-semesters" disabled={!next} onClick={() => pageBoard(1)}><CaretRightIcon size={16} weight="regular" aria-hidden="true" /></button>
      </div>}
      {plan && catalogStatusLabels[plan.source.validationStatus] && <span className="academic-tag">{catalogStatusLabels[plan.source.validationStatus]}</span>}
    </div>}>
        <main id="academic-content" className="academic-content cenit-page-enter" tabIndex={-1}>
          <SessionWarning expiresAt={auth.session!.expiresAt} logout={auth.logout} />
          {error && <div className="cenit-empty"><span className="cenit-empty__icon"><InfoIcon size={26} aria-hidden="true" /></span><h2>{error instanceof HttpError && error.status === 403 ? 'Acceso no autorizado' : 'No pudimos cargar la malla'}</h2><p role="alert">{error.message}</p><button className="cenit-button" type="button" onClick={() => { void (plans.error ? plans.refetch() : catalog.refetch()); }}>Reintentar</button></div>}
          {!loading && !error && !version && <div className="cenit-empty"><span className="cenit-empty__icon"><BookOpenIcon size={26} aria-hidden="true" /></span><h2>La malla todavía no está disponible</h2><p>La malla vigente de Nutrición y Dietética aún no está publicada.</p><button className="cenit-button" type="button" onClick={() => { void plans.refetch(); }}>Volver a consultar</button></div>}
          {!error && (loading || plan) && <>
            {hasStudent && <section className="academic-progress-context" aria-label="Avance curricular">
              {progress.isPending && <ProgressSkeleton />}
              {progress.error && <div className="academic-inline-error"><p role="alert">{progress.error instanceof HttpError && progress.error.status === 404 ? 'Este estudiante aún no tiene un perfil académico preparado.' : progress.error.message}</p><button className="cenit-button" onClick={() => { void progress.refetch(); }}>Reintentar historial</button></div>}
              {!progress.error && plan && matchingProgress && <StudentProgressSummary key={matchingProgress.student.id} plan={plan} progress={matchingProgress} onClear={account.role === 'docente' ? () => lookup.current?.drop() : undefined} />}
              {!progress.error && matchingProgress && <><ul className="academic-progress-legend" aria-label="Estados del historial">{Object.entries(progressLabels).filter(([status])=>status!=='unknown' || matchingProgress.origin==='imported').map(([status, label]) => <li key={status}><span className={`academic-progress-dot academic-progress-dot--${status}`} aria-hidden="true" />{label}</li>)}</ul></>}
            </section>}
            {loading && <BoardSkeleton />}
          </>}
          {!error && plan && <>
            <p id="academic-scroll-hint" className="academic-sr-only">Asignaturas por semestre. Abre una asignatura para consultar su nombre completo, historial y prerrequisitos. Arrastra con el mouse o usa los controles de semestres y las flechas del teclado para recorrer el tablero cuando no quepa completo.</p>
            <div ref={board} id="academic-semesters" className={`academic-board${scrollable ? ' academic-board--scrollable' : ''}${dragging ? ' academic-board--dragging' : ''}${arrived}`} tabIndex={0} role="region" aria-label="Asignaturas por semestre" aria-describedby="academic-scroll-hint"
              {...boardHandlers}
              onPointerLeave={event => { boardHandlers.onPointerLeave?.(); if (event.pointerType === 'mouse') relationsAfterLeaving(0); }}
              onKeyDown={event => { cancelDrag(); if (event.key === 'Escape') clearRelations(0); }}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) clearRelations(0); }}>
              <div className={`academic-columns${relationOrigin ? ' academic-columns--relations' : ''}`} style={{ '--semester-count': groups.length } as CSSProperties}>
                {groups.map(group => {
                  const title = semesterLabel(group.semester, group.semesterEnd), numeral = title.replace(/^Semestres? /, '');
                  return <section className="academic-semester" key={`${group.semester}-${group.semesterEnd}`} aria-label={title}>
                    <header className="academic-semester__header"><h2 aria-label={title}>{numeral}</h2></header>
                    <ul>{group.courses.map(course => {
                      const record = !progress.error ? courseProgress.get(course.code) : undefined;
                      const displayName = record?.selectedCourse?.name ?? course.name;
                      const label = courseLabel(displayName);
                      const linked = relations.get(course.code);
                      const relation = course.code === relationOrigin ? 'origin' : linked?.direction;
                      const link = linked ? (linked.depth === 1 ? 'direct' : 'indirect') : undefined;
                      return <li key={course.code}><button data-course-code={course.code} data-relation={relation} data-link={link} className={`academic-course${record ? ` academic-course--${record.status}` : ''}${relation ? ` academic-course--relation-${relation}` : ''}${record && record.attemptCount > 1 ? ' academic-course--retry' : ''}`} type="button" aria-label={`Ver asignatura: ${label}${label !== courseTitle(displayName) ? ` (${courseTitle(displayName)})` : ''}`} aria-describedby={`academic-course-meta-${course.code}`}
                        onPointerEnter={event => { if (event.pointerType === 'mouse' && !wasDragged()) showRelations(course.code); }}
                        onPointerLeave={event => { if (event.pointerType === 'mouse') relationsAfterLeaving(RELATION_LEAVE_DELAY); }}
                        onFocus={event => { if (!pointerFocus && event.currentTarget.matches(':focus-visible')) showRelations(course.code); }} onClick={event => {
                        // Safari no enfoca botones al pulsarlos; el diálogo debe regresar al ramo.
                        event.currentTarget.focus({ preventScroll: true });
                        setDetail(course);
                      }}>
                        <span className="academic-course__origin-ring" aria-hidden="true" />
                        {record && record.attemptCount > 1 && <span className="academic-course__attempt" aria-hidden="true">{record.attemptCount}</span>}
                        <span className="academic-course__name">{label}</span>
                        <span id={`academic-course-meta-${course.code}`} className="academic-course__footer">
                          {record && record.attemptCount > 1 && <span className="academic-sr-only">Intento {record.attemptCount}. </span>}
                          {relation && <span className="academic-sr-only">{relation === 'origin' ? 'Origen de la cadena' : `Ligado ${link === 'direct' ? 'directamente' : 'indirectamente'} ${relation === 'before' ? 'antes' : 'después'}`}. Relación de referencia.</span>}
                          {record && <span className={record.status==='unknown' ? 'academic-sr-only' : `academic-progress-badge academic-progress-badge--${record.status}`}>{progressLabels[record.status]}</span>}
                          <span>{course.credits === null ? '—' : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(course.credits)} ${plan.version === 'argos-201810' ? 'cr.' : 'SCT'}`}</span>
                        </span>
                      </button></li>;
                    })}</ul>
                  </section>;
                })}
              </div>
            </div>
            <div className="academic-relation-legend-space">
              {relationOrigin && <div className="academic-relation-legend" aria-label="Relaciones resaltadas"><span className="academic-relation-key academic-relation-key--origin">Origen</span><span className="academic-relation-key academic-relation-key--direct">Directos</span><span className="academic-relation-key academic-relation-key--indirect">Indirectos</span><span className="academic-relation-key academic-relation-key--muted">Sin relación</span></div>}
            </div>
          </>}
        </main>
    {detail !== null && plan && !error && <CatalogDetails course={detail} plan={plan} progress={!progress.error ? courseProgress.get(detail.code) : undefined} student={matchingProgress?.student} statuses={!progress.error ? courseProgress : undefined} onSelect={setDetail} onClose={() => setDetail(null)} />}
  </WorkspaceShell>;
}

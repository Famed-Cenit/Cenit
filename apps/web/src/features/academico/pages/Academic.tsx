import { accountRoleLabels } from '@cenit/contracts/auth';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, useSearchParams } from 'react-router';
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info';
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour';
import type { AcademicCourse } from '@cenit/contracts/academic';
import { useAuth } from '../../acceso/model/session.js';
import { SessionWarning } from '../../acceso/components/SessionWarning.js';
import { AccountProfileLink } from '../../acceso/components/AccountProfileLink.js';
import { HttpError } from '../../../shared/lib/http.js';
import { getPlans, getPlan, getProgress, retryAcademicRead } from '../api/academic.js';
import { CurriculumBoard, CurriculumBoardSkeleton, SemesterNavigation, useCurriculumBoard } from '../components/CurriculumBoard.js';
import { CatalogDetails } from '../components/CatalogDetails.js';
import { StudentLookup, type StudentLookupHandle, type Student } from '../components/StudentLookup.js';
import { StudentProgressSummary } from '../components/StudentProgressSummary.js';
import { progressLabels } from '../model/progress-presentation.js';
import { useSidebar } from '../../../shared/lib/use-sidebar.js';
import { WorkspaceShell } from '../../../shared/components/WorkspaceShell.js';
import { Select } from '../../../shared/components/Select.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';

// Estado de la fuente principal del catálogo; una malla validada institucionalmente no necesita etiqueta.
// La cabecera sólo avisa cuando el catálogo es inventado; la revisión de cada fuente se lee en el detalle del ramo.
const catalogStatusLabels = { example: 'Catálogo de ejemplo', teamReviewed: null, clientValidated: null } as const;
const catalogLabel = (version: string) => version === 'argos-201810' ? 'Malla antigua · 201810'
  : /^argos-202610(?:-r2)?$/.test(version) ? 'Malla nueva · 202610'
  : version === 'diagrama-r2' ? 'Malla nueva · referencia' : `Malla · ${version}`;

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
  const otherVersion = importedProgress?.plan.version === 'argos-201810' ? (currentVersion?.startsWith('argos-202610') ? currentVersion : undefined)
    : importedProgress?.plan.version.startsWith('argos-202610') && published.has('argos-201810') ? 'argos-201810' : undefined;
  const otherCatalog = useQuery({
    queryKey: ['academic', account.id, available?.planId, otherVersion],
    queryFn: ({ signal }) => getPlan(available!.planId, otherVersion!, signal),
    enabled: Boolean(available && otherVersion && importedProgress?.otherCourses?.length), retry: retryAcademicRead,
  });
  const restoredStudent = !selectedStudent && pendingStudent && progress.data?.student.id === pendingStudent ? progress.data.student : null;
  useEffect(() => { if (restoredStudent) { setSelectedStudent(restoredStudent); setPendingStudent(null); } }, [restoredStudent]);
  const restoringStudent = Boolean(pendingStudent) && !selectedStudent && !progress.error;
  const matchingProgress = progress.data?.plan.planId === plan?.planId && progress.data?.plan.version === plan?.version ? progress.data : undefined;
  const repeatedElectives = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of matchingProgress?.courses ?? []) if (record.selectedCourse) counts.set(record.selectedCourse.code, (counts.get(record.selectedCourse.code) ?? 0) + 1);
    return new Set([...counts].filter(([, count])=>count>1).map(([code])=>code));
  }, [matchingProgress]);
  const hybrid = useMemo(() => {
    if (!plan || !matchingProgress || !otherCatalog.data) return [];
    const present = new Set(plan.courses.map(c=>c.officialCode));
    for (const record of matchingProgress.courses) if (record.selectedCourse) present.add(record.selectedCourse.code);
    const internalCodes = new Set(plan.courses.map(c=>c.code));
    return (matchingProgress.otherCourses ?? []).flatMap(record => {
      const matches = otherCatalog.data.courses.filter(c=>c.officialCode === record.code);
      if (present.has(record.code) || matches.length !== 1 || internalCodes.has(matches[0]!.code)) return [];
      return [{ course: matches[0]!, progress: {...record, code: matches[0]!.code} }];
    });
  }, [plan, matchingProgress, otherCatalog.data]);
  const hybridCodes = useMemo(() => new Set(hybrid.map(item=>item.course.code)), [hybrid]);
  const boardPlan = useMemo(() => plan && hybrid.length ? {...plan, courses:[...plan.courses,...hybrid.map(item=>item.course)]} : plan, [plan, hybrid]);
  const courseProgress = useMemo(() => new Map([...(matchingProgress?.courses ?? []).map(course => {
    const history = course.selectedCourse && !repeatedElectives.has(course.selectedCourse.code) && matchingProgress?.otherCourses?.find(other=>other.code===course.selectedCourse!.code);
    return [course.code, history ? {...course, attempts:history.attempts, attemptCount:history.attemptCount} : course] as const;
  }), ...hybrid.map(item=>[item.course.code,item.progress] as const)]), [matchingProgress, hybrid, repeatedElectives]);
  const error = plans.error ?? catalog.error;
  const loading = plans.isPending || (Boolean(version) && catalog.isPending);
  const role = accountRoleLabels[account.role];
  const board = useCurriculumBoard({ plan: boardPlan, selectedCode: detail?.code, pointerFocus, loading });
  const detailFromOther = Boolean(detail && otherCatalog.data?.courses.some(c=>c.code===detail.code) && !plan?.courses.some(c=>c.code===detail.code));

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
          setDetail(null);board.clearRelations(0);
          setParams(previous=>{const next=new URLSearchParams(previous);next.delete('estudiante');next.set('malla',nextVersion);return next;},{replace:true});
        }} />
      </div> : <span className="academic-tag" aria-label="Malla previsualizada">{catalogLabel(version)}</span>}
      {plan && <SemesterNavigation board={board} />}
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
              {!progress.error && matchingProgress && <><ul className="academic-progress-legend" aria-label="Estados del historial">{Object.entries(progressLabels).filter(([status])=>status!=='unknown' || matchingProgress.courses.some(c=>c.status==='unknown')).map(([status, label]) => <li key={status}><span className={`academic-progress-dot academic-progress-dot--${status}`} aria-hidden="true" />{label}</li>)}</ul></>}
              {otherCatalog.error && <p role="alert">No pudimos cargar los ramos de la otra malla. Vuelve a intentar la consulta.</p>}
            </section>}
            {loading && <CurriculumBoardSkeleton />}
          </>}
          {!error && boardPlan && <CurriculumBoard plan={boardPlan} board={board} otherCourseCodes={hybridCodes} otherMalla={otherVersion === 'argos-201810' ? 'antigua' : 'nueva'} progressByCourse={progress.error ? undefined : courseProgress}
            hasHistory onSelect={setDetail} />}
        </main>
    {detail !== null && plan && !error && <CatalogDetails course={detail} plan={detailFromOther && otherCatalog.data ? otherCatalog.data : plan} sourceLabel={detailFromOther ? (otherVersion === 'argos-201810' ? 'Malla antigua' : 'Malla nueva') : undefined} hasRepeatedElective={Boolean(courseProgress.get(detail.code)?.selectedCourse && repeatedElectives.has(courseProgress.get(detail.code)!.selectedCourse!.code))} hasPendingRecords={Boolean(matchingProgress?.importSummary && (matchingProgress.importSummary.unmappedRows || matchingProgress.importSummary.conflictRows))} progress={!progress.error ? courseProgress.get(detail.code) : undefined} studentName={matchingProgress?.student.name} statuses={!progress.error ? courseProgress : undefined} onSelect={setDetail} onClose={() => setDetail(null)} />}
  </WorkspaceShell>;
}

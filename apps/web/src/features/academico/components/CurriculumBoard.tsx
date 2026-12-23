import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import type { AcademicCourse, AcademicPlan } from '@cenit/contracts/academic';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { useDragScroll } from '../../../shared/lib/use-drag-scroll.js';
import { useArrival } from '../../../shared/lib/use-enter-on-change.js';
import { groupBySemester, semesterLabel } from '../model/group-by-semester.js';
import { courseLabel, courseTitle } from '../model/course-label.js';
import { courseRelations, type CourseRelation } from '../model/course-relations.js';
import { creditsText } from '../model/credits.js';
import { progressLabels, type CourseProgress } from '../model/progress-presentation.js';
import '../academic.css';

const RELATION_LEAVE_DELAY = 180;

export function CurriculumBoardSkeleton() {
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

// El tablero y las flechas de la cabecera comparten la misma zona desplazable.
export function useCurriculumBoard({ plan, selectedCode, pointerFocus, loading }: {
  plan?: AcademicPlan;
  selectedCode?: string;
  pointerFocus: boolean;
  loading: boolean;
}) {
  const id = useId();
  const [relationPreview, setRelationPreview] = useState<{ plan: AcademicPlan; code: string } | null>(null);
  const scroll = useDragScroll<HTMLDivElement>(plan, () => setRelationPreview(null));
  const arrived = useArrival(loading);
  const relationOrigin = selectedCode ?? (relationPreview?.plan === plan ? relationPreview?.code : undefined);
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
    const focusedCode = !pointerFocus && focused instanceof HTMLElement && scroll.ref.current?.contains(focused) && focused.matches(':focus-visible') ? focused.dataset.courseCode : undefined;
    if (focusedCode) showRelations(focusedCode); else clearRelations(delay);
  }
  return { id, scroll, arrived, relationOrigin, relations, showRelations, clearRelations, relationsAfterLeaving, pointerFocus };
}

type BoardInteraction = ReturnType<typeof useCurriculumBoard>;

export function SemesterNavigation({ board }: { board: BoardInteraction }) {
  const { id, scroll: { previous, next, page, scrollable } } = board;
  if (!scrollable) return null;
  return <div className="academic-board-actions" role="group" aria-label="Navegación de semestres">
    <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver semestres anteriores" aria-controls={id} disabled={!previous} onClick={() => page(-1)}><CaretLeftIcon size={16} weight="regular" aria-hidden="true" /></button>
    <button className="cenit-button cenit-button--icon" type="button" aria-label="Ver semestres siguientes" aria-controls={id} disabled={!next} onClick={() => page(1)}><CaretRightIcon size={16} weight="regular" aria-hidden="true" /></button>
  </div>;
}

export function CurriculumBoard({ plan, board, progressByCourse, otherCourseCodes, otherMalla = 'antigua', hasHistory = false, onSelect }: {
  plan: AcademicPlan;
  board: BoardInteraction;
  progressByCourse?: ReadonlyMap<string, Pick<CourseProgress, 'status' | 'attemptCount' | 'selectedCourse'>>;
  otherCourseCodes?: ReadonlySet<string>;
  otherMalla?: 'antigua' | 'nueva';
  hasHistory?: boolean;
  onSelect: (course: AcademicCourse) => void;
}) {
  const { id, scroll, arrived, relationOrigin, relations, pointerFocus, showRelations, clearRelations, relationsAfterLeaving } = board;
  const { ref, scrollable, dragging, cancel: cancelDrag, wasDragged, handlers: boardHandlers } = scroll;
  const groups = useMemo(() => groupBySemester(plan.courses), [plan]);
  const creditsUnit = 'SCT';
  const hintId = `${id}-hint`;
  return <>
    <p id={hintId} className="academic-sr-only">Asignaturas por semestre. Abre una asignatura para consultar su nombre completo{hasHistory ? ', historial' : ''} y prerrequisitos. Arrastra con el mouse o usa los controles de semestres y las flechas del teclado para recorrer el tablero cuando no quepa completo.</p>
    <div ref={ref} id={id} className={`academic-board${scrollable ? ' academic-board--scrollable' : ''}${dragging ? ' academic-board--dragging' : ''}${arrived}`} tabIndex={0} role="region" aria-label="Asignaturas por semestre" aria-describedby={hintId}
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
              const record = progressByCourse?.get(course.code);
              const displayName = record?.selectedCourse?.name ?? course.name;
              const label = courseLabel(displayName);
              const linked = relations.get(course.code);
              const relation = course.code === relationOrigin ? 'origin' : linked?.direction;
              const link = linked ? (linked.depth === 1 ? 'direct' : 'indirect') : undefined;
              const other = otherCourseCodes?.has(course.code);
              return <li key={course.code}><button data-course-code={course.code} data-relation={relation} data-link={link} className={`academic-course${other ? ' academic-course--other' : ''}${record ? ` academic-course--${record.status}` : ''}${relation ? ` academic-course--relation-${relation}` : ''}${record && record.attemptCount > 1 ? ' academic-course--retry' : ''}`} type="button" aria-label={`Ver asignatura: ${label}${label !== courseTitle(displayName) ? ` (${courseTitle(displayName)})` : ''}${other ? `, malla ${otherMalla}` : ''}`} aria-describedby={`${id}-course-meta-${course.code}`}
                onPointerEnter={event => { if (event.pointerType === 'mouse' && !wasDragged()) showRelations(course.code); }}
                onPointerLeave={event => { if (event.pointerType === 'mouse') relationsAfterLeaving(RELATION_LEAVE_DELAY); }}
                onFocus={event => { if (!pointerFocus && event.currentTarget.matches(':focus-visible')) showRelations(course.code); }} onClick={event => {
                // Safari no enfoca botones al pulsarlos; el diálogo debe regresar al ramo.
                event.currentTarget.focus({ preventScroll: true });
                onSelect(course);
              }}>
                <span className="academic-course__origin-ring" aria-hidden="true" />
                {record && record.attemptCount > 1 && <span className="academic-course__attempt" aria-hidden="true">{record.attemptCount}</span>}
                <span className="academic-course__name">{label}</span>
                <span id={`${id}-course-meta-${course.code}`} className="academic-course__footer">
                  {record && record.attemptCount > 1 && <span className="academic-sr-only">Intento {record.attemptCount}. </span>}
                  {relation && <span className="academic-sr-only">{relation === 'origin' ? 'Origen de la cadena' : `Ligado ${link === 'direct' ? 'directamente' : 'indirectamente'} ${relation === 'before' ? 'antes' : 'después'}`}. Relación de referencia.</span>}
                  {record && <span className={record.status === 'unknown' ? 'academic-sr-only' : `academic-progress-badge academic-progress-badge--${record.status}`}>{progressLabels[record.status]}</span>}
                  <span>{other ? (otherMalla === 'antigua' ? 'Antigua' : 'Nueva') : creditsText(course, creditsUnit, '—')}</span>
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
  </>;
}

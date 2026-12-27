import { useEffect, useRef, useState } from 'react';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AcademicCourse, AcademicPlan } from '@cenit/contracts/academic';
import { semesterLabel } from '../model/group-by-semester.js';
import { progressLabels, type CourseProgress } from '../model/progress-presentation.js';
import { CourseConnections } from './CourseConnections.js';
import { courseTitle } from '../model/course-label.js';
import { creditsText } from '../model/credits.js';
import { glide } from '../../../shared/lib/glide.js';
import { displayDate } from '../../../shared/lib/dates.js';

const sourceStatusLabels = {
  example: 'Fuente del catálogo.',
  teamReviewed: 'Revisada por el equipo.',
  clientValidated: 'Validada institucionalmente.',
};
type Statuses = Map<string, CourseProgress>;

function Status({ record }: { record?: CourseProgress }) {
  return record ? <span className={`academic-detail-status academic-detail-status--${record.status}`}>{progressLabels[record.status]}</span> : null;
}

export function CatalogDetails({ course, plan, sourceLabel, hasPendingRecords, hasRepeatedElective, progress, studentName, statuses = new Map(), onSelect, onClose }: {
  course: AcademicCourse; plan: AcademicPlan; sourceLabel?: string; hasPendingRecords?: boolean; hasRepeatedElective?: boolean; progress?: CourseProgress; studentName?: string; statuses?: Statuses; onSelect: (course: AcademicCourse) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  // Al pasar a otro ramo la ficha sigue abierta y se lee desde arriba.
  useEffect(() => { void glide(body.current!, { top: 0 }); }, [course.code]);
  // La ficha que se abre no anima su contenido; al pasar a otro ramo entra desde el lado hacia el que se avanzó.
  const [from, setFrom] = useState<'before' | 'after'>();
  const swap = from ? 'cenit-swap' : undefined;
  // Open on the side away from the chosen course so it and its highlighted relations stay in view.
  const [side] = useState(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement.getBoundingClientRect() : null;
    return origin && origin.left + origin.width / 2 > window.innerWidth / 2 ? 'left' : 'right';
  });
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (!closing) return;
    const dialog = ref.current!;
    let active = true;
    // Flush the closing styles and wait for the browser's actual transitions.
    // A timer can expire before a delayed rendering frame starts the exit.
    const animations = dialog.getAnimations();
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) dialog.close();
    });
    return () => { active = false; };
  }, [closing]);
  const range = semesterLabel(course.semester, course.semesterEnd);
  const credits = creditsText(course, 'SCT');
  const lastGrade = progress?.attempts.at(-1)?.grade ?? null;
  return <dialog ref={ref} data-course-status={progress?.status} data-from={from} className={`academic-detail academic-detail--${side}${closing ? ' academic-detail--closing' : ''}`} aria-labelledby="academic-detail-title" onClose={onClose}
    onCancel={event => { event.preventDefault(); setClosing(true); }} onClick={event => {
    if (event.target === event.currentTarget) setClosing(true);
  }}>
    <div className="academic-detail__surface">
      <header className={`academic-detail__header${progress ? ' academic-detail__header--summary' : ''}`}>
        <div key={course.code} className={swap}><p className="academic-detail__eyebrow">{range} · {credits}{sourceLabel ? ` · ${sourceLabel}` : ''}</p>
          <h2 id="academic-detail-title">{courseTitle(progress?.selectedCourse?.name ?? course.name)}</h2>
          {progress?.selectedCourse && <p className="academic-detail__explanation">Bloque: {courseTitle(course.name)} · Curso {progress.selectedCourse.code}</p>}</div>
        <button type="button" className="cenit-button cenit-button--icon" aria-label="Cerrar detalle" autoFocus onClick={() => setClosing(true)}><XIcon size={18} aria-hidden="true" /></button>
      </header>
      {progress && <div className="academic-detail__summary">
        <p key={course.code} className={`academic-detail__state${swap ? ` ${swap}` : ''}`}><Status record={progress} />{progress.attemptCount > 1 && <span className="academic-attempt-chip">Intento {progress.attemptCount}</span>}{lastGrade && <span>Nota {lastGrade}</span>}</p>
        {studentName !== undefined && <p className="academic-detail__student">{studentName}</p>}
      </div>}
      <div ref={body} className="academic-detail__body">
          {hasRepeatedElective && <p className="academic-note" role="note">Este curso aparece asignado a más de un bloque en los datos extraídos de Argos. Se conservan las asignaciones y los intentos de cada bloque, pendientes de revisión de la extracción. No confirma una equivalencia entre bloques.</p>}
          {progress?.sourceHistoryPending && <p className="academic-note" role="note">El historial de origen de este curso contiene registros discrepantes o ambiguos. Se conserva el intento asignado al bloque; los registros adicionales quedan pendientes de revisión de la extracción de Argos.</p>}
          {course.semester !== course.semesterEnd && <p className="academic-note">Rotaciones del intervalo {range.replace('Semestres ', '')}, sin un orden asignado entre ellas.</p>}
          <CourseConnections course={course} plan={plan} statuses={statuses} onSelect={(next, direction) => { setFrom(direction); onSelect(next); }} />
          {progress && studentName !== undefined && <section className="academic-detail__section academic-detail__progress" aria-labelledby="academic-history-title">
            <h3 id="academic-history-title">Historial de intentos <span className="academic-detail__count">{progress.attemptCount}</span></h3>
            <div key={course.code} className={swap}>
              {progress.attempts.length === 0 ? <p className="academic-detail__explanation">Sin intentos registrados para esta asignatura.</p>
                : <table className="academic-history-table"><caption className="academic-sr-only">Intentos de {studentName} en esta asignatura</caption><thead><tr><th scope="col">Intento</th><th scope="col">Estado</th><th scope="col">Nota</th></tr></thead><tbody>{progress.attempts.map(attempt => <tr key={attempt.attemptNumber}><td>{attempt.attemptNumber}</td><td>{progressLabels[attempt.status]}</td><td>{attempt.grade ?? 'Sin nota'}</td></tr>)}</tbody></table>}
            </div>
          </section>}
          <details className="academic-detail__section academic-disclosure academic-plan-info">
            <summary><CaretRightIcon className="academic-disclosure__caret" size={12} aria-hidden="true" />Información del plan</summary>
            <dl className="academic-facts"><div><dt>Plan</dt><dd>{plan.name}</dd></div><div><dt>Créditos</dt><dd>{credits}</dd></div>{course.officialCode && <div><dt>Código oficial</dt><dd>{course.officialCode}</dd></div>}</dl>
            {hasPendingRecords && <p>Hay registros del historial por revisar.</p>}
            <dl className="academic-facts academic-plan-sources" aria-label="Fuentes del catálogo">{plan.sources.map(source => <div key={source.sourceId}>
              <dt>{source.title}</dt><dd>{sourceStatusLabels[source.validationStatus]}</dd>
              {source.reviewedAt && <dd>Revisada el <time dateTime={source.reviewedAt}>{displayDate(source.reviewedAt)}</time></dd>}
            </div>)}</dl>
          </details>
      </div>
    </div>
  </dialog>;
}

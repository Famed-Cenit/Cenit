import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AcademicPlan, ProgressResponse } from '@cenit/contracts/academic';
import { progressLabels } from '../model/progress-presentation.js';
import { initials } from '../model/student-search.js';

const order = ['passed', 'inProgress', 'failed', 'notTaken', 'unknown'] as const;
const credits = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

/**
 * Counts what the record already says; it does not infer prerequisites or project progress.
 * The bar is shown only when every course in the plan has credits, so it never rests on guesses.
 */
export function StudentProgressSummary({ plan, progress, onClear }: { plan: AcademicPlan; progress: ProgressResponse['data']; onClear?: () => void }) {
  const status = new Map(progress.courses.map(course => [course.code, course.status]));
  const counts = Object.fromEntries(order.map(key => [key, plan.courses.filter(course => (status.get(course.code) ?? 'notTaken') === key).length])) as Record<typeof order[number], number>;
  const known = plan.courses.every(course => course.credits !== null);
  const sum = (key: string) => plan.courses.reduce((total, course) => total + ((status.get(course.code) ?? 'notTaken') === key ? course.credits ?? 0 : 0), 0);
  const total = plan.courses.reduce((all, course) => all + (course.credits ?? 0), 0), passed = sum('passed'), ongoing = sum('inProgress');
  const imported = progress.origin === 'imported', source = progress.importSummary;
  return <section className="academic-student-summary" aria-label={`Avance de ${progress.student.name}`}>
    <div className="academic-student-card">
      <div className="academic-student-summary__person"><span aria-hidden="true">{initials(progress.student.name)}</span><div><strong>{progress.student.name}</strong><small>RUT {progress.student.rut}</small></div></div>
      {onClear && <button type="button" className="cenit-button cenit-button--icon academic-student-summary__clear" aria-label="Ver sólo catálogo" onClick={onClear}><XIcon size={14} aria-hidden="true" /></button>}
    </div>
    <div className="academic-student-card academic-student-summary__credits">
      {known && total > 0 ? <>
        <p><span>SCT aprobados</span><span><strong>{credits.format(passed)}</strong> de {credits.format(total)}</span></p>
        <div className="academic-credits-hover" tabIndex={0} aria-label={`${credits.format(passed)} SCT aprobados; ${credits.format(ongoing)} SCT en curso`}>
          <div className="academic-student-summary__bar" role="img" aria-label={`${credits.format(passed)} de ${credits.format(total)} créditos aprobados; ${credits.format(ongoing)} en curso`}><i data-status="passed" style={{ width: `${passed / total * 100}%` }} /><i data-status="inProgress" style={{ width: `${ongoing / total * 100}%` }} /></div>
          <span className="academic-credits-tooltip" aria-hidden="true">{credits.format(passed)} aprobados · {credits.format(ongoing)} en curso</span>
        </div>
      </> : <p>Créditos no informados</p>}
      {imported && source?.totalRows === 0 && <p>Sin registros de historial para este estudiante.</p>}
    </div>
    <div className="academic-student-card">
      {/* Each count carries the status color, so it doubles as the legend for the board. */}
      <ul className="academic-student-summary__counts" aria-label="Asignaturas por estado">{order.filter(key=>key!=='unknown' || (imported && counts.unknown > 0)).map(key => <li key={key} data-status={key}><span className={`academic-progress-dot academic-progress-dot--${key}`} aria-hidden="true" /><strong>{counts[key]}</strong><span>{progressLabels[key].toLocaleLowerCase('es-CL').replace(/a$/, counts[key] === 1 ? 'a' : 'as')}</span></li>)}</ul>
    </div>
  </section>;
}

import { useId, useState } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AcademicPlan, ProgressResponse } from '@cenit/contracts/academic';
import { progressLabels } from '../model/progress-presentation.js';
import { initials } from '../model/student-search.js';

const order = ['passed', 'inProgress', 'failed', 'notTaken', 'unknown'] as const;
const credits = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

/**
 * Counts what the record already says; it does not infer prerequisites or project progress.
 * SCT are shown only when every course in the plan has credits, so the bar never rests on guesses.
 */
export function StudentProgressSummary({ plan, progress, onClear }: { plan: AcademicPlan; progress: ProgressResponse['data']; onClear?: () => void }) {
  const status = new Map(progress.courses.map(course => [course.code, course.status]));
  const counts = Object.fromEntries(order.map(key => [key, plan.courses.filter(course => (status.get(course.code) ?? 'notTaken') === key).length])) as Record<typeof order[number], number>;
  const known = plan.courses.every(course => course.credits !== null);
  const sum = (key: string) => plan.courses.reduce((total, course) => total + ((status.get(course.code) ?? 'notTaken') === key ? course.credits ?? 0 : 0), 0);
  const total = plan.courses.reduce((all, course) => all + (course.credits ?? 0), 0), passed = sum('passed'), ongoing = sum('inProgress');
  const [detailOpen, setDetailOpen] = useState(false);
  const detailId = useId();
  const imported = progress.origin === 'imported', source = progress.importSummary;
  const detail = !source ? null : source.totalRows === 0
    ? `El respaldo de Argos no trae registros de historial para este estudiante. La malla del catálogo ${source.catalog} se muestra con todos los ramos como «Sin información».`
    : `Historial importado de Argos para el catálogo ${source.catalog}. Se muestran los intentos que coinciden con la malla y las electivas que Argos asignó a un bloque. Hay ${source.excludedRows} registros excluidos en la fuente, ${source.unmappedRows} sin correspondencia y ${source.conflictRows} en conflicto. Sin información no significa no cursada.`;
  return <section className="academic-student-summary" aria-label={`Avance de ${progress.student.name}`}>
    <div className="academic-student-card">
      <div className="academic-student-summary__person"><span aria-hidden="true">{initials(progress.student.name)}</span><div><strong>{progress.student.name}</strong><small>RUT {progress.student.rut}</small></div></div>
      {onClear && <button type="button" className="cenit-button cenit-button--icon academic-student-summary__clear" aria-label="Ver sólo catálogo" title="Ver sólo catálogo" onClick={onClear}><XIcon size={14} aria-hidden="true" /></button>}
    </div>
    <div className="academic-student-card academic-student-summary__credits">
      {imported ? <>
        <p>Historial parcial · Catálogo {source?.catalog}</p>
        {detail && <p>{source!.totalRows === 0 ? 'Argos no trae registros de este estudiante.' : '«Sin información» no significa no cursada.'}
          <button type="button" className="academic-student-summary__more" aria-expanded={detailOpen} aria-controls={detailOpen ? detailId : undefined} onClick={() => setDetailOpen(!detailOpen)}>{detailOpen ? 'Ocultar detalle' : 'Ver detalle'}</button></p>}
      </> : known && total > 0 ? <>
        <p><span>Créditos SCT aprobados</span><span><strong>{credits.format(passed)}</strong> de {credits.format(total)}</span></p>
        <div className="academic-student-summary__bar" role="img" aria-label={`${credits.format(passed)} de ${credits.format(total)} créditos aprobados; ${credits.format(ongoing)} en curso`}><i data-status="passed" style={{ width: `${passed / total * 100}%` }} /><i data-status="inProgress" style={{ width: `${ongoing / total * 100}%` }} /></div>
      </> : <p>Créditos no informados</p>}
    </div>
    <div className="academic-student-card">
      {/* Each count carries the status color, so it doubles as the legend for the board. */}
      <ul className="academic-student-summary__counts" aria-label="Asignaturas por estado">{order.filter(key=>key!=='unknown' || imported).map(key => <li key={key} data-status={key}><span className={`academic-progress-dot academic-progress-dot--${key}`} aria-hidden="true" /><strong>{counts[key]}</strong><span>{progressLabels[key].toLocaleLowerCase('es-CL').replace(/a$/, counts[key] === 1 ? 'a' : 'as')}</span></li>)}</ul>
    </div>
    {detailOpen && detail && <p id={detailId} className="academic-student-summary__detail">{detail}</p>}
  </section>;
}

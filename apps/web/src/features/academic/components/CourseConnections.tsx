import { useEffect, useRef, type ReactNode } from 'react';
import { HourglassIcon } from '@phosphor-icons/react/dist/csr/Hourglass';
import type { AcademicCourse, AcademicPlan, Prerequisite } from '@cenit/contracts/academic';
import { courseLabel, courseTitle } from '../model/course-label.js';
import { courseNeighbors } from '../model/course-relations.js';
import { progressLabels, type CourseProgress } from '../model/progress-presentation.js';
import { creditsText } from '../model/credits.js';
import { useSmoothHeight } from '../../../shared/lib/use-smooth-height.js';

type Statuses = Map<string, CourseProgress>;
const fullName = (plan: AcademicPlan, code: string) => courseTitle(plan.courses.find(course => course.code === code)?.name ?? code);

// Las reglas con grupos anidados no caben en una columna: se leen como lista.
function NestedRule({ rule, plan }: { rule: Prerequisite; plan: AcademicPlan }) {
  if (rule.kind === 'course') return <>{fullName(plan, rule.code)}</>;
  if (rule.kind !== 'allOf' && rule.kind !== 'anyOf') return <>{rule.kind === 'none' ? 'Sin prerrequisitos' : rule.description}</>;
  return <><p>{rule.kind === 'allOf' ? 'Todos los siguientes:' : 'Al menos uno de los siguientes:'}</p>
    <ul className="academic-rule">{rule.rules.map((child, index) => <li key={index}><NestedRule rule={child} plan={plan} /></li>)}</ul></>;
}

const isFlat = (rule: Prerequisite) => rule.kind === 'course' || ((rule.kind === 'allOf' || rule.kind === 'anyOf') && rule.rules.every(child => child.kind === 'course'));

/** El título de la columna dice la regla; sin una regla registrada las flechas sólo son «Antes». */
function beforeTitle(rule: Prerequisite, count: number, unconfirmed: string[]) {
  if (!isFlat(rule) || unconfirmed.length > 0) return 'Antes';
  if (rule.kind === 'course' || count < 2) return 'Requiere';
  return rule.kind === 'anyOf' ? 'Requiere uno' : count === 2 ? 'Requiere ambos' : 'Requiere todos';
}

const emptyBefore = (rule: Prerequisite) => rule.kind === 'none' ? 'Sin prerrequisitos' : rule.kind === 'pending' ? 'Por confirmar' : 'Sin conexiones';

// Sólo lo que las columnas no alcanzan a decir.
function RuleNote({ rule, plan, before, unconfirmed }: { rule: Prerequisite; plan: AcademicPlan; before: string[]; unconfirmed: string[] }) {
  let note: ReactNode;
  if (rule.kind === 'unsupported') note = <div className="academic-detail-callout"><HourglassIcon size={18} aria-hidden="true" /><div><p>Condición especial</p><p className="academic-detail__explanation">{rule.description}</p></div></div>;
  else if (rule.kind === 'pending') note = before.length > 0 && <p className="academic-step__pending"><HourglassIcon size={15} aria-hidden="true" />Prerrequisitos por confirmar</p>;
  else {
    note = <>
      {(rule.kind === 'allOf' || rule.kind === 'anyOf') && !isFlat(rule) && <NestedRule rule={rule} plan={plan} />}
      {unconfirmed.length > 0 && <p className="academic-step__pending"><HourglassIcon size={15} aria-hidden="true" />Por confirmar: {unconfirmed.map(code => fullName(plan, code)).join(', ')}</p>}
    </>;
  }
  return <div className="academic-step__rule" aria-live="polite">{note}</div>;
}

/** Un paso a cada lado: lo anterior, este ramo y lo que abre. Elegir un ramo abre su ficha. */
export function CourseConnections({ course, plan, statuses, onSelect }: { course: AcademicCourse; plan: AcademicPlan; statuses: Statuses; onSelect: (course: AcademicCourse, from: 'before' | 'after') => void }) {
  const { before, after, unconfirmed } = courseNeighbors(plan, course.code);
  // El botón pulsado desaparece al cambiar de ficha: el foco sigue al ramo elegido.
  const centerRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) centerRef.current?.focus({ preventScroll: true }); }, [course.code]);
  const diagram = useRef<HTMLDivElement>(null);
  useSmoothHeight(diagram, course.code);

  function card(cardCode: string, side?: 'before' | 'after') {
    const item = plan.courses.find(candidate => candidate.code === cardCode)!;
    const status = statuses.get(cardCode)?.status;
    const known = status && status !== 'unknown';
    const title = courseTitle(item.name);
    const content = <>
      {/* Nombre corto, como en la malla: el completo ya está en la cabecera. */}
      <span className="academic-step__name">{courseLabel(item.name)}</span>
      <span className={`academic-step__meta${known ? ` academic-progress-badge academic-progress-badge--${status}` : ''}`}>{known ? progressLabels[status] : creditsText(item)}</span>
    </>;
    const label = `${title}${status ? `, ${progressLabels[status]}` : ''}`;
    if (!side) return <div ref={centerRef} tabIndex={-1} role="group" aria-label={label} title={title} className="academic-step__card academic-step__card--center" data-status={status}>{content}</div>;
    return <button type="button" className="academic-step__card" data-status={status} title={title} aria-label={`Ver ficha de ${label}`} onClick={() => { moved.current = true; onSelect(item, side); }}>{content}</button>;
  }
  function column(side: 'before' | 'after', title: string, codes: string[], empty: string) {
    return <div className={`academic-step__column academic-step__column--${side}`}>
      <h4 id={`academic-step-${side}`}>{title}</h4>
      {codes.length === 0 ? <p className="academic-step__empty">{empty}</p>
        : <ul aria-labelledby={`academic-step-${side}`}>{codes.map(item => <li key={item}>{card(item, side)}</li>)}</ul>}
    </div>;
  }

  const rule = course.prerequisites;
  return <section className="academic-detail__section" aria-labelledby="academic-connections-title">
    <h3 id="academic-connections-title">Conexiones</h3>
    <div ref={diagram} className="academic-step__frame">
      {/* La clave reinicia la entrada de tarjetas y líneas en cada ramo. */}
      <div key={course.code} className="academic-step">
        {column('before', beforeTitle(rule, before.length, unconfirmed), before, emptyBefore(rule))}
        <div className={`academic-step__column academic-step__column--center${before.length ? ' academic-step__column--from' : ''}${after.length ? ' academic-step__column--to' : ''}`}>
          <h4>Este ramo</h4>
          <ul><li>{card(course.code)}</li></ul>
        </div>
        {column('after', 'Después', after, 'Sin conexiones')}
      </div>
    </div>
    <RuleNote rule={rule} plan={plan} before={before} unconfirmed={unconfirmed} />
  </section>;
}

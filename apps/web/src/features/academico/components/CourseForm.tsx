import { useState } from 'react';
import type { Icon } from '@phosphor-icons/react';
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen';
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle';
import { HourglassMediumIcon } from '@phosphor-icons/react/dist/csr/HourglassMedium';
import { ListChecksIcon } from '@phosphor-icons/react/dist/csr/ListChecks';
import { ShuffleIcon } from '@phosphor-icons/react/dist/csr/Shuffle';
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AcademicCourse } from '@cenit/contracts/academic';
import { Combobox } from '../../../shared/components/Combobox.js';
import { FolderIcon } from '../../../shared/components/Folder.js';
import { Select } from '../../../shared/components/Select.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { changeCourse, dependents, MAX_SEMESTERS, readRule, removeCourse, writeRule, type Draft, type RuleMode } from '../model/catalog-draft.js';
import { courseTitle } from '../model/course-label.js';
import { semesterLabel } from '../model/group-by-semester.js';

const modes: [Exclude<RuleMode, 'other'>, string, Icon][] = [['none', 'Sin requisitos', CheckCircleIcon], ['all', 'Pide todos', ListChecksIcon], ['any', 'Pide cualquiera', ShuffleIcon], ['pending', 'Por confirmar', HourglassMediumIcon]];
const semesters = Array.from({ length: MAX_SEMESTERS }, (_, index) => ({ value: String(index + 1), label: semesterLabel(index + 1).replace('Semestre ', '') }));
const creditsOf = (text: string) => { const value = Number(text.replace(',', '.')); return /^\d{1,4}(?:[.,]\d{1,2})?$/.test(text) && value > 0 ? value : null; };

/** Ficha de un ramo. Cada cambio se ve enseguida en el tablero y se guarda junto con el resto de la malla. */
export function CourseForm({ course, draft, used, onChange, close }: { course: AcademicCourse; draft: Draft; used: boolean; onChange: (draft: Draft) => void; close: () => void }) {
  const [credits, setCredits] = useState(course.credits === null ? '' : String(course.credits).replace('.', ',')), [search, setSearch] = useState('');
  // El nombre importado viene abreviado y en mayúsculas: se edita como se lee y sólo cambia si alguien lo escribe.
  const [name, setName] = useState(courseTitle(course.name));
  const rule = readRule(course, draft.relations);
  // El modo elegido se recuerda aunque todavía no haya ramos que exigir.
  const [mode, setMode] = useState<RuleMode>(rule.mode);
  const change = (next: Partial<AcademicCourse>) => onChange(changeCourse(draft, course.code, next));
  const require = (next: Exclude<RuleMode, 'other'>, codes: string[]) => { setMode(next); onChange(writeRule(draft, course.code, next, codes)); };
  const blocked = dependents(draft, course.code), names = new Map(draft.courses.map(item => [item.code, courseTitle(item.name)]));
  const options = draft.courses.filter(item => item.code !== course.code && !blocked.has(item.code) && !rule.codes.includes(item.code))
    .map(item => ({ value: courseTitle(item.name), id: item.code, label: semesterLabel(item.semester, item.semesterEnd) }));
  return <form className="ficha" onSubmit={event => { event.preventDefault(); close(); }}>
    <header><FolderIcon><BookOpenIcon weight="fill" /></FolderIcon><div><h2 id="course-title">{courseTitle(course.name) || 'Ramo sin nombre'}</h2><p>{semesterLabel(course.semester, course.semesterEnd)}</p></div>
      <button type="button" className="data-action" data-close aria-label="Cerrar ficha" onClick={close}><XIcon size={15} aria-hidden="true" /></button></header>
    <fieldset>
      <label className="ficha-field">Nombre del ramo<input {...noAutofill('course-name')} className="cenit-input" autoFocus required maxLength={200} value={name} onChange={event => { setName(event.target.value); change({ name: event.target.value }); }} /></label>
      <div className="ficha-pair">
        <label className="ficha-field">Código<input {...noAutofill('course-code')} className="cenit-input" maxLength={50} placeholder="Sin código" value={course.officialCode ?? ''} onChange={event => change({ officialCode: event.target.value.trim() || null })} /></label>
        <label className="ficha-field">Créditos SCT<input {...noAutofill('course-credits')} className="cenit-input" inputMode="decimal" maxLength={7} placeholder="Sin informar" pattern="[0-9]{1,4}([.,][0-9]{1,2})?" title="Un número mayor que cero, con hasta dos decimales" value={credits} onChange={event => { setCredits(event.target.value); change({ credits: creditsOf(event.target.value) }); }} /></label>
        <div className="ficha-field"><span>Desde el semestre</span><Select label="Desde el semestre" value={String(course.semester)} options={semesters} onValueChange={value => change({ semester: Number(value), semesterEnd: Math.max(Number(value), course.semesterEnd - course.semester + Number(value) > MAX_SEMESTERS ? MAX_SEMESTERS : course.semesterEnd - course.semester + Number(value)) })} /></div>
        <div className="ficha-field"><span>Hasta el semestre</span><Select label="Hasta el semestre" value={String(course.semesterEnd)} options={semesters.filter(item => Number(item.value) >= course.semester)} onValueChange={value => change({ semesterEnd: Number(value) })} /></div>
      </div>
      <div role="radiogroup" aria-labelledby="course-rule"><h3 id="course-rule">Requisitos</h3><div className="ficha-choices">
        {modes.map(([key, label, ModeIcon]) => <label key={key} className="ficha-choice"><input type="radio" name="course-rule" checked={mode === key} onChange={() => require(key, key === 'none' ? [] : rule.codes)} /><ModeIcon size={24} weight="fill" aria-hidden="true" /><strong>{label}</strong></label>)}
      </div></div>
      {mode === 'other' && <p>Este ramo combina «todos» y «cualquiera». La regla se conserva mientras no elijas otra.</p>}
      {mode !== 'none' && <div className="course-requires cenit-swap">
        {rule.codes.length > 0 && <ul>{rule.codes.map(code => <li key={code} className="cenit-swap"><span>{names.get(code)}</span>{mode !== 'other' && <button type="button" aria-label={`Quitar requisito ${names.get(code)}`} onClick={() => require(mode, rule.codes.filter(item => item !== code))}><XIcon size={14} aria-hidden="true" /></button>}</li>)}</ul>}
        {mode !== 'other' && <Combobox className="cenit-input" aria-label="Agregar requisito" placeholder={rule.codes.length ? 'Agregar otro ramo' : 'Busca el ramo que pide'} value={search} onValueChange={setSearch} options={options} emptyText="Ningún ramo disponible con ese nombre"
          onPick={option => { require(mode, [...rule.codes, option.id!]); setSearch(''); }} onBlur={() => setSearch('')} />}
      </div>}
      {used && <p>Hay estudiantes con este ramo en su historial: puedes editarlo, pero no quitarlo.</p>}
    </fieldset>
    <footer className="course-footer"><button type="button" className="cenit-button" disabled={used} onClick={() => { close(); onChange(removeCourse(draft, course.code)); }}><TrashIcon size={18} aria-hidden="true" />Quitar ramo</button><button type="submit" className="cenit-button cenit-button--primary">Listo</button></footer>
  </form>;
}

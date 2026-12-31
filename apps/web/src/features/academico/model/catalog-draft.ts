import type { AcademicCourse, EditableCatalog, Prerequisite } from '@cenit/contracts/academic';
import { groupBySemester } from './group-by-semester.js';

export type Draft = Pick<EditableCatalog, 'name' | 'label' | 'courses' | 'relations'>;
/** Cómo se cumplen los requisitos. `other` es una regla compuesta que se conserva hasta que se elija otra. */
export type RuleMode = 'pending' | 'none' | 'all' | 'any' | 'other';
export const MAX_SEMESTERS = 20;
const pending: Prerequisite = { kind: 'pending', description: 'Requisitos por confirmar.' };

function mentioned(rule: Prerequisite): string[] {
  return rule.kind === 'course' ? [rule.code] : rule.kind === 'allOf' || rule.kind === 'anyOf' ? rule.rules.flatMap(mentioned) : [];
}
export function readRule(course: AcademicCourse, relations: Draft['relations']): { mode: RuleMode; codes: string[] } {
  const rule = course.prerequisites, simple = (rules: Prerequisite[]) => rules.every(item => item.kind === 'course');
  if (rule.kind === 'none') return { mode: 'none', codes: [] };
  if (rule.kind === 'pending') return { mode: 'pending', codes: relations.filter(item => item.toCode === course.code).map(item => item.fromCode) };
  const mode = rule.kind === 'course' || (rule.kind === 'allOf' && simple(rule.rules)) ? 'all' : rule.kind === 'anyOf' && simple(rule.rules) ? 'any' : 'other';
  return { mode, codes: [...new Set(mentioned(rule))] };
}
/** Sin ramos elegidos, «todos» y «cualquiera» todavía no dicen nada: la regla queda por confirmar. */
export function writeRule(draft: Draft, code: string, mode: Exclude<RuleMode, 'other'>, codes: string[]): Draft {
  const rules = codes.map((item): Prerequisite => ({ kind: 'course', code: item }));
  return { ...draft, relations: [...draft.relations.filter(item => item.toCode !== code), ...(mode === 'none' ? [] : codes.map(fromCode => ({ fromCode, toCode: code })))],
    courses: draft.courses.map(course => course.code !== code ? course : { ...course, prerequisites: mode === 'none' ? { kind: 'none' }
      : mode === 'pending' || !rules.length ? course.prerequisites.kind === 'pending' ? course.prerequisites : pending
      : rules.length === 1 ? rules[0]! : { kind: mode === 'all' ? 'allOf' : 'anyOf', rules } }) };
}
/** Ramos que ya dependen de `code`, directa o indirectamente: no pueden ser sus requisitos porque cerrarían un círculo. */
export function dependents(draft: Draft, code: string) {
  const next = new Map<string, string[]>(), found = new Set<string>(), link = (from: string, to: string) => next.set(from, [...next.get(from) ?? [], to]);
  draft.relations.forEach(item => link(item.fromCode, item.toCode));
  draft.courses.forEach(course => mentioned(course.prerequisites).forEach(from => link(from, course.code)));
  const queue = [code];
  for (const item of queue) for (const to of next.get(item) ?? []) if (!found.has(to)) { found.add(to); queue.push(to); }
  return found;
}
function without(rule: Prerequisite, code: string): Prerequisite | null {
  if (rule.kind === 'course') return rule.code === code ? null : rule;
  if (rule.kind !== 'allOf' && rule.kind !== 'anyOf') return rule;
  const rules = rule.rules.flatMap(item => without(item, code) ?? []);
  return rules.length > 1 ? { ...rule, rules } : rules[0] ?? null;
}
export const removeCourse = (draft: Draft, code: string): Draft => ({ ...draft,
  relations: draft.relations.filter(item => item.fromCode !== code && item.toCode !== code),
  courses: draft.courses.filter(course => course.code !== code).map(course => mentioned(course.prerequisites).includes(code) ? { ...course, prerequisites: without(course.prerequisites, code) ?? pending } : course) });
export const changeCourse = (draft: Draft, code: string, change: Partial<AcademicCourse>): Draft =>
  ({ ...draft, courses: draft.courses.map(course => course.code === code ? { ...course, ...change } : course) });
export function addCourse(draft: Draft, name: string, semester: number): Draft {
  // Identificador interno: no se muestra ni se reutiliza mientras exista otro igual en la malla.
  const last = Math.max(0, ...draft.courses.map(course => Number(/^RAMO-(\d+)$/.exec(course.code)?.[1] ?? 0)));
  return { ...draft, courses: [...draft.courses, { code: `RAMO-${String(last + 1).padStart(3, '0')}`, codeKind: 'internal', officialCode: null, name, semester, semesterEnd: semester, credits: null, displayOrder: draft.courses.length + 1, prerequisites: pending }] };
}
/** Lleva un ramo a otra columna; `before` es el ramo que queda debajo y, sin él, va al final. */
export function moveCourse(draft: Draft, code: string, column: { semester: number; semesterEnd: number }, before?: string): Draft {
  const course = draft.courses.find(item => item.code === code);
  if (!course || before === code) return draft;
  const rest = draft.courses.filter(item => item.code !== code), index = before ? rest.findIndex(item => item.code === before) : rest.length;
  return { ...draft, courses: [...rest.slice(0, index), { ...course, semester: column.semester, semesterEnd: column.semesterEnd }, ...rest.slice(index)] };
}
/** Columnas del tablero: los semestres con ramos, los intervalos y los vacíos hasta `semesters`. */
export function columns(courses: readonly AcademicCourse[], semesters: number) {
  // El orden del borrador es el de la lista; `displayOrder` lo asigna el servidor al guardar.
  const groups = groupBySemester(courses.map((course, index) => ({ ...course, displayOrder: index + 1 })));
  const empty = Array.from({ length: semesters }, (_, index) => index + 1).filter(semester => !groups.some(group => group.semester <= semester && semester <= group.semesterEnd));
  return [...groups, ...empty.map(semester => ({ semester, semesterEnd: semester, courses: [] as AcademicCourse[] }))].sort((a, b) => a.semester - b.semester || a.semesterEnd - b.semesterEnd);
}
export const lastSemester = (courses: readonly AcademicCourse[]) => Math.max(0, ...courses.map(course => course.semesterEnd));
/** Cuántas cosas cambiaron respecto de lo guardado: nombres, ramos nuevos, quitados o editados y el orden. */
export function countChanges(saved: Draft, draft: Draft) {
  const describe = (source: Draft) => new Map(source.courses.map(({ displayOrder: _, ...course }) => [course.code, JSON.stringify([course, source.relations.filter(item => item.toCode === course.code).map(item => item.fromCode).sort()])]));
  const before = describe(saved), after = describe(draft), common = (source: Draft, other: Map<string, string>) => source.courses.filter(course => other.has(course.code)).map(course => course.code).join();
  return [...new Set([...before.keys(), ...after.keys()])].filter(code => before.get(code) !== after.get(code)).length
    + Number(common(saved, after) !== common(draft, before)) + Number(saved.name !== draft.name) + Number(saved.label !== draft.label);
}

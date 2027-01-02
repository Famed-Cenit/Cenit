import { describe, expect, it } from 'vitest';
import { addCourse, changeCourse, columns, countChanges, dependents, moveCourse, readRule, removeCourse, writeRule, type Draft } from './catalog-draft.js';

const blank: Draft = { name: 'Carrera ficticia', label: 'Malla de prueba', courses: [], relations: [] };
const three = ['Uno', 'Dos', 'Tres'].reduce((draft, name, index) => addCourse(draft, name, index + 1), blank);
const [one, two, last] = three.courses.map(course => course.code) as [string, string, string];
const rule = (draft: Draft, code: string) => readRule(draft.courses.find(course => course.code === code)!, draft.relations);

describe('borrador de una malla', () => {
  it('un ramo nuevo queda con requisitos por confirmar y un identificador propio', () => {
    expect(new Set([one, two, last]).size).toBe(3);
    expect(rule(three, one)).toEqual({ mode: 'pending', codes: [] });
    expect(addCourse(removeCourse(three, one), 'Cuatro', 1).courses.at(-1)!.code).not.toBe(last);
  });
  it('escribe y lee requisitos, con sus flechas', () => {
    const all = writeRule(three, last, 'all', [one, two]);
    expect(rule(all, last)).toEqual({ mode: 'all', codes: [one, two] });
    expect(all.relations).toEqual([{ fromCode: one, toCode: last }, { fromCode: two, toCode: last }]);
    expect(rule(writeRule(all, last, 'any', [one, two]), last).mode).toBe('any');
    expect(writeRule(all, last, 'none', [one]).relations).toEqual([]);
    expect(rule(writeRule(three, last, 'all', []), last).mode).toBe('pending');
  });
  it('no ofrece como requisito lo que ya depende del ramo', () => {
    const chain = writeRule(writeRule(three, two, 'all', [one]), last, 'pending', [two]);
    expect([...dependents(chain, one)]).toEqual([two, last]);
    expect(dependents(chain, last).size).toBe(0);
  });
  it('quitar un ramo limpia las reglas que lo nombraban', () => {
    const all = writeRule(three, last, 'all', [one, two]);
    expect(rule(removeCourse(all, one), last)).toEqual({ mode: 'all', codes: [two] });
    expect(rule(removeCourse(removeCourse(all, one), two), last)).toEqual({ mode: 'pending', codes: [] });
    expect(removeCourse(all, one).relations).toEqual([{ fromCode: two, toCode: last }]);
  });
  it('una regla compuesta se conserva como tal', () => {
    const nested = changeCourse(three, last, { prerequisites: { kind: 'allOf', rules: [{ kind: 'course', code: one }, { kind: 'anyOf', rules: [{ kind: 'course', code: two }, { kind: 'course', code: one }] }] } });
    expect(rule(nested, last)).toEqual({ mode: 'other', codes: [one, two] });
  });
  it('mueve ramos entre columnas y muestra los semestres vacíos', () => {
    const moved = moveCourse(three, last, { semester: 1, semesterEnd: 1 }, one);
    expect(columns(moved.courses, 4).map(column => column.courses.map(course => course.code))).toEqual([[last, one], [two], [], []]);
    const range = changeCourse(three, last, { semester: 3, semesterEnd: 4 });
    expect(columns(range.courses, 4).map(column => [column.semester, column.semesterEnd])).toEqual([[1, 1], [2, 2], [3, 4]]);
  });
  it('cuenta los cambios sin guardar', () => {
    expect(countChanges(three, three)).toBe(0);
    expect(countChanges(three, changeCourse(three, one, { name: 'Otro nombre' }))).toBe(1);
    expect(countChanges(three, { ...removeCourse(three, one), label: 'Otra' })).toBe(2);
    expect(countChanges(three, moveCourse(three, last, { semester: 3, semesterEnd: 3 }, one))).toBe(1);
  });
});

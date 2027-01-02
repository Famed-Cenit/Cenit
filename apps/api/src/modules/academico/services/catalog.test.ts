import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkStructure, leavesTwins, validateCatalog, type NamedCatalog } from './catalog.js';
import type { AcademicPlan } from '@cenit/contracts/academic';
const source = (): AcademicPlan => JSON.parse(readFileSync('catalogs/academic/nutricion-2027-r1.json', 'utf8'));
describe('validación del catálogo', () => {
  it('conserva 52 asignaturas, SCT y bloque IX–X sin inferir reglas', () => {
    const plan = validateCatalog(source());
    expect(plan.courses).toHaveLength(52);
    expect(plan.courses.reduce((sum, c) => sum + (c.credits ?? 0), 0)).toBe(305);
    expect(plan.courses.filter(c => c.semester === 9)).toHaveLength(4);
    expect(plan.courses.filter(c => c.semester === 9).every(c => c.semesterEnd === 10)).toBe(true);
    expect(plan.courses.every(c => c.prerequisites.kind === 'pending' && c.officialCode === null)).toBe(true);
  });
  it.each(['duplicate', 'missing', 'self', 'cycle', 'semester', 'source', 'pending-as-none'] as const)('rechaza %s', kind => {
    const p = source(); const first = p.courses[0]!;
    if (kind === 'duplicate') p.courses[1]!.code = first.code;
    if (kind === 'missing') p.prerequisiteEdges[0]!.fromCode = 'NO-EXISTE';
    if (kind === 'self') p.prerequisiteEdges[0]!.fromCode = p.prerequisiteEdges[0]!.toCode;
    if (kind === 'cycle') p.prerequisiteEdges.push({ ...p.prerequisiteEdges[0]!, fromCode: p.prerequisiteEdges[0]!.toCode, toCode: p.prerequisiteEdges[0]!.fromCode });
    if (kind === 'semester') first.semesterEnd = 0;
    if (kind === 'source') p.prerequisiteEdges[0]!.sourceId = 'ausente';
    if (kind === 'pending-as-none') p.courses.find(c => c.code === p.prerequisiteEdges[0]!.toCode)!.prerequisites = { kind: 'none' };
    expect(() => validateCatalog(p)).toThrow();
  });
  it('valida referencias y ciclos también dentro de AND/OR', () => {
    const p = source(); p.prerequisiteEdges = [];
    p.courses[0]!.prerequisites = { kind: 'anyOf', rules: [{ kind: 'course', code: p.courses[1]!.code }, { kind: 'none' }] };
    p.courses[1]!.prerequisites = { kind: 'course', code: p.courses[0]!.code };
    expect(() => validateCatalog(p)).toThrow(/ y .+ se piden entre sí\. Quita uno/);
  });
  it('los mensajes nombran los ramos y dicen qué corregir', () => {
    const [a, b, c] = ['ANATOMÍA II', 'Fisiología', 'Bioquímica'];
    const failure = (change: (courses: AcademicPlan['courses']) => void) => {
      const p = source(); p.prerequisiteEdges = [];
      [a, b, c].forEach((name, index) => { p.courses[index]!.name = name!; });
      change(p.courses);
      try { validateCatalog(p); } catch (error) { return (error as Error).message; }
    };
    const needs = (courses: AcademicPlan['courses'], index: number, other: number) => { courses[index]!.prerequisites = { kind: 'course', code: courses[other]!.code }; };
    expect(failure(courses => { needs(courses, 0, 1); needs(courses, 1, 0); })).toBe('«Anatomía II» y «Fisiología» se piden entre sí. Quita uno de esos requisitos.');
    expect(failure(courses => { needs(courses, 1, 0); needs(courses, 2, 1); needs(courses, 0, 2); })).toBe('Hay ramos que se piden en círculo: «Anatomía II» → «Fisiología» → «Bioquímica» → «Anatomía II». Quita uno de esos requisitos.');
    expect(failure(courses => needs(courses, 1, 1))).toBe('«Fisiología» se pide a sí mismo. Quita ese requisito.');
    expect(failure(courses => { courses[2]!.prerequisites = { kind: 'course', code: 'YA-NO' }; })).toBe('«Bioquímica» pide un ramo que no está en la malla (YA-NO). Quita ese requisito o agrega el ramo.');
    expect(failure(courses => { courses[1]!.code = courses[0]!.code; })).toMatch(/^«Anatomía II» y «Fisiología» tienen el mismo código/);
    expect(failure(courses => { courses[1]!.semester = 3; courses[1]!.semesterEnd = 2; })).toMatch(/^«Fisiología» termina en un semestre anterior/);
  });
  it('sólo cuentan como repetidas las mallas que el cambio deja iguales a la vista', () => {
    const item = (id: string, planId: string, name: string, label: string | null, version = id): NamedCatalog => ({ id, planId, version, name, label });
    const before = [item('1', 'nut', 'Nutrición', null, 'argos-202610'), item('2', 'nut', 'Nutrición', null, 'argos-202610-r2'), item('3', 'enf', 'Enfermería', 'Malla 1'), item('4', 'kin', 'Kinesiología', 'Malla 1'), item('5', 'kin', 'Kinesiología', 'Malla 2')];
    const rename = (planId: string, name: string) => before.map(value => value.planId === planId ? { ...value, name } : value);
    expect(leavesTwins(before, before)).toBe(false);
    expect(leavesTwins(before, rename('nut', 'Nutrición y Dietética'))).toBe(false);
    expect(leavesTwins(before, rename('enf', ' KINESIOLOGIA '))).toBe(true);
    expect(leavesTwins(before, before.map(value => value.id === '5' ? { ...value, label: 'malla  1' } : value))).toBe(true);
    expect(leavesTwins(before, before.map(value => value.id === '3' ? { ...value, label: 'Malla 2' } : value))).toBe(false);
    expect(leavesTwins(before, [...before, item('', '', 'enfermeria', 'Malla 1')])).toBe(true);
    expect(leavesTwins(before, [...before, item('', '', 'Nutrición', 'Malla nueva · 202610')])).toBe(true);
    expect(leavesTwins(before, [...before, item('', '', 'Enfermería', 'Malla 2')])).toBe(false);
  });
  it('rechaza reglas excesivamente profundas antes de desbordar validación', () => {
    const p = source(); let rule: unknown = { kind: 'none' };
    for (let i = 0; i < 50; i++) rule = { kind: 'allOf', rules: [rule, { kind: 'none' }] };
    (p.courses[0] as unknown as { prerequisites: unknown }).prerequisites = rule;
    expect(() => validateCatalog(p)).toThrow(/grupos anidados/);
    for (let i = 0; i < 100_000; i++) rule = [rule];
    expect(() => checkStructure(rule)).toThrow(/grupos anidados/);
  });
});

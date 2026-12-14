import { expect, it } from 'vitest';
import { courseNeighbors, courseRelations } from './course-relations.js';
import { relationPlan } from '../../../../../../tests/e2e/support/academic-relations.js';

it('recorre sólo descendientes, conserva distancia mínima y evita duplicados, ciclos y referencias rotas', () => {
  const plan = structuredClone(relationPlan);
  plan.prerequisiteEdges.push({ ...plan.prerequisiteEdges[0]!, fromCode: 'E', toCode: 'A' }, { ...plan.prerequisiteEdges[0]!, fromCode: 'A', toCode: 'NO-EXISTE' });
  expect([...courseRelations(plan, 'A')]).toEqual([
    ['B', { depth: 1, via: 'A' }], ['C', { depth: 1, via: 'A' }],
    ['D', { depth: 2, via: 'B' }], ['E', { depth: 3, via: 'D' }],
    ['F', { depth: 4, via: 'E' }], ['G', { depth: 5, via: 'F' }], ['H', { depth: 6, via: 'G' }],
    ['I', { depth: 7, via: 'H' }], ['J', { depth: 8, via: 'I' }], ['K', { depth: 9, via: 'J' }],
  ]);
  expect([...courseRelations(relationPlan, 'B').keys()]).toEqual(['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']);
  expect(courseRelations(relationPlan, 'Z').size).toBe(0);
});

it('da un solo paso y separa las referencias que ninguna regla confirma', () => {
  const plan = structuredClone(relationPlan);
  const target = plan.courses.find(course => course.code === 'D')!;
  target.prerequisites = { kind: 'allOf', rules: [{ kind: 'course', code: 'B' }, { kind: 'course', code: 'X' }] };
  plan.prerequisiteEdges.push({ ...plan.prerequisiteEdges[0]!, fromCode: 'NO-EXISTE', toCode: 'D' });
  expect(courseNeighbors(plan, 'D')).toEqual({ before: ['B', 'X', 'C'], after: ['E'], unconfirmed: ['C'] });
  // Una regla sin flecha propia también conecta hacia adelante.
  expect(courseNeighbors(plan, 'X').after).toEqual(['P2', 'D']);
  expect(courseNeighbors(plan, 'Z')).toEqual({ before: [], after: [], unconfirmed: [] });
});

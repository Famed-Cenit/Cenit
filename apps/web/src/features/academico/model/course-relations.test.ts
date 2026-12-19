import { expect, it } from 'vitest';
import { courseNeighbors, courseRelations } from './course-relations.js';
import { relationPlan } from '../../../../../../tests/e2e/support/academic-relations.js';

it('recorre hacia adelante y hacia atrás, conserva distancia mínima y evita duplicados, ciclos y referencias rotas', () => {
  const plan = structuredClone(relationPlan);
  plan.prerequisiteEdges.push({ ...plan.prerequisiteEdges[0]!, fromCode: 'E', toCode: 'A' }, { ...plan.prerequisiteEdges[0]!, fromCode: 'A', toCode: 'NO-EXISTE' });
  expect([...courseRelations(plan, 'A')]).toEqual([
    ['B', { depth: 1, via: 'A', direction: 'after' }], ['C', { depth: 1, via: 'A', direction: 'after' }],
    ['D', { depth: 2, via: 'B', direction: 'after' }], ['E', { depth: 3, via: 'D', direction: 'after' }],
    ['F', { depth: 4, via: 'E', direction: 'after' }], ['G', { depth: 5, via: 'F', direction: 'after' }], ['H', { depth: 6, via: 'G', direction: 'after' }],
    ['I', { depth: 7, via: 'H', direction: 'after' }], ['J', { depth: 8, via: 'I', direction: 'after' }], ['K', { depth: 9, via: 'J', direction: 'after' }],
  ]);
  expect([...courseRelations(relationPlan, 'A').keys()]).toEqual(['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']);
  expect(courseRelations(relationPlan, 'Z').size).toBe(0);
});

it('en un ramo intermedio incluye también lo que viene antes, con su distancia', () => {
  const relations = courseRelations(relationPlan, 'D');
  expect([...relations.keys()]).toEqual(['E', 'F', 'G', 'H', 'I', 'J', 'K', 'B', 'C', 'A']);
  expect(relations.get('B')).toEqual({ depth: 1, via: 'D', direction: 'before' });
  expect(relations.get('A')).toEqual({ depth: 2, via: 'B', direction: 'before' });
  expect(relations.get('E')?.direction).toBe('after');
  // Una cadena aparte no se mezcla.
  expect(relations.has('P2')).toBe(false);
  expect([...courseRelations(relationPlan, 'K').keys()]).toEqual(['J', 'I', 'H', 'G', 'F', 'E', 'D', 'B', 'C', 'A']);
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

import type { AcademicPlan, Prerequisite } from '@cenit/contracts/academic';

// Recorre relaciones publicadas; no evalúa reglas ni habilitación académica.
export function courseRelations(plan: AcademicPlan, origin: string) {
  const codes = new Set(plan.courses.map(course => course.code));
  const outgoing = new Map<string, string[]>();
  for (const edge of plan.prerequisiteEdges) {
    if (!codes.has(edge.fromCode) || !codes.has(edge.toCode)) continue;
    const targets = outgoing.get(edge.fromCode);
    if (targets) targets.push(edge.toCode); else outgoing.set(edge.fromCode, [edge.toCode]);
  }
  const relations = new Map<string, { depth: number; via: string }>();
  const visited = new Set([origin]);
  const queue = [{ code: origin, depth: 0 }];
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!;
    for (const code of outgoing.get(current.code) ?? []) {
      if (visited.has(code)) continue;
      visited.add(code);
      relations.set(code, { depth: current.depth + 1, via: current.code });
      queue.push({ code, depth: current.depth + 1 });
    }
  }
  return relations;
}

function ruleCodes(rule: Prerequisite): string[] {
  if (rule.kind === 'course') return [rule.code];
  if (rule.kind === 'allOf' || rule.kind === 'anyOf') return rule.rules.flatMap(ruleCodes);
  return [];
}

// Vecinos a un paso: lo que exige la regla registrada y lo que dibujan las relaciones publicadas.
// `unconfirmed` separa las referencias de entrada que ninguna regla respalda.
export function courseNeighbors(plan: AcademicPlan, origin: string) {
  const codes = new Set(plan.courses.map(course => course.code));
  const known = (list: string[]) => [...new Set(list)].filter(code => code !== origin && codes.has(code));
  const rule = plan.courses.find(course => course.code === origin)?.prerequisites;
  const required = known(rule ? ruleCodes(rule) : []);
  const before = known([...required, ...plan.prerequisiteEdges.filter(edge => edge.toCode === origin).map(edge => edge.fromCode)]);
  const after = known([
    ...plan.prerequisiteEdges.filter(edge => edge.fromCode === origin).map(edge => edge.toCode),
    ...plan.courses.filter(course => ruleCodes(course.prerequisites).includes(origin)).map(course => course.code),
  ]);
  return { before, after, unconfirmed: before.filter(code => !required.includes(code)) };
}

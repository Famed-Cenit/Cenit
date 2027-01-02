import { Value } from '@sinclair/typebox/value';
import { PlanSchema, type AcademicPlan, type Prerequisite } from '@cenit/contracts/academic';

export function canonicalJson(input: unknown): string {
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, normalize(child)]));
    return value;
  };
  return JSON.stringify(normalize(input));
}

/** Acota la estructura sin recursión: va antes de cualquier validación recursiva, también con datos mal formados. */
export function checkStructure(input: unknown) {
  const stack: { value: unknown; depth: number }[] = [{ value: input, depth: 0 }];
  let nodes = 0;
  while (stack.length) {
    const { value, depth } = stack.pop()!;
    if (++nodes > 100000 || depth > 32) throw new Error('La malla es demasiado grande o tiene requisitos con demasiados grupos anidados. Simplifícalos y vuelve a guardar.');
    if (value && typeof value === 'object') {
      for (const child of Object.values(value)) stack.push({ value: child, depth: depth + 1 });
    }
  }
}

// Los nombres de Argos vienen en mayúsculas; en los mensajes se leen como texto normal y conservan los números romanos.
const shown = (name: string) => `«${name === name.toUpperCase() ? name.toLowerCase().replace(/(?<!\p{L})[ivx]+(?!\p{L})/gu, word => word.toUpperCase()).replace(/\p{L}/u, letter => letter.toUpperCase()) : name}»`;
function circleMessage(names: string[]) {
  if (names.length === 2) return `${names[0]} y ${names[1]} se piden entre sí. Quita uno de esos requisitos.`;
  const path = names.length > 6 ? [...names.slice(0, 4), '…', names.at(-1)!] : names;
  return `Hay ramos que se piden en círculo: ${[...path, names[0]].join(' → ')}. Quita uno de esos requisitos.`;
}

export function validateCatalog(input: unknown): AcademicPlan {
  checkStructure(input);
  if (!Value.Check(PlanSchema, input)) throw new Error('La malla tiene datos que no son válidos. Revisa los ramos y vuelve a guardar.');
  const plan = input;
  const names = new Map<string, string>();
  const orders = new Map<number, string>();
  const graph = new Map<string, Set<string>>();
  const sources = new Set<string>();
  for (const source of plan.sources) {
    if (sources.has(source.sourceId)) throw new Error('Fuente duplicada.');
    sources.add(source.sourceId);
    if (source.validationStatus !== 'example' && !source.reviewedAt) throw new Error('Falta fecha de revisión.');
    if (source.reviewedAt && new Date(source.reviewedAt).toISOString().slice(0, 10) !== source.reviewedAt) throw new Error('Fecha de revisión inválida.');
  }
  const primary = plan.sources.find(source => source.sourceId === plan.source.sourceId);
  if (!primary || canonicalJson(primary) !== canonicalJson(plan.source)) throw new Error('Fuente principal inconsistente.');
  for (const course of plan.courses) {
    const name = shown(course.name), sameCode = names.get(course.code), sameOrder = orders.get(course.displayOrder);
    if (sameCode) throw new Error(`${sameCode} y ${name} tienen el mismo código (${course.code}). Cambia uno de los dos.`);
    if (sameOrder) throw new Error(`${sameOrder} y ${name} ocupan el mismo lugar en la malla. Cambia el orden de uno de los dos.`);
    if (course.semesterEnd < course.semester) throw new Error(`${name} termina en un semestre anterior al que empieza. Corrige sus semestres.`);
    if (course.credits !== null && Math.abs(course.credits * 100 - Math.round(course.credits * 100)) > 1e-7) throw new Error(`Los créditos de ${name} admiten hasta dos decimales. Corrígelos.`);
    names.set(course.code, name); orders.set(course.displayOrder, name); graph.set(course.code, new Set());
  }
  const add = (from: string, to: string) => {
    if (!names.has(to)) throw new Error(`Hay un requisito para un ramo que no está en la malla (${to}). Quita ese requisito o agrega el ramo.`);
    if (!names.has(from)) throw new Error(`${names.get(to)} pide un ramo que no está en la malla (${from}). Quita ese requisito o agrega el ramo.`);
    if (from === to) throw new Error(`${names.get(to)} se pide a sí mismo. Quita ese requisito.`);
    graph.get(from)!.add(to);
  };
  for (const course of plan.courses) {
    let leaves = 0;
    const walk = (rule: Prerequisite, depth: number): void => {
      if (depth > 10) throw new Error(`Los requisitos de ${names.get(course.code)} tienen demasiados grupos anidados. Simplifícalos.`);
      if (rule.kind === 'allOf' || rule.kind === 'anyOf') rule.rules.forEach(r => walk(r, depth + 1));
      else {
        if (++leaves > 100) throw new Error(`${names.get(course.code)} tiene más de 100 requisitos. Quita algunos.`);
        if (rule.kind === 'course') add(rule.code, course.code);
      }
    };
    walk(course.prerequisites, 1);
  }
  const edges = new Set<string>();
  for (const edge of plan.prerequisiteEdges) {
    const key = JSON.stringify([edge.fromCode, edge.toCode]);
    if (edges.has(key)) throw new Error(`El requisito de ${names.get(edge.fromCode) ?? edge.fromCode} para ${names.get(edge.toCode) ?? edge.toCode} está repetido. Deja sólo uno.`);
    edges.add(key);
    if (!sources.has(edge.sourceId)) throw new Error('Fuente de flecha inexistente.');
    add(edge.fromCode, edge.toCode);
    if (edge.interpretation === 'pending' && plan.courses.find(c => c.code === edge.toCode)!.prerequisites.kind !== 'pending') throw new Error('Una flecha pendiente no puede presentarse como regla resuelta.');
  }
  const active = new Set<string>(); const done = new Set<string>();
  const visit = (code: string): void => {
    if (active.has(code)) throw new Error(circleMessage([...active].slice([...active].indexOf(code)).map(item => names.get(item)!)));
    if (done.has(code)) return;
    active.add(code); graph.get(code)!.forEach(visit); active.delete(code); done.add(code);
  };
  for (const code of names.keys()) visit(code);
  return plan;
}

export type NamedCatalog = { id: string; planId: string; version: string; name: string; label: string | null };
// Las cargadas desde los catálogos del equipo no guardan nombre: es el que muestra `catalogLabel` en la web.
const visibleLabel = ({ version, label }: NamedCatalog) => label ?? (version === 'argos-201810' ? 'Malla antigua · 201810'
  : /^argos-202610(?:-r2)?$/.test(version) ? 'Malla nueva · 202610'
  : version === 'diagrama-r2' ? 'Malla nueva · referencia' : `Malla · ${version}`);
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const visibleName = (item: NamedCatalog) => JSON.stringify([plain(item.name), plain(visibleLabel(item))]);
/** Indica si el cambio deja dos mallas con la misma carrera y el mismo nombre a la vista. Las que ya estaban repetidas no cuentan. */
export function leavesTwins(before: NamedCatalog[], after: NamedCatalog[]): boolean {
  const previous = new Map(before.map(item => [item.id, visibleName(item)])), groups = new Map<string, NamedCatalog[]>();
  for (const item of after) groups.set(visibleName(item), [...groups.get(visibleName(item)) ?? [], item]);
  return [...groups.values()].some(group => group.length > 1 && (group.some(item => !previous.has(item.id)) || new Set(group.map(item => previous.get(item.id))).size > 1));
}

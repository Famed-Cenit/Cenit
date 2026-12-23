import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { Pool } from 'pg';
import { PrerequisiteSchema, type AcademicPlan, type Prerequisite } from '@cenit/contracts/academic';
import { AcademicRepository } from '../../apps/api/src/modules/academico/repositories/academic.js';
import { validateCatalog } from '../../apps/api/src/modules/academico/services/catalog.js';
import { loadCatalog } from '../seeds/load-academic.js';

const hash=Type.String({pattern:'^[0-9a-f]{64}$'});
const ReportSchema=Type.Object({sourceHash:hash,referenceHash:hash,catalog:Type.Literal('202610'),
  courses:Type.Array(Type.Object({code:Type.String(),name:Type.String(),
    status:Type.Union([Type.Literal('matched'),Type.Literal('different'),Type.Literal('unmatched')]),rule:Type.Optional(PrerequisiteSchema),
  }),{minItems:52,maxItems:52}),counts:Type.Object({matched:Type.Literal(42),different:Type.Literal(6),unmatched:Type.Literal(4)}),
});
type Report=Static<typeof ReportSchema>;
export function reviewedArgosCatalog(original:AcademicPlan,input:unknown,reviewedAt:string):AcademicPlan {
  if(!Value.Check(ReportSchema,input))throw Error('Cotejo inválido.');
  const report:Report=input;
  if(original.version!==`argos-${report.catalog}` || original.source.sha256!==report.sourceHash || !/^\d{4}-\d{2}-\d{2}$/.test(reviewedAt))throw Error('Fuentes de revisión incompatibles.');
  const outcomes=new Map(report.courses.map(c=>[c.code,c]));
  if(outcomes.size!==52 || ['matched','different','unmatched'].some(status=>report.courses.filter(c=>c.status===status).length!==report.counts[status as keyof Report['counts']]))throw Error('Totales de cotejo inconsistentes.');
  const codes=new Map(original.courses.map(c=>[c.officialCode,c.code]));
  if(codes.size!==52 || original.courses.some(c=>!c.officialCode || outcomes.get(c.officialCode)?.name!==c.name))throw Error('Cambió el catálogo de origen.');
  function translate(rule:Prerequisite):Prerequisite {
    if(rule.kind==='none')return rule;
    if(rule.kind==='course') {
      const code=codes.get(rule.code);if(!code)throw Error('Referencia fuera del catálogo.');return {kind:'course',code};
    }
    if(rule.kind==='allOf'||rule.kind==='anyOf')return {...rule,rules:rule.rules.map(translate)};
    throw Error('No se puede confirmar una regla no resuelta.');
  }
  const plan=structuredClone(original);plan.version=`argos-${report.catalog}-r2`;
  const reference={sourceId:'diagrama-r2-cotejo',title:'Catálogo diagrama-r2 cotejado con el respaldo',reference:'catalogs/academic/nutricion-diagrama-r2.json',sha256:report.referenceHash,reviewedAt,validationStatus:'teamReviewed' as const};
  plan.sources.push(reference);
  for(const course of plan.courses) {
    const outcome=outcomes.get(course.officialCode!)!;
    course.prerequisites=outcome.status==='matched' ? translate(outcome.rule!) : {kind:'pending',description:outcome.status==='different'
      ? 'El respaldo y la malla presentan diferencias. Pendiente de consulta al jefe de carrera.'
      : 'La correspondencia de nombres con la malla está pendiente de consulta al jefe de carrera.'};
  }
  const confirmed=new Set(plan.courses.filter(c=>c.prerequisites.kind!=='pending').map(c=>c.code));
  for(const edge of plan.prerequisiteEdges)if(confirmed.has(edge.toCode)) {
    edge.interpretation='confirmed';edge.note='Coincide con la regla previamente revisada en diagrama-r2 y con el respaldo. Cotejo autorizado por el equipo.';
  }
  return validateCatalog(plan);
}

export async function applyArgosReview(pool:Pool,input:unknown,reviewedAt:string) {
  const target=(await pool.query<{name:string}>('SELECT current_database() AS name')).rows[0]!.name;
  if(!/^cenit_academic_pilot(?:_[a-z0-9]+)*$/.test(target))throw Error('La revisión se aplica sólo a una base piloto separada.');
  if(!Value.Check(ReportSchema,input))throw Error('Cotejo inválido.');
  const original=await new AcademicRepository(pool).plan('nutricion-dietetica',`argos-${input.catalog}`);
  if(!original)throw Error('Falta el catálogo de origen.');
  const plan=reviewedArgosCatalog(original,input,reviewedAt);
  // Publish a new immutable version; the source catalog and import batch stay intact.
  await loadCatalog(pool,plan,true);
  const db=await pool.connect();
  try {
    await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(1128615497,4)');
    const versions=(await db.query<{id:string;version:string}>('SELECT id,version FROM cenit.academic_versions WHERE plan_id=$1 AND version=ANY($2::text[])',[plan.planId,[original.version,plan.version]])).rows;
    const next=versions.find(v=>v.version===plan.version)!.id, previous=versions.find(v=>v.version===original.version)!.id;
    const enrollments=(await db.query<{id:string;version_id:string}>(`SELECT e.id,e.version_id FROM cenit.academic_enrollments e
      JOIN cenit.academic_import_students i ON i.enrollment_id=e.id JOIN cenit.academic_import_batches b ON b.id=i.batch_id
      WHERE b.source_hash=$1 AND b.source_catalog=$2 ORDER BY e.id FOR UPDATE OF e`,[input.sourceHash,input.catalog])).rows;
    if(!enrollments.length || enrollments.some(e=>e.version_id!==previous && e.version_id!==next))throw Error('Matrículas fuera del alcance revisado.');
    let updated=0,attempts=0;
    for(const enrollment of enrollments) {
      if(enrollment.version_id===next)continue;
      // Immediate FK constraints require temporarily removing the attempts inside
      // this transaction. IDs, grades and ordering are restored before COMMIT.
      const rows=(await db.query<{id:string;course_code:string;attempt_number:number;status:string;grade:string|null}>('DELETE FROM cenit.academic_attempts WHERE enrollment_id=$1 RETURNING id,course_code,attempt_number,status,grade',[enrollment.id])).rows;
      await db.query('UPDATE cenit.academic_enrollments SET version_id=$1 WHERE id=$2',[next,enrollment.id]);
      for(const row of rows)await db.query('INSERT INTO cenit.academic_attempts(id,enrollment_id,version_id,course_code,attempt_number,status,grade) VALUES($1,$2,$3,$4,$5,$6,$7)',[row.id,enrollment.id,next,row.course_code,row.attempt_number,row.status,row.grade]);
      attempts+=rows.length;updated++;
    }
    await db.query('COMMIT');return {version:plan.version,studentsUpdated:updated,attemptsPreserved:attempts,...input.counts};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

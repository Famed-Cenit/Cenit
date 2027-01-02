import { createHash, randomUUID } from 'node:crypto';
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { Pool, PoolClient } from 'pg';
import { AccountEmailSchema } from '@cenit/contracts/auth';
import { AttemptSchema, PlanSchema, formatRutInput, isValidRut } from '@cenit/contracts/academic';
import { loadCatalog } from '../seeds/load-academic.js';
import { normalizeRutSearch } from '../../apps/api/src/modules/academico/services/progress.js';
import { USER_MANAGEMENT_LOCK } from '../../apps/api/src/modules/acceso/repositories/users.js';
import { ArgosOptionsReportSchema, reviewArgosOptions } from './argos-options.js';

const strict = { additionalProperties: false };
const sourceId = Type.String({ pattern: '^[0-9a-f]{24}$' });
const record = Type.Object({ sourceId, sourceCourse: Type.String({ minLength: 1, maxLength: 50 }),
  period: Type.String({ pattern: '^[0-9]{6}$' }), sourceStatus: Type.Union([Type.Literal('APROBADO'),Type.Literal('REPROBADO'),Type.Literal('INSCRITO')]),
  status: Type.Union([Type.Literal('passed'),Type.Literal('failed'),Type.Literal('inProgress')]),
  grade: Type.Union([Type.String({ pattern: '^-?[0-9]{1,6}(?:\\.[0-9])?$' }),Type.Null()]), excluded: Type.Boolean(),
  disposition: Type.Union(['included','excluded','unmapped','conflict','duplicate'].map(value=>Type.Literal(value))),
},strict);
const student = Type.Object({ sourceId, rut: Type.String({ minLength: 1,maxLength: 30 }),
  name: Type.String({ minLength: 1,maxLength: 200 }), email: AccountEmailSchema,
  records: Type.Array(record,{maxItems:10000}), attempts: Type.Array(Type.Object({code:Type.String({minLength:1,maxLength:50}),attempt:AttemptSchema},strict),{maxItems:10000}),
},strict);
const summary = Type.Object({students:Type.Integer({minimum:1}),courses:Type.Integer({minimum:1}),records:Type.Integer({minimum:0}),projectedAttempts:Type.Integer({minimum:0}),
  dispositions:Type.Record(Type.String(),Type.Integer({minimum:0})),
  skippedMissingEmail:Type.Optional(Type.Integer({minimum:1})),},strict);
export const ArgosImportSchema = Type.Object({format:Type.Literal(1),sourceHash:Type.String({pattern:'^[0-9a-f]{64}$'}),
  sourceCatalog:Type.String({pattern:'^[0-9]{6}$'}),sourceCareer:Type.String({minLength:1,maxLength:80}),plan:PlanSchema,
  students:Type.Array(student,{minItems:1,maxItems:10000}),summary,
},strict);
export type ArgosImport = Static<typeof ArgosImportSchema>;

export async function loadArgosWithElectives(pool:Pool,input:unknown,electiveInput:unknown,expectedDatabase:string,target:'pilot'|'staging'='pilot'){
  if(!Value.Check(ArgosImportSchema,input)||!Value.Check(ArgosOptionsReportSchema,electiveInput)||
    input.sourceHash!==electiveInput.sourceHash||input.sourceCatalog!==electiveInput.catalog)throw new Error('La extracción y los electivos no corresponden al mismo respaldo y catálogo.');
  const imported=await loadArgosPilot(pool,input,expectedDatabase,target);
  const electives=await reviewArgosOptions(pool,electiveInput,expectedDatabase,true,target);
  return {...imported,electives};
}

/** Un estudiante pudo ingresar antes de la carga: su cuenta se completa sólo si coincide el correo autorizado exacto,
 *  es de estudiante y no tiene perfil académico. Cualquier otra coincidencia revierte la carga. */
async function studentAccount(db:PoolClient,s:ArgosImport['students'][number]):Promise<string>{
  const conflict=new Error('Una identidad ya existe en el destino. La carga completa se revirtió.');
  if((await db.query('SELECT 1 FROM cenit.academic_students WHERE rut_search=$1',[normalizeRutSearch(s.rut)])).rowCount) throw conflict;
  const existing=(await db.query<{id:string;completable:boolean}>(`SELECT a.id,(a.email=$1 AND w.email=$1 AND a.role='estudiante'
      AND NOT EXISTS (SELECT 1 FROM cenit.academic_students st WHERE st.account_id=a.id)) IS TRUE AS completable
    FROM cenit.accounts a LEFT JOIN cenit.google_authorizations w ON w.account_id=a.id WHERE a.email=$1 OR w.email=$1`,[s.email])).rows;
  if(existing.length===1 && existing[0]!.completable) return existing[0]!.id;
  if(existing.length) throw conflict;
  const id=randomUUID();
  await db.query("INSERT INTO cenit.accounts(id,email,name,role,password_hash) VALUES($1,$2,$3,'estudiante',NULL)",[id,s.email,s.name]);
  await db.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)',[id,s.email]);
  return id;
}

export async function loadArgosPilot(pool:Pool, input:unknown, expectedDatabase:string,target:'pilot'|'staging'='pilot') {
  if (!Value.Check(ArgosImportSchema,input)) throw new Error('Formato privado de importación inválido.');
  const data=input;
  if (target==='pilot' ? !/^cenit_academic_pilot(?:_[a-z0-9]+)*$/.test(expectedDatabase) : target!=='staging'||expectedDatabase!=='cenit_demo') throw new Error('Usa una base piloto académica explícita o la operación específica de staging.');
  const database=(await pool.query<{name:string}>('SELECT current_database() AS name')).rows[0]!.name;
  if(database!==expectedDatabase) throw new Error('La conexión no corresponde a la base piloto esperada.');
  if(data.plan.planId!=='nutricion-dietetica' || data.plan.version!==`argos-${data.sourceCatalog}` || data.plan.source.sha256!==data.sourceHash || data.plan.isExample) throw new Error('El catálogo no corresponde al alcance académico aprobado.');
  const emails=new Set<string>(),ruts=new Set<string>(),sourceIds=new Set<string>();
  const courseCodes=new Set(data.plan.courses.map(c=>c.code));
  let rows=0,attempts=0;
  for(const s of data.students) {
    if(!isValidRut(s.rut) || formatRutInput(s.rut)!==s.rut || !s.name.trim() || !/^[^\s@]+@alumnos\.ucn\.cl$/.test(s.email) || s.email!==s.email.toLowerCase()) throw new Error('Identidad institucional no válida.');
    if(emails.has(s.email) || ruts.has(normalizeRutSearch(s.rut))) throw new Error('Identidades repetidas en la selección.');
    emails.add(s.email);ruts.add(normalizeRutSearch(s.rut));
    for(const r of s.records) {
      if(sourceIds.has(r.sourceId)) throw new Error('Evidencia académica duplicada.');
      sourceIds.add(r.sourceId);
      if(r.excluded && r.disposition!=='excluded') throw new Error('No se puede proyectar evidencia excluida.');
      rows++;
    }
    if(s.records.filter(r=>r.disposition==='included').length!==s.attempts.length) throw new Error('La proyección no coincide con su evidencia.');
    for(const a of s.attempts) {if(!courseCodes.has(a.code))throw new Error('Intento fuera del catálogo seleccionado.');attempts++;}
  }
  if(data.summary.students!==data.students.length || data.summary.records!==rows || data.summary.projectedAttempts!==attempts || data.summary.courses!==courseCodes.size) throw new Error('Totales de importación inconsistentes.');
  // Prepare the version using the existing catalog validator. It never changes an existing version.
  await loadCatalog(pool,data.plan,true);
  const payloadHash=createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock($1)',[USER_MANAGEMENT_LOCK]);
    await db.query('SELECT pg_advisory_xact_lock(1128615497, 4)');
    const existing=(await db.query<{id:string;payload_hash:string}>('SELECT id,payload_hash FROM cenit.academic_import_batches WHERE source_hash=$1 AND source_career=$2 AND source_catalog=$3 FOR UPDATE',[data.sourceHash,data.sourceCareer,data.sourceCatalog])).rows[0];
    if(existing) {
      if(existing.payload_hash!==payloadHash)throw new Error('La fuente ya se cargó con otra transformación. No se sobrescribió.');
      await db.query('COMMIT');return {status:'unchanged',...data.summary};
    }
    const batchId=randomUUID();
    await db.query('INSERT INTO cenit.academic_import_batches(id,source_hash,payload_hash,source_catalog,source_career,student_count) VALUES($1,$2,$3,$4,$5,$6)',[batchId,data.sourceHash,payloadHash,data.sourceCatalog,data.sourceCareer,data.students.length]);
    const versionId=(await db.query<{id:string}>("SELECT id FROM cenit.academic_versions WHERE plan_id=$1 AND version=$2 AND status='published'",[data.plan.planId,data.plan.version])).rows[0]!.id;
    for(const s of data.students) {
      const accountId=await studentAccount(db,s),studentId=randomUUID(),enrollmentId=randomUUID();
      await db.query('INSERT INTO cenit.academic_students(id,account_id,name,rut,rut_search) VALUES($1,$2,$3,$4,$5)',[studentId,accountId,s.name,s.rut,normalizeRutSearch(s.rut)]);
      await db.query('INSERT INTO cenit.academic_enrollments(id,student_id,version_id) VALUES($1,$2,$3)',[enrollmentId,studentId,versionId]);
      await db.query('INSERT INTO cenit.academic_import_students(student_id,enrollment_id,batch_id) VALUES($1,$2,$3)',[studentId,enrollmentId,batchId]);
      for(const a of s.attempts) await db.query('INSERT INTO cenit.academic_attempts(id,enrollment_id,version_id,course_code,attempt_number,status,grade) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),enrollmentId,versionId,a.code,a.attempt.attemptNumber,a.attempt.status,a.attempt.grade?.replace(',','.')??null]);
      for(const r of s.records) await db.query('INSERT INTO cenit.academic_import_records(id,batch_id,student_id,source_id,source_course,period,source_status,grade,excluded,disposition) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[randomUUID(),batchId,studentId,r.sourceId,r.sourceCourse,r.period,r.sourceStatus,r.grade,r.excluded,r.disposition]);
    }
    await db.query('COMMIT');return {status:'loaded',...data.summary};
  } catch(error) {await db.query('ROLLBACK');throw error;} finally {db.release();}
}

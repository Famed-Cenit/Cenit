import { beforeAll, afterAll, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createTestPool, closeTestPool } from './support/postgres.js';
import { loadArgosPilot, type ArgosImport } from '../../db/import/argos.js';
import { AcademicRepository } from '../../apps/api/src/modules/academic/repositories/academic.js';
import { readCatalog } from '../../db/seeds/load-academic.js';
import { Value } from '@sinclair/typebox/value';
import { ProgressResponseSchema } from '@cenit/contracts/academic';
import { applyArgosReview, reviewedArgosCatalog } from '../../db/import/argos-review.js';
import { reviewArgosOptions } from '../../db/import/argos-options.js';
import { loadCatalog } from '../../db/seeds/load-academic.js';

const suffix=randomBytes(6).toString('hex');
const database=`cenit_academic_pilot_test_${suffix}`;
// La misma conexión de pruebas que las demás integraciones: archivo indicado, la de CI o la local.
const adminUrl=(()=>{
  if(process.env.ACADEMIC_TEST_ADMIN_URL_FILE) return readFileSync(process.env.ACADEMIC_TEST_ADMIN_URL_FILE,'utf8').trim();
  if(process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const local=new URL('postgres://cenit_admin@127.0.0.1:55432/postgres');
  local.password=readFileSync('.local/secrets/postgres-password','utf8').trim(); return local.href;
})();
const url=new URL(adminUrl);
const admin=createTestPool({connectionString:url.href});
const target=new URL(url); target.pathname=`/${database}`;
const pool=createTestPool({connectionString:target.href});
const plan=readCatalog('catalogs/academic/nutricion-diagrama-r2.json');
plan.version='argos-202610';plan.isExample=false;plan.source.reference=null;plan.source.sha256='a'.repeat(64);plan.sources=[plan.source];
plan.prerequisiteEdges=[];
plan.courses.forEach((course,index)=>{course.officialCode=`FICT-${String(index+1).padStart(2,'0')}`;});
const payload:ArgosImport={format:1,sourceHash:'a'.repeat(64),sourceCatalog:'202610',sourceCareer:'fictional',plan,
  students:[{sourceId:'1'.repeat(24),rut:'20.123.456-5',name:'Estudiante Ficticio',email:'piloto.ficticio@alumnos.ucn.cl',
    records:[{sourceId:'2'.repeat(24),sourceCourse:'FICT-01',period:'202610',sourceStatus:'APROBADO',status:'passed',grade:'5.2',excluded:false,disposition:'included'},
      {sourceId:'3'.repeat(24),sourceCourse:'ANTIGUA',period:'202510',sourceStatus:'REPROBADO',status:'failed',grade:'3.0',excluded:true,disposition:'excluded'},
      {sourceId:'4'.repeat(24),sourceCourse:'SIN-MAPA',period:'202610',sourceStatus:'INSCRITO',status:'inProgress',grade:null,excluded:false,disposition:'unmapped'}],
    attempts:[{code:plan.courses[0]!.code,attempt:{attemptNumber:1,status:'passed',grade:'5,2'}}]}],
  summary:{students:1,courses:52,records:3,projectedAttempts:1,dispositions:{included:1,excluded:1,unmapped:1}}};

beforeAll(async()=>{
  await admin.query(`CREATE DATABASE ${database}`);
  await pool.query('CREATE SCHEMA cenit');
  const folder=resolve('tmp/argos-tests',suffix);mkdirSync(folder,{recursive:true});
  const file=resolve(folder,'migration-url');writeFileSync(file,target.href,{mode:0o600});
  try{execFileSync(process.execPath,['deploy/migrate.cjs'],{env:{...process.env,DATABASE_URL_FILE:file},stdio:'pipe'});}
  finally{unlinkSync(file);}
});
afterAll(async()=>{
  await closeTestPool(pool);
  // Only the uniquely generated disposable test database is removed.
  await admin.query(`DROP DATABASE IF EXISTS ${database}`);await closeTestPool(admin);
});

it('refuses the demo destination before writing',async()=>{
  await expect(loadArgosPilot(pool,payload,'cenit_demo')).rejects.toThrow('piloto');
  expect((await pool.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(0);
});
it('imports once, preserves evidence and marks absent history unknown',async()=>{
  expect((await loadArgosPilot(pool,payload,database)).status).toBe('loaded');
  const account=(await pool.query('SELECT id,role,password_hash FROM cenit.accounts')).rows[0];
  expect(account.role).toBe('estudiante');expect(account.password_hash).toBeNull();
  expect((await pool.query('SELECT count(*)::int n FROM cenit.google_authorizations')).rows[0].n).toBe(1);
  const repository=new AcademicRepository(pool);
  const studentId=await repository.ownStudentId(account.id);
  const progress=await repository.progress(studentId!);
  expect(Value.Check(ProgressResponseSchema,progress)).toBe(true);
  expect(progress!.data.origin).toBe('imported');
  expect(progress!.data.importSummary).toMatchObject({totalRows:3,projectedAttempts:1,excludedRows:1,unmappedRows:1});
  expect(progress!.data.courses.filter(c=>c.status==='unknown')).toHaveLength(51);
  expect(progress!.data.courses[0]!.attempts[0]!.grade).toBe('5,2');
  expect((await loadArgosPilot(pool,payload,database)).status).toBe('unchanged');
  expect((await pool.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(1);
});
it('rejects changed transformation and rolls back a whole conflicting batch',async()=>{
  const changed=structuredClone(payload);changed.students[0]!.name='Otro nombre ficticio';
  await expect(loadArgosPilot(pool,changed,database)).rejects.toThrow('transformación');
  const next=structuredClone(payload);next.sourceHash='b'.repeat(64);next.plan.version='argos-202620';next.sourceCatalog='202620';next.plan.source.sha256=next.sourceHash;next.plan.sources=[next.plan.source];
  const fresh=structuredClone(next.students[0]!);fresh.rut='21.123.456-3';fresh.email='otro.ficticio@alumnos.ucn.cl';
  fresh.sourceId='5'.repeat(24);fresh.records.forEach((r,i)=>{r.sourceId=String(i+6).repeat(24);});
  next.students.unshift(fresh);next.summary={students:2,courses:52,records:6,projectedAttempts:2,dispositions:{included:2,excluded:2,unmapped:2}};
  await expect(loadArgosPilot(pool,next,database)).rejects.toThrow('identidad');
  expect((await pool.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(1);
  expect((await pool.query('SELECT count(*)::int n FROM cenit.academic_import_batches')).rows[0].n).toBe(1);
});

it('publishes reviewed rules without changing grades; a failure rolls back the enrollment and attempts',async()=>{
  const report={sourceHash:payload.sourceHash,referenceHash:'c'.repeat(64),catalog:'202610',
    counts:{matched:42,different:6,unmatched:4},courses:plan.courses.map((course,index)=>({code:course.officialCode!,name:course.name,
      status:index<42?'matched':index<48?'different':'unmatched',...(index<42?{rule:{kind:'none'}}:{})}))};
  const reviewed=reviewedArgosCatalog(plan,report,'2026-11-29');
  expect(reviewed.courses.filter(c=>c.prerequisites.kind==='none')).toHaveLength(42);
  expect(reviewed.courses.filter(c=>c.prerequisites.kind==='pending')).toHaveLength(10);
  await loadCatalog(pool,reviewed,true);
  const nextId=(await pool.query('SELECT id FROM cenit.academic_versions WHERE version=$1',[reviewed.version])).rows[0].id;
  const attemptSnapshot=async()=> (await pool.query('SELECT id,enrollment_id,course_code,attempt_number,status,grade FROM cenit.academic_attempts ORDER BY id')).rows;
  const before=await attemptSnapshot();
  await pool.query(`ALTER TABLE cenit.academic_attempts ADD CONSTRAINT block_review_test CHECK(version_id <> '${nextId}') NOT VALID`);
  try{await expect(applyArgosReview(pool,report,'2026-11-29')).rejects.toThrow();}
  finally{await pool.query('ALTER TABLE cenit.academic_attempts DROP CONSTRAINT block_review_test');}
  expect(await attemptSnapshot()).toEqual(before);
  expect((await pool.query('SELECT v.version FROM cenit.academic_enrollments e JOIN cenit.academic_versions v ON v.id=e.version_id')).rows[0].version).toBe('argos-202610');
  expect(await applyArgosReview(pool,report,'2026-11-29')).toMatchObject({studentsUpdated:1,attemptsPreserved:1});
  expect(await attemptSnapshot()).toEqual(before);
  expect((await applyArgosReview(pool,report,'2026-11-29')).studentsUpdated).toBe(0);
  expect((await pool.query('SELECT v.version FROM cenit.academic_enrollments e JOIN cenit.academic_versions v ON v.id=e.version_id')).rows[0].version).toBe('argos-202610-r2');
});

it('adds only confirmed electives in free slots and safely repeats the review', async () => {
  const report = {
    sourceHash: payload.sourceHash,
    catalog: '202610',
    matches: [{
      sourceId: '4'.repeat(24), sourceCourse: 'SIN-MAPA', period: '202610',
      sourceStatus: 'INSCRITO', grade: null, optionCourse: 'FICT-02',
    }],
  };
  const [match] = report.matches;
  const { rows: [account] } = await pool.query('SELECT id FROM cenit.accounts');
  const repository = new AcademicRepository(pool);
  const studentId = (await repository.ownStudentId(account.id))!;
  const progress = async () => (await repository.progress(studentId))!.data;

  const occupied = { ...report, matches: [{ ...match, optionCourse: 'FICT-01' }] };
  expect(await reviewArgosOptions(pool, occupied, database, true)).toMatchObject({ added: 0, blocked: 1 });
  const excluded = { ...report, matches: [{
    ...match, sourceId: '3'.repeat(24), sourceCourse: 'ANTIGUA', period: '202510', sourceStatus: 'REPROBADO', grade: '3.0',
  }] };
  await expect(reviewArgosOptions(pool, excluded, database, true)).rejects.toThrow('no coincide');

  expect(await reviewArgosOptions(pool, report, database)).toMatchObject({ status: 'preview', added: 1, blocked: 0 });
  expect((await progress()).importSummary).toMatchObject({ projectedAttempts: 1, unmappedRows: 1, excludedRows: 1 });

  expect(await reviewArgosOptions(pool, report, database, true)).toMatchObject({ status: 'applied', added: 1 });
  expect(await reviewArgosOptions(pool, report, database, true)).toMatchObject({ status: 'unchanged', added: 0, alreadyApplied: 1 });
  const updated = await progress();
  expect(updated.importSummary).toMatchObject({ projectedAttempts: 2, unmappedRows: 0, excludedRows: 1 });
  expect(updated.courses[0]!.attempts[0]).toMatchObject({ status: 'passed', grade: '5,2' });
  expect(updated.courses[1]!.attempts[0]).toMatchObject({ status: 'inProgress', grade: null });
  const { rows } = await pool.query('SELECT source_course, option_course FROM cenit.academic_import_records WHERE option_course IS NOT NULL');
  expect(rows).toEqual([{ source_course: 'SIN-MAPA', option_course: 'FICT-02' }]);
});

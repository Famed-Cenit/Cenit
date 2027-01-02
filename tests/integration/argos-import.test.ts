import { beforeAll, afterAll, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createTestPool, closeTestPool } from './support/postgres.js';
import { loadArgosPilot, loadArgosWithElectives, type ArgosImport } from '../../db/import/argos.js';
import { AcademicRepository } from '../../apps/api/src/modules/academico/repositories/academic.js';
import { readCatalog } from '../../db/seeds/load-academic.js';
import { Value } from '@sinclair/typebox/value';
import { ProgressResponseSchema,formatRutInput } from '@cenit/contracts/academic';
import { previewNutritionStaging,applyNutritionStaging,stagingImportTarget } from '../../db/import/argos-staging.js';
import { applyArgosReview, reviewedArgosCatalog } from '../../db/import/argos-review.js';
import { reviewArgosOptions } from '../../db/import/argos-options.js';
import { loadCatalog } from '../../db/seeds/load-academic.js';
import { AuthRepository } from '../../apps/api/src/modules/acceso/repositories/auth.js';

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

it.skipIf(!process.env.ACADEMIC_TEST_ADMIN_URL_FILE&&!process.env.DATABASE_URL)('staging previews both cohorts without writes, requires confirmation and repeats safely',async()=>{
  stagingImportTarget({CENIT_ENV:'staging'},new URL('postgres://cenit_migrator@db/cenit_demo'));
  expect(()=>stagingImportTarget({CENIT_ENV:'production'},new URL('postgres://cenit_migrator@db/cenit_demo'))).toThrow();
  expect(()=>stagingImportTarget({CENIT_ENV:'staging'},new URL('postgres://cenit_migrator@production/cenit_demo'))).toThrow();
  const exists=await admin.query("SELECT 1 FROM pg_database WHERE datname='cenit_demo'");
  if(exists.rowCount)throw new Error('La base ficticia de staging ya existe: no reutilizar ni eliminar.');
  await admin.query('CREATE DATABASE cenit_demo');
  const stagingUrl=new URL(adminUrl);stagingUrl.pathname='/cenit_demo';
  const staging=createTestPool({connectionString:stagingUrl.href});
  try{
    await staging.query('CREATE SCHEMA cenit');
    const file=resolve('tmp/argos-tests',suffix,'staging-url');writeFileSync(file,stagingUrl.href,{mode:0o600});
    try{execFileSync(process.execPath,['deploy/migrate.cjs'],{env:{...process.env,DATABASE_URL_FILE:file},stdio:'pipe'});}finally{unlinkSync(file);}
    const datasets=[['202610',56,52],['201810',108,75]].map(([catalog,count,matched],group)=>{
      const data=structuredClone(payload);data.sourceCatalog=String(catalog);data.sourceHash='748dcf96ee1c806a3dea2ed9c216c70eb7adab39c4545eccf5a102b099814e5b';
      data.plan.version=`argos-${catalog}`;data.plan.source.sha256=data.sourceHash;data.plan.sources=[data.plan.source];
      if(catalog==='201810')for(let i=53;i<=55;i++)data.plan.courses.push({...structuredClone(data.plan.courses[0]!),code:`OLD-${i}`,officialCode:`OLD-${i}`,name:`Asignatura ficticia ${i}`,displayOrder:i,prerequisites:{kind:'pending',description:'Pendiente'}});
      const students=Array.from({length:Number(count)},(_,index)=>{
        const n=20010000+group*1000+index;let total=0;
        for(const [i,digit] of [...String(n)].reverse().entries())total+=Number(digit)*(2+i%6);
        const dv=11-total%11;const rut=formatRutInput(`${n}${dv===11?'0':dv===10?'K':dv}`);
        const student=structuredClone(payload.students[0]!);student.sourceId=n.toString(16).padStart(24,'0');student.name=`Estudiante ficticio ${n}`;student.email=`staging.ficticio.${n}@alumnos.ucn.cl`;student.rut=rut;
        student.records.forEach((r,i)=>r.sourceId=(n*4+i).toString(16).padStart(24,'0'));
        return student;
      });
      data.students=students;data.summary={students:students.length,courses:data.plan.courses.length,records:students.length*3,projectedAttempts:students.length,dispositions:{included:students.length,excluded:students.length,unmapped:students.length}};
      return {data,electives:{sourceHash:data.sourceHash,catalog:String(catalog),matches:students.slice(0,Number(matched)).map(s=>({sourceId:s.records[2]!.sourceId,sourceCourse:'SIN-MAPA',period:'202610',sourceStatus:'INSCRITO',grade:null,optionCourse:'FICT-02',sourceName:'Electivo ficticio confirmado'}))}};
    });
    const bundle={format:1,datasets};
    const preview=await previewNutritionStaging(staging,bundle);
    expect(preview.catalogs.map(c=>c.students)).toEqual([56,108]);
    expect((await staging.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(0);
    await expect(applyNutritionStaging(staging,bundle,'0'.repeat(64),'a'.repeat(64))).rejects.toThrow('confirmación');
    expect((await staging.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(0);
    expect(await applyNutritionStaging(staging,bundle,preview.confirmation,'a'.repeat(64))).toMatchObject({status:'completed',catalogs:[{electives:{added:52}},{electives:{added:75}}]});
    expect((await staging.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(164);
    expect((await staging.query('SELECT count(*)::int n FROM cenit.academic_import_records WHERE source_course_name IS NOT NULL')).rows[0].n).toBe(127);
    expect(await applyNutritionStaging(staging,bundle,preview.confirmation,'a'.repeat(64))).toMatchObject({catalogs:[{status:'unchanged',electives:{added:0}},{status:'unchanged',electives:{added:0}}]});
    await expect(loadArgosPilot(staging,datasets[0]!.data,'cenit_demo')).rejects.toThrow('piloto');
  }finally{await closeTestPool(staging);await admin.query('DROP DATABASE cenit_demo');}
},60000);
afterAll(async()=>{
  await closeTestPool(pool);
  // Only the uniquely generated disposable test database is removed.
  await admin.query(`DROP DATABASE IF EXISTS ${database}`);await closeTestPool(admin);
});

it('refuses the demo destination before writing',async()=>{
  await expect(loadArgosPilot(pool,payload,'cenit_demo')).rejects.toThrow('piloto');
  expect((await pool.query('SELECT count(*)::int n FROM cenit.accounts')).rows[0].n).toBe(0);
});
it('imports once, preserves evidence and marks absent attempts not taken',async()=>{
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
  expect(progress!.data.otherCourses).toMatchObject([{code:'SIN-MAPA',status:'inProgress',attemptCount:1}]);
  expect(progress!.data.courses.filter(c=>c.status==='notTaken')).toHaveLength(51);
  expect(progress!.data.courses[0]!.attempts[0]!.grade).toBe('5,2');
  await pool.query(`INSERT INTO cenit.academic_import_records(id,batch_id,student_id,source_id,source_course,period,source_status,grade,excluded,disposition)
    SELECT gen_random_uuid(),batch_id,student_id,'ffffffffffffffffffffffff','FICT-01','202710','APROBADO',10,false,'conflict' FROM cenit.academic_import_students WHERE student_id=$1`,[studentId]);
  const conflicted=await repository.progress(studentId!);
  expect(conflicted!.data.courses[0]).toMatchObject({status:'unknown',attemptCount:1});
  await pool.query("DELETE FROM cenit.academic_import_records WHERE source_id='ffffffffffffffffffffffff'");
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

it('completes an account created before the import only when the exact student email matches',async()=>{
  const next=structuredClone(payload);next.sourceHash='d'.repeat(64);next.plan.version='argos-202630';next.sourceCatalog='202630';next.plan.source.sha256=next.sourceHash;next.plan.sources=[next.plan.source];
  const s=next.students[0]!;s.rut='21.123.456-3';s.email='temprano.ficticio@alumnos.ucn.cl';s.name='Temprano Ficticio';s.sourceId='8'.repeat(24);
  s.records.forEach((r,i)=>{r.sourceId=`${i}`.padStart(24,'9');});
  const id='00000000-0000-4000-8000-0000000000cc';
  await pool.query("INSERT INTO cenit.accounts(id,email,name,role) VALUES($1,$2,'Nombre de Google','docente')",[id,s.email]);
  await pool.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)',[id,s.email]);
  try{
    await expect(loadArgosPilot(pool,next,database)).rejects.toThrow('identidad');
    await pool.query("UPDATE cenit.accounts SET role='estudiante' WHERE id=$1",[id]);
    expect((await loadArgosPilot(pool,next,database)).status).toBe('loaded');
    expect((await pool.query('SELECT id,name FROM cenit.accounts WHERE email=$1',[s.email])).rows).toEqual([{id,name:'Nombre de Google'}]);
    expect(await new AcademicRepository(pool).ownStudentId(id)).not.toBeNull();
  }finally{
    // Las pruebas siguientes parten de un único lote.
    const student=(await pool.query('SELECT id FROM cenit.academic_students WHERE account_id=$1',[id])).rows[0]?.id;
    if(student){
      for(const table of ['academic_import_records','academic_import_students'])await pool.query(`DELETE FROM cenit.${table} WHERE student_id=$1`,[student]);
      await pool.query('DELETE FROM cenit.academic_attempts WHERE enrollment_id IN (SELECT id FROM cenit.academic_enrollments WHERE student_id=$1)',[student]);
      await pool.query('DELETE FROM cenit.academic_enrollments WHERE student_id=$1',[student]);await pool.query('DELETE FROM cenit.academic_students WHERE id=$1',[student]);
    }
    await pool.query("DELETE FROM cenit.academic_import_batches WHERE source_catalog='202630'");
    await pool.query('DELETE FROM cenit.google_authorizations WHERE account_id=$1',[id]);await pool.query('DELETE FROM cenit.accounts WHERE id=$1',[id]);
  }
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
  expect((await progress()).courses[1]!.selectedCourse).toBeUndefined();
  const names={...report,matches:report.matches.map(match=>({...match,sourceName:'Electivo ficticio de pensamiento crítico'}))};
  const beforeNames=(await pool.query('SELECT * FROM cenit.academic_attempts ORDER BY id')).rows;
  expect(await reviewArgosOptions(pool,names,database)).toMatchObject({added:0,namesUpdated:1});
  expect((await progress()).courses[1]!.selectedCourse).toBeUndefined();
  expect(await reviewArgosOptions(pool,names,database,true)).toMatchObject({added:0,namesUpdated:1});
  expect(await reviewArgosOptions(pool,names,database,true)).toMatchObject({status:'unchanged',namesUpdated:0});
  expect((await progress()).courses[1]!.selectedCourse).toEqual({code:'SIN-MAPA',name:'Electivo ficticio de pensamiento crítico'});
  expect((await pool.query('SELECT * FROM cenit.academic_attempts ORDER BY id')).rows).toEqual(beforeNames);
  expect((await repository.plan(plan.planId,'argos-202610-r2'))!.courses[1]!.name).toBe(plan.courses[1]!.name);
  const renamed={...names,matches:names.matches.map(match=>({...match,sourceName:'Otra denominación'}))};
  await expect(reviewArgosOptions(pool,renamed,database,true)).rejects.toThrow('nombre de origen cambió');
});

it('retains distinct source periods for a selected elective without duplicating its mapped attempt', async () => {
  const repository=new AcademicRepository(pool);
  const studentId=(await pool.query('SELECT id FROM cenit.academic_students LIMIT 1')).rows[0].id;
  const before=(await repository.progress(studentId))!.data;
  const sourceId='dadadadadadadadadadadada';
  try {
    await pool.query(`INSERT INTO cenit.academic_import_records(id,batch_id,student_id,source_id,source_course,period,source_status,grade,excluded,disposition)
      SELECT gen_random_uuid(),batch_id,student_id,$1,source_course,'202510','REPROBADO',3,false,'unmapped'
      FROM cenit.academic_import_records WHERE source_id=$2`,[sourceId,'4'.repeat(24)]);
    const updated=(await repository.progress(studentId))!.data;
    expect(updated.courses).toEqual(before.courses);
    expect(updated.otherCourses!.find(c=>c.code==='SIN-MAPA')).toMatchObject({attemptCount:2,attempts:[{attemptNumber:1,status:'failed',grade:'3'},{attemptNumber:2,status:'inProgress',grade:null}]});
    await pool.query(`UPDATE cenit.academic_import_records SET period='202610',source_status='INSCRITO',grade=NULL WHERE source_id=$1`,[sourceId]);
    const samePeriod=(await repository.progress(studentId))!.data;
    expect(samePeriod.otherCourses!.find(c=>c.code==='SIN-MAPA')!.attemptCount).toBe(1);
    expect(samePeriod.courses).toEqual(before.courses);
    await pool.query(`UPDATE cenit.academic_import_records SET source_status='REPROBADO',grade=3 WHERE source_id=$1`,[sourceId]);
    const ambiguous=(await repository.progress(studentId))!.data;
    expect(ambiguous.courses[1]).toMatchObject({selectedCourse:{code:'SIN-MAPA'},sourceHistoryPending:true,attemptCount:1,status:'inProgress'});
    expect(ambiguous.otherCourses!.some(c=>c.code==='SIN-MAPA')).toBe(false);
  } finally { await pool.query('DELETE FROM cenit.academic_import_records WHERE source_id=$1',[sourceId]); }
});

it('loads another catalog from the same archive without altering existing students or grants', async () => {
  const legacy = structuredClone(payload);
  legacy.sourceCatalog = '201810'; legacy.plan.version = 'argos-201810';
  legacy.students[0]!.sourceId = '8'.repeat(24);
  legacy.students[0]!.email = 'antiguo.ficticio@alumnos.ucn.cl';
  legacy.students[0]!.rut = '21.123.456-3';
  const before = (await pool.query('SELECT id,email,role FROM cenit.accounts ORDER BY id')).rows;
  const beforeAttempts = (await pool.query('SELECT * FROM cenit.academic_attempts ORDER BY id')).rows;
  const options={sourceHash:legacy.sourceHash,catalog:'201810',matches:[{sourceId:'4'.repeat(24),sourceCourse:'SIN-MAPA',period:'202610',sourceStatus:'INSCRITO',grade:null,optionCourse:'FICT-02',sourceName:'Electivo antiguo ficticio'}]};
  await expect(loadArgosWithElectives(pool,legacy,{...options,sourceHash:'d'.repeat(64)},database)).rejects.toThrow('mismo respaldo');
  expect((await pool.query('SELECT count(*)::int n FROM cenit.academic_import_batches')).rows[0].n).toBe(1);
  // A failed elective stage keeps the confirmed base; rerunning the same command completes it.
  const invalid={...options,matches:options.matches.map(m=>({...m,optionCourse:'SIN-BLOQUE'}))};
  await expect(loadArgosWithElectives(pool,legacy,invalid,database)).rejects.toThrow('no coincide');
  expect(await loadArgosWithElectives(pool,legacy,options,database)).toMatchObject({status:'unchanged',students:1,electives:{added:1}});
  expect(await loadArgosWithElectives(pool,legacy,options,database)).toMatchObject({status:'unchanged',electives:{added:0,alreadyApplied:1}});
  expect((await pool.query('SELECT count(*)::int n FROM cenit.academic_import_batches')).rows[0].n).toBe(2);
  expect((await pool.query('SELECT id,email,role FROM cenit.accounts WHERE id=ANY($1::uuid[]) ORDER BY id',[before.map(a=>a.id)])).rows).toEqual(before);
  expect((await pool.query('SELECT * FROM cenit.academic_attempts WHERE id=ANY($1::uuid[]) ORDER BY id',[beforeAttempts.map(a=>a.id)])).rows).toEqual(beforeAttempts);
  const account = (await pool.query('SELECT id FROM cenit.accounts WHERE email=$1',[legacy.students[0]!.email])).rows[0];
  const repository = new AcademicRepository(pool);
  const progress = await repository.progress((await repository.ownStudentId(account.id))!);
  expect(progress!.data.plan.version).toBe('argos-201810');
  expect(progress!.data.importSummary!.catalog).toBe('201810');
  expect((await pool.query('SELECT email FROM cenit.google_authorizations WHERE account_id=$1',[account.id])).rows[0].email).toBe(legacy.students[0]!.email);
  const auth=new AuthRepository(pool), now=new Date();
  const tokenHash='e'.repeat(64);
  const logged=await auth.loginGoogle({sub:'legacy-fictional-google-sub',email:legacy.students[0]!.email},tokenHash,null,now,new Date(now.getTime()+7200000));
  expect(logged.id).toBe(account.id);
  expect(logged.role).toBe('estudiante');
  expect((await auth.session(tokenHash,now))!.account.id).toBe(account.id);
  expect(await reviewArgosOptions(pool, options, database, true)).toMatchObject({added:0, blocked:0});
  expect(await reviewArgosOptions(pool, options, database, true)).toMatchObject({added:0, alreadyApplied:1});
  expect((await repository.progress((await repository.ownStudentId(account.id))!))!.data.courses[1]!.selectedCourse).toEqual({code:'SIN-MAPA',name:'Electivo antiguo ficticio'});
  const changed=structuredClone(legacy); changed.students[0]!.name='Cambio incompatible';
  await expect(loadArgosPilot(pool,changed,database)).rejects.toThrow('transformación');
});

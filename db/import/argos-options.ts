import { randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { Pool } from 'pg';

const strict = { additionalProperties: false };
const code = Type.String({ minLength: 1, maxLength: 50 });
export const ArgosOptionsReportSchema = Type.Object({
  sourceHash: Type.String({ pattern: '^[0-9a-f]{64}$' }), catalog: Type.Union([Type.Literal('202610'), Type.Literal('201810')]),
  matches: Type.Array(Type.Object({
    sourceId: Type.String({ pattern: '^[0-9a-f]{24}$' }), sourceCourse: code, optionCourse: code,
    sourceName: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    period: Type.String({ pattern: '^[0-9]{6}$' }),
    sourceStatus: Type.Union([Type.Literal('APROBADO'), Type.Literal('REPROBADO'), Type.Literal('INSCRITO')]),
    grade: Type.Union([Type.String({ pattern: '^[1-7](?:\\.[0-9]+)?$' }), Type.Null()]),
  }, strict), { maxItems: 1000 }),
}, strict);

const statuses = { APROBADO: 'passed', REPROBADO: 'failed', INSCRITO: 'inProgress' } as const;
type Candidate = {
  id: string; enrollment_id: string; version_id: string; course_code: string;
  grade: string | null; source_status: keyof typeof statuses; disposition: string;
  option_course: string | null; requested_option: string; attempts: number; matches_attempt: boolean;
  source_name: string | null; requested_name: string | null;
};

export async function reviewArgosOptions(pool: Pool, input: unknown, expectedDatabase: string, apply = false,target:'pilot'|'staging'='pilot') {
  if (!Value.Check(ArgosOptionsReportSchema, input)) throw new Error('Formato de cotejo de electivas inválido.');
  const { matches, sourceHash, catalog } = input;
  if (new Set(matches.map(match => match.sourceId)).size !== matches.length || matches.some(match => match.sourceCourse === match.optionCourse)) {
    throw new Error('El cotejo contiene registros duplicados o asignaciones inválidas.');
  }
  if (target==='pilot' ? !/^cenit_academic_pilot(?:_[a-z0-9]+)*$/.test(expectedDatabase) : target!=='staging'||expectedDatabase!=='cenit_demo') throw new Error('Usa una base piloto académica explícita o la operación específica de staging.');

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows: [target] } = await db.query<{ name: string }>('SELECT current_database() AS name');
    if (target!.name !== expectedDatabase) throw new Error('La conexión no corresponde a la base piloto esperada.');
    // Shares the lock used by the import and by the review that changes the enrollment version.
    await db.query('SELECT pg_advisory_xact_lock(1128615497,4)');
    const batch = await db.query('SELECT id FROM cenit.academic_import_batches WHERE source_hash=$1 AND source_catalog=$2', [sourceHash, catalog]);
    if (batch.rowCount !== 1) throw new Error('El lote de Argos no está cargado en esta base.');
    const { rows } = await db.query<Candidate>(`SELECT r.id, e.id AS enrollment_id, e.version_id, c.code AS course_code,
      r.grade, r.source_status, r.disposition, r.option_course, p."optionCourse" AS requested_option,
      r.source_course_name AS source_name,p."sourceName" AS requested_name,
      (SELECT count(*)::int FROM cenit.academic_attempts a WHERE a.enrollment_id=e.id AND a.course_code=c.code) AS attempts,
      EXISTS (SELECT 1 FROM cenit.academic_attempts a WHERE a.enrollment_id=e.id AND a.course_code=c.code
        AND a.status=CASE r.source_status WHEN 'APROBADO' THEN 'passed' WHEN 'REPROBADO' THEN 'failed' ELSE 'inProgress' END
        AND a.grade IS NOT DISTINCT FROM r.grade) AS matches_attempt
      FROM jsonb_to_recordset($1::jsonb) AS p("sourceId" text, "sourceCourse" text, period text, "sourceStatus" text, grade numeric, "optionCourse" text, "sourceName" text)
      JOIN cenit.academic_import_records r ON r.source_id=p."sourceId" AND r.batch_id=$2
      JOIN cenit.academic_import_students i ON i.student_id=r.student_id AND i.batch_id=r.batch_id
      JOIN cenit.academic_enrollments e ON e.id=i.enrollment_id
      JOIN cenit.academic_versions v ON v.id=e.version_id AND v.plan_id='nutricion-dietetica' AND v.status='published'
        AND v.version = ANY($3::text[])
      JOIN cenit.academic_courses c ON c.version_id=e.version_id AND c.official_code=p."optionCourse"
      WHERE NOT r.excluded AND r.source_course=p."sourceCourse" AND r.period=p.period AND r.source_status=p."sourceStatus"
        AND r.grade IS NOT DISTINCT FROM p.grade
      FOR UPDATE OF r,e`, [JSON.stringify(matches), batch.rows[0].id, catalog === '201810' ? ['argos-201810'] : ['argos-202610','argos-202610-r2']]);
    if (rows.length !== matches.length || new Set(rows.map(row => row.id)).size !== matches.length) {
      throw new Error('El cotejo no coincide con el lote y los códigos del catálogo publicados.');
    }
    const sameSlot = new Map<string, number>();
    const slotKey = (row: Candidate) => `${row.enrollment_id}:${row.course_code}`;
    for (const row of rows) sameSlot.set(slotKey(row), (sameSlot.get(slotKey(row)) ?? 0) + 1);

    let added = 0, alreadyApplied = 0, blocked = 0, namesUpdated = 0;
    for (const row of rows) {
      if (row.disposition === 'included' && row.option_course === row.requested_option && row.matches_attempt) {
        if(row.requested_name && row.source_name && row.source_name!==row.requested_name)throw new Error('El nombre de origen cambió y requiere una revisión.');
        if(row.requested_name && !row.source_name){
          if(apply)await db.query('UPDATE cenit.academic_import_records SET source_course_name=$2 WHERE id=$1',[row.id,row.requested_name]);
          namesUpdated++;
        }
        alreadyApplied++;
        continue;
      }
      if (row.disposition !== 'unmapped' || row.option_course !== null) throw new Error('Hay un registro con una clasificación incompatible.');
      if (row.attempts || sameSlot.get(slotKey(row)) !== 1) {
        blocked++;
        continue;
      }
      if (apply) {
        await db.query(`INSERT INTO cenit.academic_attempts(id,enrollment_id,version_id,course_code,attempt_number,status,grade)
          VALUES($1,$2,$3,$4,1,$5,$6)`, [randomUUID(), row.enrollment_id, row.version_id, row.course_code, statuses[row.source_status], row.grade]);
        await db.query("UPDATE cenit.academic_import_records SET disposition='included', option_course=$2, source_course_name=$3 WHERE id=$1", [row.id, row.requested_option, row.requested_name]);
      }
      added++;
    }
    await db.query(apply ? 'COMMIT' : 'ROLLBACK');
    return { status: apply ? (added || namesUpdated ? 'applied' : 'unchanged') : 'preview', candidates: matches.length, added, alreadyApplied, blocked, namesUpdated };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

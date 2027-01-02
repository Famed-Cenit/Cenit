import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, integer, numeric, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { academicCourses, academicVersions, cenit } from './academic.js';
import { accounts } from './auth.js';

export const academicStudents = cenit.table('academic_students', {
    id: uuid('id').primaryKey(), accountId: uuid('account_id').notNull().references(() => accounts.id),
    name: text('name').notNull(), rut: text('rut').notNull(), rutSearch: text('rut_search').notNull(),
  }, t => [unique('student_account').on(t.accountId), unique('student_rut_search').on(t.rutSearch),
    check('student_name', sql`length(${t.name}) BETWEEN 1 AND 200`),
    check('student_rut', sql`length(${t.rut}) BETWEEN 1 AND 30`),
    check('student_rut_search_value', sql`${t.rutSearch} = upper(replace(${t.rut}, '.', ''))`)]);
export const academicEnrollments = cenit.table('academic_enrollments', {
    id: uuid('id').primaryKey(), studentId: uuid('student_id').notNull().references(() => academicStudents.id),
    versionId: uuid('version_id').notNull().references(() => academicVersions.id),
  }, t => [unique('one_demo_plan_per_student').on(t.studentId), unique('enrollment_version').on(t.id, t.versionId)]);
export const academicAttempts = cenit.table('academic_attempts', {
    id: uuid('id').primaryKey(), enrollmentId: uuid('enrollment_id').notNull(), versionId: uuid('version_id').notNull(),
    courseCode: text('course_code').notNull(), attemptNumber: integer('attempt_number').notNull(),
    status: text('status').notNull(), grade: numeric('grade'),
  }, t => [
    foreignKey({ columns: [t.enrollmentId, t.versionId], foreignColumns: [academicEnrollments.id, academicEnrollments.versionId] }),
    foreignKey({ columns: [t.versionId, t.courseCode], foreignColumns: [academicCourses.versionId, academicCourses.code] }),
    unique('attempt_number_unique').on(t.enrollmentId, t.courseCode, t.attemptNumber),
    uniqueIndex('one_current_attempt').on(t.enrollmentId, t.courseCode).where(sql`${t.status} = 'inProgress'`),
    check('attempt_positive', sql`${t.attemptNumber} > 0`),
    check('attempt_grade_precision', sql`${t.grade} IS NULL OR ${t.grade} = trunc(${t.grade}, 1)`),
    check('attempt_grade', sql`(${t.status} = 'inProgress' AND ${t.grade} IS NULL) OR (${t.status} = 'passed' AND ${t.grade} IS NOT NULL AND ${t.grade} BETWEEN 4 AND 7) OR (${t.status} = 'failed' AND ${t.grade} IS NOT NULL AND ${t.grade} >= 1 AND ${t.grade} < 4)`),
  ]);

export const academicImportBatches = cenit.table('academic_import_batches', {
  id: uuid('id').primaryKey(), sourceHash: text('source_hash').notNull(),
  payloadHash: text('payload_hash').notNull(),
  sourceCatalog: text('source_catalog').notNull(), sourceCareer: text('source_career').notNull(),
  studentCount: integer('student_count').notNull(), createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => [unique('academic_import_batch_scope').on(t.sourceHash, t.sourceCareer, t.sourceCatalog),
  check('academic_import_hash', sql`${t.sourceHash} ~ '^[0-9a-f]{64}$'`),
  check('academic_import_payload_hash', sql`${t.payloadHash} ~ '^[0-9a-f]{64}$'`),
  check('academic_import_catalog', sql`${t.sourceCatalog} ~ '^[0-9]{6}$'`),
  check('academic_import_count', sql`${t.studentCount} > 0`)]);

export const academicImportStudents = cenit.table('academic_import_students', {
  studentId: uuid('student_id').primaryKey().references(() => academicStudents.id),
  enrollmentId: uuid('enrollment_id').notNull().unique().references(() => academicEnrollments.id),
  batchId: uuid('batch_id').notNull().references(() => academicImportBatches.id),
});

// Only the selected students' minimal academic evidence; never source credentials or addresses.
export const academicImportRecords = cenit.table('academic_import_records', {
  id: uuid('id').primaryKey(), batchId: uuid('batch_id').notNull().references(() => academicImportBatches.id),
  studentId: uuid('student_id').notNull().references(() => academicStudents.id), sourceId: text('source_id').notNull(),
  sourceCourse: text('source_course').notNull(), period: text('period').notNull(), sourceStatus: text('source_status').notNull(),
  grade: numeric('grade'), excluded: boolean('excluded').notNull(), disposition: text('disposition').notNull(),
  optionCourse: text('option_course'),
  sourceCourseName: text('source_course_name'),
}, t => [unique('academic_import_record_source').on(t.batchId,t.sourceId),
  check('academic_import_disposition', sql`${t.disposition} IN ('included','excluded','unmapped','conflict','duplicate')`),
  check('academic_import_period', sql`${t.period} ~ '^[0-9]{6}$'`),
  check('academic_import_option_course', sql`${t.optionCourse} IS NULL OR (NOT ${t.excluded} AND ${t.disposition} = 'included' AND length(${t.optionCourse}) BETWEEN 1 AND 50)`),
  check('academic_import_source_course_name', sql`${t.sourceCourseName} IS NULL OR (${t.optionCourse} IS NOT NULL AND length(${t.sourceCourseName}) BETWEEN 1 AND 200)`)]);
/** Quién guardó cada edición de una malla desde Administrar. */
export const academicVersionEdits = cenit.table('academic_version_edits', {
    versionId: uuid('version_id').notNull().references(() => academicVersions.id), revision: integer('revision').notNull(),
    accountId: uuid('account_id').notNull().references(() => accounts.id), editedAt: timestamp('edited_at', { withTimezone: true }).notNull().defaultNow(),
  }, t => [primaryKey({ columns: [t.versionId, t.revision] })]);

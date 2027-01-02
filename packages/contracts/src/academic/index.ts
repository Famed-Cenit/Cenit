import { Type, type Static } from '@sinclair/typebox';
export { compactRut, isValidRut, isValidRutSearch, formatRutInput } from './rut.js';

const strict = { additionalProperties: false };
export const SlugSchema = Type.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' });
export const CourseCodeSchema = Type.String({ minLength: 1, maxLength: 50, pattern: '^\\S(?:.*\\S)?$' });
export const IdSchema = Type.String({ pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' });
const title = Type.String({ minLength: 1, maxLength: 200 });
export const PrerequisiteSchema = Type.Recursive(Self => Type.Union([
  Type.Object({ kind: Type.Literal('none') }, strict),
  Type.Object({ kind: Type.Literal('course'), code: CourseCodeSchema }, strict),
  Type.Object({ kind: Type.Literal('allOf'), rules: Type.Array(Self, { minItems: 2, maxItems: 100 }) }, strict),
  Type.Object({ kind: Type.Literal('anyOf'), rules: Type.Array(Self, { minItems: 2, maxItems: 100 }) }, strict),
  Type.Object({ kind: Type.Literal('unsupported'), description: Type.String({ minLength: 1, maxLength: 500 }) }, strict),
  Type.Object({ kind: Type.Literal('pending'), description: Type.String({ minLength: 1, maxLength: 500 }) }, strict),
]), { $id: 'AcademicPrerequisite' });
export type Prerequisite = Static<typeof PrerequisiteSchema>;
export const SourceSchema = Type.Object({
  sourceId: SlugSchema, title, reference: Type.Union([Type.String({ minLength: 1, maxLength: 500 }), Type.Null()]),
  sha256: Type.String({ pattern: '^[0-9a-f]{64}$' }),
  reviewedAt: Type.Union([Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' }), Type.Null()]),
  validationStatus: Type.Union([Type.Literal('example'), Type.Literal('teamReviewed'), Type.Literal('clientValidated')]),
}, strict);
export const CourseSchema = Type.Object({
  code: CourseCodeSchema, codeKind: Type.Literal('internal'), officialCode: Type.Union([CourseCodeSchema, Type.Null()]),
  name: title, semester: Type.Integer({ minimum: 1, maximum: 20 }), semesterEnd: Type.Integer({ minimum: 1, maximum: 20 }),
  credits: Type.Union([Type.Number({ exclusiveMinimum: 0, maximum: 9999.99 }), Type.Null()]),
  displayOrder: Type.Integer({ minimum: 1 }), prerequisites: PrerequisiteSchema,
}, strict);
export const PrerequisiteEdgeSchema = Type.Object({
  fromCode: CourseCodeSchema, toCode: CourseCodeSchema, sourceId: SlugSchema,
  interpretation: Type.Union([Type.Literal('pending'), Type.Literal('confirmed')]),
  note: Type.String({ minLength: 1, maxLength: 500 }),
}, strict);
export const PlanSchema = Type.Object({
  planId: SlugSchema, version: SlugSchema, name: title, isExample: Type.Boolean(),
  source: SourceSchema, sources: Type.Array(SourceSchema, { minItems: 1, maxItems: 20 }),
  courses: Type.Array(CourseSchema, { minItems: 1, maxItems: 500 }),
  prerequisiteEdges: Type.Array(PrerequisiteEdgeSchema, { maxItems: 5000 }),
}, strict);
export type AcademicPlan = Static<typeof PlanSchema>;
export type AcademicCourse = Static<typeof CourseSchema>;
export const PlanResponseSchema = Type.Object({ data: PlanSchema }, strict);
const LabelSchema = Type.String({ minLength: 1, maxLength: 80, pattern: '\\S' });
const nullableLabel = Type.Union([LabelSchema, Type.Null()]);
export const PlansResponseSchema = Type.Object({ data: Type.Array(Type.Object({
  planId: SlugSchema, name: title, versions: Type.Array(Type.Object({ version: SlugSchema, isExample: Type.Boolean(), label: Type.Optional(nullableLabel) }, strict)),
}, strict)) }, strict);
/* Edición de mallas, sólo para el administrador del sistema. */
const count = Type.Integer({ minimum: 0 }), revision = Type.Integer({ minimum: 1 });
const CatalogStatusSchema = Type.Union([Type.Literal('draft'), Type.Literal('published')]);
const catalogHead = { planId: SlugSchema, version: SlugSchema, name: title, label: nullableLabel, status: CatalogStatusSchema, revision, students: count };
export const CatalogListResponseSchema = Type.Object({ data: Type.Array(Type.Object({ ...catalogHead, courses: count, semesters: count,
  /** Ramos que empiezan en cada semestre, del primero al último. */
  load: Type.Array(count, { maxItems: 100 }) }, strict)) }, strict);
/** Flecha entre dos ramos. Su fuente y su nota las conserva o asigna el servidor. */
const RelationSchema = Type.Object({ fromCode: CourseCodeSchema, toCode: CourseCodeSchema }, strict);
export const EditableCatalogSchema = Type.Object({ ...catalogHead,
  courses: Type.Array(CourseSchema, { maxItems: 500 }), relations: Type.Array(RelationSchema, { maxItems: 5000 }),
  /** Ramos con notas o cursadas registradas: se editan, pero no se quitan. */
  usedCourses: Type.Array(CourseCodeSchema, { maxItems: 500 }),
}, strict);
export const EditableCatalogResponseSchema = Type.Object({ data: EditableCatalogSchema }, strict);
export const CatalogCreateSchema = Type.Object({ name: title, label: LabelSchema,
  /** Malla que se copia como punto de partida; sin ella empieza en blanco. */
  from: Type.Optional(Type.Object({ planId: SlugSchema, version: SlugSchema }, strict)),
}, strict);
export const CatalogUpdateSchema = Type.Object({ expectedRevision: revision, name: title, label: nullableLabel,
  courses: EditableCatalogSchema.properties.courses, relations: EditableCatalogSchema.properties.relations }, strict);
export const CatalogStatusUpdateSchema = Type.Object({ expectedRevision: revision, status: CatalogStatusSchema }, strict);
export const CatalogRemoveSchema = Type.Object({ expectedRevision: revision }, strict);
export type CatalogSummary = Static<typeof CatalogListResponseSchema>['data'][number];
export type EditableCatalog = Static<typeof EditableCatalogSchema>;
export type CatalogCreate = Static<typeof CatalogCreateSchema>;
export type CatalogUpdate = Static<typeof CatalogUpdateSchema>;
export type CatalogStatusUpdate = Static<typeof CatalogStatusUpdateSchema>;
export const PlanParamsSchema = Type.Object({ planId: SlugSchema, version: SlugSchema }, strict);
export const StudentParamsSchema = Type.Object({ studentId: IdSchema }, strict);
export const StudentSearchSchema = Type.Object({
  name: Type.Optional(Type.String({ minLength: 1, maxLength: 200, pattern: '.*\\S.*' })),
  rut: Type.Optional(Type.String({ minLength: 1, maxLength: 30, pattern: '^[0-9.Kk-]+$', description: 'Prefijo numérico de RUT o RUT completo (módulo 11). Puntos opcionales, K sin distinguir mayúsculas. Los cuerpos de siete cifras con DV numérico requieren guion para distinguirlos de un prefijo de ocho cifras.' })),
  page: Type.Integer({ minimum: 1, maximum: 100000, default: 1 }),
  pageSize: Type.Integer({ minimum: 1, maximum: 100, default: 20 }),
}, strict);
export type StudentSearch = Static<typeof StudentSearchSchema>;
export const StudentSchema = Type.Object({ id: IdSchema, name: title, rut: Type.String({ minLength: 1, maxLength: 30 }) }, strict);
export const StudentsResponseSchema = Type.Object({
  data: Type.Array(StudentSchema), page: Type.Integer({ minimum: 1 }), pageSize: Type.Integer({ minimum: 1, maximum: 100 }), totalItems: Type.Integer({ minimum: 0 }),
}, strict);
// Canonical Spanish notation: one nonzero decimal with comma, or integer (6.0 -> "6").
export const PassingGradeSchema = Type.String({ pattern: '^(?:[4-6](?:,[1-9])?|7)$' });
export const AttemptSchema = Type.Union([
  Type.Object({ attemptNumber: Type.Integer({ minimum: 1 }), status: Type.Literal('passed'), grade: PassingGradeSchema }, strict),
  Type.Object({ attemptNumber: Type.Integer({ minimum: 1 }), status: Type.Literal('failed'), grade: Type.String({ pattern: '^[1-3](?:,[1-9])?$' }) }, strict),
  Type.Object({ attemptNumber: Type.Integer({ minimum: 1 }), status: Type.Literal('inProgress'), grade: Type.Null() }, strict),
]);
export type Attempt = Static<typeof AttemptSchema>;
export const CourseProgressSchema = Type.Object({
  code: CourseCodeSchema,
  status: Type.Union([Type.Literal('passed'), Type.Literal('failed'), Type.Literal('inProgress'), Type.Literal('notTaken'), Type.Literal('unknown')]),
  attemptCount: Type.Integer({ minimum: 0 }), passingGrade: Type.Union([PassingGradeSchema, Type.Null()]),
  attempts: Type.Array(AttemptSchema),
  selectedCourse: Type.Optional(Type.Object({ code: CourseCodeSchema, name: Type.String({ minLength: 1, maxLength: 200 }) }, strict)),
  sourceHistoryPending: Type.Optional(Type.Boolean()),
}, strict);
export const ProgressResponseSchema = Type.Object({ data: Type.Object({
  student: StudentSchema, plan: Type.Object({ planId: SlugSchema, version: SlugSchema }, strict),
  courses: Type.Array(CourseProgressSchema, { maxItems: 500 }), origin: Type.Union([Type.Literal('demo'),Type.Literal('imported')]),
  otherCourses: Type.Optional(Type.Array(CourseProgressSchema, { maxItems: 500 })),
  importSummary: Type.Optional(Type.Object({ catalog: SlugSchema, status: Type.Literal('partial'),
    totalRows: Type.Integer({ minimum: 0 }), projectedAttempts: Type.Integer({ minimum: 0 }),
    excludedRows: Type.Integer({ minimum: 0 }), unmappedRows: Type.Integer({ minimum: 0 }), conflictRows: Type.Integer({ minimum: 0 }),
  }, strict)),
}, strict) }, strict);
export type ProgressResponse = Static<typeof ProgressResponseSchema>;
export type PlansResponse = Static<typeof PlansResponseSchema>;
export type StudentsResponse = Static<typeof StudentsResponseSchema>;

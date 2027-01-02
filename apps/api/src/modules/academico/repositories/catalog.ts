import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AcademicCourse, CatalogCreate, CatalogStatusUpdate, CatalogSummary, CatalogUpdate, EditableCatalog, Prerequisite } from '@cenit/contracts/academic';
import { ApiError } from '../../../infrastructure/errors.js';
import { canonicalJson, leavesTwins, validateCatalog, type NamedCatalog } from '../services/catalog.js';

type Version = { id: string; plan_id: string; version: string; name: string; label: string | null; status: 'draft' | 'published'; revision: number; is_example: boolean; students: number };
type Edge = { fromCode: string; toCode: string; sourceId: string; interpretation: 'pending' | 'confirmed'; note: string };
const versions = `SELECT v.id,v.plan_id,v.version,p.name,v.label,v.status,v.revision,v.is_example,
  (SELECT count(*)::int FROM cenit.academic_enrollments e WHERE e.version_id=v.id) AS students
  FROM cenit.academic_versions v JOIN cenit.academic_plans p ON p.id=v.plan_id`;
const slug = (text: string, size = 48) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, size).replace(/-+$/, '');
/** El identificador no cambia al renombrar: si ya está ocupado se numera, para que un nombre que quedó libre se pueda volver a usar. */
const available = (base: string, used: string[]) => {
  let id = base;
  for (let number = 2; used.includes(id); number++) id = `${base.slice(0, 60)}-${number}`;
  return id;
};
const invalid = (message: string) => new ApiError(400, 'VALIDATION_ERROR', message);
const relationKey = ({ fromCode, toCode }: { fromCode: string; toCode: string }) => JSON.stringify([fromCode, toCode]);

/** Mallas editables por el administrador: se guardan completas, con la revisión esperada y en una sola transacción. */
export class CatalogRepository {
  constructor(private readonly pool: Pool) {}
  private async transaction<T>(mode: string, action: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try { await db.query(`BEGIN ${mode}`); const result = await action(db); await db.query('COMMIT'); return result; }
    catch (error) {
      await db.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') throw new ApiError(409, 'CATALOG_EXISTS', 'Ya existe una malla con ese nombre.');
      throw error;
    } finally { db.release(); }
  }
  private async content(db: PoolClient, id: string) {
    const { rows: courses } = await db.query<AcademicCourse>(`SELECT code,'internal' AS "codeKind",official_code AS "officialCode",name,semester,semester_end AS "semesterEnd",credits::float8 AS credits,display_order AS "displayOrder",prerequisites FROM cenit.academic_courses WHERE version_id=$1 ORDER BY display_order`, [id]);
    const { rows: edges } = await db.query<Edge>('SELECT from_code AS "fromCode",to_code AS "toCode",source_id AS "sourceId",interpretation,note FROM cenit.academic_prerequisite_edges WHERE version_id=$1 ORDER BY from_code,to_code', [id]);
    const { rows: used } = await db.query<{ code: string }>('SELECT DISTINCT course_code AS code FROM cenit.academic_attempts WHERE version_id=$1 ORDER BY 1', [id]);
    return { courses, edges, used: used.map(row => row.code) };
  }
  private async read(db: PoolClient, id: string): Promise<EditableCatalog> {
    const row = (await db.query<Version>(`${versions} WHERE v.id=$1`, [id])).rows[0]!, { courses, edges, used } = await this.content(db, id);
    return { planId: row.plan_id, version: row.version, name: row.name, label: row.label, status: row.status, revision: row.revision, students: row.students,
      courses, relations: edges.map(({ fromCode, toCode }) => ({ fromCode, toCode })), usedCourses: used };
  }
  /** Rechaza el alta o el cambio de nombre que dejaría dos mallas imposibles de distinguir; el bloqueo ordena los cambios simultáneos. */
  private async distinct(db: PoolClient, change: (items: NamedCatalog[]) => NamedCatalog[]) {
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended('cenit:academic_catalog_names', 0))");
    const { rows } = await db.query<NamedCatalog>('SELECT v.id,v.plan_id AS "planId",v.version,p.name,v.label FROM cenit.academic_versions v JOIN cenit.academic_plans p ON p.id=v.plan_id');
    if (leavesTwins(rows, change(rows))) throw new ApiError(409, 'CATALOG_EXISTS', 'Ya hay una malla con ese nombre en esa carrera. Cambia uno de los dos nombres.');
  }
  private async find(db: PoolClient, planId: string, version: string): Promise<Version> {
    const row = (await db.query<Version>(`${versions} WHERE v.plan_id=$1 AND v.version=$2`, [planId, version])).rows[0];
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'La malla no existe.');
    return row;
  }
  /** Bloquea la versión, comprueba que nadie la cambió y deja registrada la edición. */
  private edit(actorId: string, planId: string, version: string, expectedRevision: number, action: (db: PoolClient, row: Version) => Promise<Partial<Pick<Version, 'label' | 'status'>>>): Promise<EditableCatalog> {
    return this.transaction('', async db => {
      await db.query('SELECT 1 FROM cenit.academic_versions WHERE plan_id=$1 AND version=$2 FOR UPDATE', [planId, version]);
      const row = await this.find(db, planId, version);
      if (row.revision !== expectedRevision) throw new ApiError(409, 'CATALOG_CONFLICT', 'Otra persona cambió esta malla. Recárgala antes de volver a guardar.');
      await db.query("SELECT set_config('cenit.academic_edit','on',true)");
      const next = { label: row.label, status: row.status, ...await action(db, row) };
      // Con la malla publicada, esta actualización vuelve a exigir ramos, fuente y ausencia de ciclos.
      await db.query('UPDATE cenit.academic_versions SET label=$2,status=$3,revision=revision+1 WHERE id=$1', [row.id, next.label, next.status]);
      await db.query('INSERT INTO cenit.academic_version_edits(version_id,revision,account_id) VALUES($1,$2,$3)', [row.id, row.revision + 1, actorId]);
      return this.read(db, row.id);
    });
  }
  async list(): Promise<CatalogSummary[]> {
    const { rows } = await this.pool.query<CatalogSummary>(`SELECT x.plan_id AS "planId",x.version,x.name,x.label,x.status,x.revision,x.students,count(c.code)::int AS courses,coalesce(max(c.semester_end),0)::int AS semesters,
      ARRAY(SELECT count(k.code)::int FROM generate_series(1,(SELECT max(m.semester) FROM cenit.academic_courses m WHERE m.version_id=x.id)) s LEFT JOIN cenit.academic_courses k ON k.version_id=x.id AND k.semester=s GROUP BY s ORDER BY s) AS load
      FROM (${versions}) x LEFT JOIN cenit.academic_courses c ON c.version_id=x.id GROUP BY x.id,x.plan_id,x.version,x.name,x.label,x.status,x.revision,x.students ORDER BY lower(x.name),x.status DESC,x.version DESC`);
    return rows;
  }
  get(planId: string, version: string): Promise<EditableCatalog> {
    return this.transaction('ISOLATION LEVEL REPEATABLE READ READ ONLY', async db => this.read(db, (await this.find(db, planId, version)).id));
  }
  create(actorId: string, input: CatalogCreate): Promise<EditableCatalog> {
    const name = input.name.trim(), label = input.label.trim(), base = slug(label);
    if (!slug(name) || !base) throw invalid('Usa letras o números en la carrera y en el nombre de la malla.');
    return this.transaction('', async db => {
      await this.distinct(db, items => [...items, { id: '', planId: '', version: '', name, label }]);
      const { rows: plans } = await db.query<{ id: string; name: string }>('SELECT id,name FROM cenit.academic_plans');
      const plan = plans.find(item => slug(item.name) === slug(name)) ?? { id: available(slug(name), plans.map(item => item.id)), name };
      const { rows: taken } = await db.query<{ version: string }>('SELECT version FROM cenit.academic_versions');
      // El identificador es único entre carreras para poder enlazar la malla sólo con él.
      const used = taken.map(item => item.version), version = available(used.includes(base) ? slug(`${base}-${plan.id}`, 64) : base, used);
      const origin = input.from && await this.find(db, input.from.planId, input.from.version), id = randomUUID();
      const hash = createHash('sha256').update(canonicalJson({ planId: plan.id, version, from: input.from ?? null })).digest('hex');
      await db.query('INSERT INTO cenit.academic_plans(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING', [plan.id, plan.name]);
      await db.query('INSERT INTO cenit.academic_versions(id,plan_id,version,is_example,content_hash,label) VALUES($1,$2,$3,$4,$5,$6)', [id, plan.id, version, origin?.is_example ?? false, hash, label]);
      if (origin) {
        await db.query('INSERT INTO cenit.academic_sources(version_id,id,title,reference,sha256,reviewed_at,validation_status,is_primary) SELECT $1,id,title,reference,sha256,reviewed_at,validation_status,is_primary FROM cenit.academic_sources WHERE version_id=$2', [id, origin.id]);
        await db.query('INSERT INTO cenit.academic_courses(version_id,code,official_code,name,semester,semester_end,credits,display_order,prerequisites) SELECT $1,code,official_code,name,semester,semester_end,credits,display_order,prerequisites FROM cenit.academic_courses WHERE version_id=$2', [id, origin.id]);
        await db.query('INSERT INTO cenit.academic_prerequisite_edges(version_id,from_code,to_code,source_id,interpretation,note) SELECT $1,from_code,to_code,source_id,interpretation,note FROM cenit.academic_prerequisite_edges WHERE version_id=$2', [id, origin.id]);
      } else await db.query("INSERT INTO cenit.academic_sources(version_id,id,title,reference,sha256,reviewed_at,validation_status,is_primary) VALUES($1,'cenit','Malla ingresada en Cenit',NULL,$2,(now() AT TIME ZONE 'America/Santiago')::date,'teamReviewed',true)", [id, hash]);
      await db.query('INSERT INTO cenit.academic_version_edits(version_id,revision,account_id) VALUES($1,1,$2)', [id, actorId]);
      return this.read(db, id);
    });
  }
  save(actorId: string, planId: string, version: string, input: CatalogUpdate): Promise<EditableCatalog> {
    const name = input.name.trim(), label = input.label?.trim() ?? null;
    if (!name) throw invalid('Indica el nombre de la carrera.');
    return this.edit(actorId, planId, version, input.expectedRevision, async (db, row) => {
      const before = await this.content(db, row.id);
      const courses = input.courses.map((course, index) => ({ ...course, name: course.name.trim(), displayOrder: index + 1 }));
      if (courses.some(course => !course.name)) throw invalid('Todos los ramos necesitan un nombre.');
      const kept = new Set(courses.map(course => course.code)), removed = before.courses.filter(course => !kept.has(course.code));
      const used = removed.find(course => before.used.includes(course.code));
      if (used) throw new ApiError(409, 'COURSE_IN_USE', `${used.name}: hay estudiantes con este ramo en su historial, no se puede quitar.`);
      const edges = await this.edges(db, row.id, courses, input.relations, before.edges);
      if (row.status === 'published' && !courses.length) throw invalid('Una malla publicada necesita al menos un ramo.');
      if (courses.length) await this.check(db, row, name, courses, edges);
      if (name !== row.name || label !== row.label) await this.distinct(db, items => items.map(item => ({ ...item, name: item.planId === planId ? name : item.name, label: item.id === row.id ? label : item.label })));
      if (name !== row.name) await db.query('UPDATE cenit.academic_plans SET name=$2 WHERE id=$1', [planId, name]);
      await db.query('DELETE FROM cenit.academic_prerequisite_edges WHERE version_id=$1', [row.id]);
      await db.query('DELETE FROM cenit.academic_courses WHERE version_id=$1 AND code=ANY($2)', [row.id, removed.map(course => course.code)]);
      // El orden es único por malla: se aparta antes de asignar el nuevo.
      await db.query('UPDATE cenit.academic_courses SET display_order=display_order+1000000 WHERE version_id=$1', [row.id]);
      for (const course of courses) await db.query(`INSERT INTO cenit.academic_courses(version_id,code,official_code,name,semester,semester_end,credits,display_order,prerequisites) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT(version_id,code) DO UPDATE SET official_code=excluded.official_code,name=excluded.name,semester=excluded.semester,semester_end=excluded.semester_end,credits=excluded.credits,display_order=excluded.display_order,prerequisites=excluded.prerequisites`,
      [row.id, course.code, course.officialCode, course.name, course.semester, course.semesterEnd, course.credits?.toFixed(2) ?? null, course.displayOrder, JSON.stringify(course.prerequisites)]);
      for (const edge of edges) await db.query('INSERT INTO cenit.academic_prerequisite_edges(version_id,from_code,to_code,source_id,interpretation,note) VALUES($1,$2,$3,$4,$5,$6)', [row.id, edge.fromCode, edge.toCode, edge.sourceId, edge.interpretation, edge.note]);
      return { label };
    });
  }
  /** Las flechas que siguen conservan su fuente y su nota; las nuevas quedan a nombre de la edición. */
  private async edges(db: PoolClient, id: string, courses: { code: string; prerequisites: Prerequisite }[], relations: CatalogUpdate['relations'], before: Edge[]): Promise<Edge[]> {
    const sourceId = (await db.query<{ id: string }>('SELECT id FROM cenit.academic_sources WHERE version_id=$1 AND is_primary', [id])).rows[0]!.id;
    const known = new Map(before.map(edge => [relationKey(edge), edge])), rules = new Map(courses.map(course => [course.code, course.prerequisites.kind]));
    return relations.map(({ fromCode, toCode }) => {
      const old = known.get(relationKey({ fromCode, toCode })), interpretation = rules.get(toCode) === 'pending' ? 'pending' : 'confirmed';
      return old && (old.interpretation === 'confirmed' || interpretation === 'pending') ? old : { fromCode, toCode, sourceId, interpretation, note: 'Definida por la administración en Cenit.' };
    });
  }
  private async check(db: PoolClient, row: Version, name: string, courses: AcademicCourse[], prerequisiteEdges: Edge[]) {
    const { rows: sources } = await db.query(`SELECT id AS "sourceId",title,reference,sha256,reviewed_at::text AS "reviewedAt",validation_status AS "validationStatus" FROM cenit.academic_sources WHERE version_id=$1 ORDER BY is_primary DESC,id`, [row.id]);
    try { validateCatalog({ planId: row.plan_id, version: row.version, name, isExample: row.is_example, source: sources[0], sources, courses, prerequisiteEdges }); }
    catch (error) { throw invalid(error instanceof Error ? error.message : 'Revisa los ramos de la malla.'); }
  }
  setStatus(actorId: string, planId: string, version: string, input: CatalogStatusUpdate): Promise<EditableCatalog> {
    return this.edit(actorId, planId, version, input.expectedRevision, async (db, row) => {
      if (input.status === 'draft' && row.students) throw new ApiError(409, 'CATALOG_IN_USE', 'Hay estudiantes con esta malla: puedes editarla, pero no ocultarla.');
      if (input.status === 'published') {
        const { courses, edges } = await this.content(db, row.id);
        if (!courses.length) throw invalid('Agrega al menos un ramo antes de publicar.');
        await this.check(db, row, row.name, courses, edges);
      }
      return { status: input.status };
    });
  }
  /** Sólo se elimina un borrador; la carrera se va con su última malla. */
  remove(planId: string, version: string, expectedRevision: number): Promise<void> {
    return this.transaction('', async db => {
      await db.query('SELECT 1 FROM cenit.academic_versions WHERE plan_id=$1 AND version=$2 FOR UPDATE', [planId, version]);
      const row = await this.find(db, planId, version);
      if (row.revision !== expectedRevision) throw new ApiError(409, 'CATALOG_CONFLICT', 'Otra persona cambió esta malla. Recárgala antes de eliminarla.');
      if (row.status === 'published' || row.students) throw new ApiError(409, 'CATALOG_IN_USE', 'Sólo se elimina una malla en borrador y sin estudiantes.');
      for (const table of ['academic_prerequisite_edges', 'academic_courses', 'academic_sources', 'academic_version_edits']) await db.query(`DELETE FROM cenit.${table} WHERE version_id=$1`, [row.id]);
      await db.query('DELETE FROM cenit.academic_versions WHERE id=$1', [row.id]);
      await db.query('DELETE FROM cenit.academic_plans p WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM cenit.academic_versions v WHERE v.plan_id=p.id)', [planId]);
    });
  }
}

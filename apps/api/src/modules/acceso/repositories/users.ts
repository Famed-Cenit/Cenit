import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { ManagedUser, UserCreate, UserUpdate, UsersBulkUpdate, UsersQuery, UsersResponse, UsersSummary } from '@cenit/contracts/auth';
import { ApiError } from '../../../infrastructure/errors.js';
import { readGoogleEmailPolicy, type GoogleEmailPolicy } from '../services/google-policy.js';

// Bootstrap and changes share this lock, including changes to the last administrator.
export const USER_MANAGEMENT_LOCK = 1390001;
const history = 'EXISTS (SELECT 1 FROM cenit.academic_students s JOIN cenit.academic_enrollments e ON e.student_id=s.id WHERE s.account_id=a.id)';
// Las mismas condiciones filtran el listado y cuentan en el resumen.
const states = { pending: 'a.active AND g.account_id IS NULL AND a.password_hash IS NULL', withoutHistory: `a.role='estudiante' AND NOT ${history}` };
const projection = `a.id,a.email,a.name,a.role,a.active,coalesce(w.email,a.email) AS "googleEmail",
  (a.google_access_enabled AND w.account_id IS NOT NULL) AS "googleEnabled",
  (g.account_id IS NOT NULL) AS "googleLinked",
  ${history} AS "hasHistory",a.user_version AS version`;
const joins = 'FROM cenit.accounts a LEFT JOIN cenit.google_authorizations w ON w.account_id=a.id LEFT JOIN cenit.google_identities g ON g.account_id=a.id';

export class UsersRepository {
  constructor(private readonly pool: pg.Pool, private readonly emailAllowed: GoogleEmailPolicy = readGoogleEmailPolicy()) {}
  async list(query: UsersQuery): Promise<UsersResponse> {
    const page = query.page ?? 1;
    const values = [query.q?.trim() ?? '', query.role ?? null, query.status ?? null];
    const where = `WHERE ($1='' OR strpos(lower(a.name),lower($1))>0 OR strpos(lower(a.email),lower($1))>0 OR strpos(lower(coalesce(w.email,'')),lower($1))>0)
      AND ($2::text IS NULL OR a.role=$2) AND ($3::text IS NULL OR CASE $3 WHEN 'active' THEN a.active WHEN 'inactive' THEN NOT a.active
        WHEN 'pending' THEN ${states.pending} ELSE ${states.withoutHistory} END)`;
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const total = Number((await db.query(`SELECT count(*) AS total ${joins} ${where}`, values)).rows[0].total);
      const data = (await db.query<ManagedUser>(`SELECT ${projection} ${joins} ${where} ORDER BY lower(a.name),a.id LIMIT 24 OFFSET $4`, [...values, (page-1)*24])).rows;
      await db.query('COMMIT'); return { data, total, page, pageSize: 24 };
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }
  async summary(): Promise<UsersSummary> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const count = (condition: string) => `count(*) FILTER (WHERE ${condition})::int`;
      const totals = (await db.query<Omit<UsersSummary, 'domains' | 'people' | 'recent'>>(`SELECT count(*)::int AS total,
        json_build_object(${['estudiante', 'docente', 'administrativo', 'administrador'].map(role => `'${role}',${count(`a.role='${role}'`)}`).join(',')}) AS roles ${joins}`)).rows[0]!;
      const domains = (await db.query<UsersSummary['domains'][number]>(`SELECT split_part(coalesce(w.email,a.email),'@',2) AS domain,count(*)::int AS accounts,
        ${count('g.account_id IS NOT NULL OR EXISTS (SELECT 1 FROM cenit.sessions s WHERE s.account_id=a.id)')} AS entered ${joins} GROUP BY 1 ORDER BY 2 DESC,1`)).rows;
      const people = (await db.query<UsersSummary['people'][number]>(`SELECT id,name,role,active FROM (SELECT id,name,role,active,
        row_number() OVER (PARTITION BY role ORDER BY active DESC,lower(name),id) AS place FROM cenit.accounts) ranked WHERE place<=4 ORDER BY role,place`)).rows;
      const recent = (await db.query<Omit<UsersSummary['recent'][number], 'at'> & { at: Date }>(`SELECT a.id,a.email,a.name,a.role,max(s.created_at) AS at
        FROM cenit.sessions s JOIN cenit.accounts a ON a.id=s.account_id GROUP BY a.id ORDER BY at DESC,a.id LIMIT 20`)).rows;
      await db.query('COMMIT');
      return { ...totals, domains, people, recent: recent.map(row => ({ ...row, at: row.at.toISOString() })) };
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }
  private async manage<T>(actorId: string, action: (db: pg.PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock($1)', [USER_MANAGEMENT_LOCK]);
      const actor = (await db.query('SELECT role,active FROM cenit.accounts WHERE id=$1 FOR UPDATE', [actorId])).rows[0];
      if (!actor?.active || actor.role !== 'administrador') throw new ApiError(403, 'FORBIDDEN', 'No tienes acceso a la gestión de usuarios.');
      const result = await action(db);
      await db.query('COMMIT'); return result;
    } catch (error) {
      await db.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') throw new ApiError(409, 'USER_EMAIL_CONFLICT', 'El correo ya corresponde a una cuenta o autorización.');
      throw error;
    } finally { db.release(); }
  }
  private async read(db: pg.PoolClient, id: string): Promise<ManagedUser> {
    return (await db.query<ManagedUser>(`SELECT ${projection} ${joins} WHERE a.id=$1`, [id])).rows[0]!;
  }
  async create(actorId: string, input: UserCreate): Promise<ManagedUser> {
    const email = input.email.trim().toLowerCase(), name = input.name.trim();
    if (!name) throw new ApiError(400, 'VALIDATION_ERROR', 'Indica el nombre de la persona.');
    if (!await this.emailAllowed(email)) throw new ApiError(400, 'GOOGLE_EMAIL_NOT_ALLOWED', 'Usa un correo de la UCN o autorízalo antes en Ingreso UCN.');
    return this.manage(actorId, async db => {
      if ((await db.query('SELECT 1 FROM cenit.accounts WHERE email=$1 UNION ALL SELECT 1 FROM cenit.google_authorizations WHERE email=$1', [email])).rowCount) {
        throw new ApiError(409, 'USER_EMAIL_CONFLICT', 'El correo ya corresponde a una cuenta o autorización.');
      }
      const id = randomUUID();
      await db.query('INSERT INTO cenit.accounts(id,email,name,role,password_hash) VALUES($1,$2,$3,$4,NULL)', [id,email,name,input.role]);
      await db.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)', [id,email]);
      return this.read(db,id);
    });
  }
  async update(actorId: string, id: string, input: UserUpdate): Promise<ManagedUser> {
    if (!input.name.trim()) throw new ApiError(400, 'VALIDATION_ERROR', 'Indica el nombre de la persona.');
    return this.manage(actorId, db => this.apply(db, actorId, id, input));
  }
  async updateMany(actorId: string, input: UsersBulkUpdate): Promise<ManagedUser[]> {
    if (new Set(input.users.map(user => user.id)).size !== input.users.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Hay cuentas repetidas en la selección.');
    return this.manage(actorId, async db => {
      const saved: ManagedUser[] = [];
      for (const user of input.users) {
        const current = await this.read(db, user.id);
        if (!current) throw new ApiError(404, 'USER_NOT_FOUND', 'Una de las cuentas ya no existe. No se cambió ninguna.');
        try {
          saved.push(await this.apply(db, actorId, user.id, { name: current.name, role: input.role ?? current.role, active: input.active ?? current.active,
            googleEnabled: current.googleEnabled, expectedVersion: user.expectedVersion }));
        } catch (error) {
          if (error instanceof ApiError) throw new ApiError(error.status, error.code, `${current.name}: ${error.message} No se cambió ninguna cuenta.`);
          throw error;
        }
      }
      return saved;
    });
  }
  private async apply(db: pg.PoolClient, actorId: string, id: string, input: UserUpdate): Promise<ManagedUser> {
    const target = (await db.query<{ password_hash: string | null }>('SELECT password_hash FROM cenit.accounts WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!target) throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
    const current = await this.read(db,id);
    if (current.version !== input.expectedVersion) throw new ApiError(409, 'USER_CONFLICT', 'La cuenta cambió. Recarga su versión antes de volver a guardar.');
    if (current.role !== input.role && (await db.query('SELECT 1 FROM cenit.academic_students WHERE account_id=$1', [id])).rowCount) throw new ApiError(400, 'STUDENT_ROLE_FIXED', 'Tiene un historial académico asociado y conserva su rol de estudiante.');
    if (actorId === id && (current.role !== input.role || !input.active)) throw new ApiError(409, 'SELF_ACCOUNT_CHANGE', 'No puedes cambiar tu propio rol ni desactivar tu cuenta.');
    if (actorId === id && !input.googleEnabled && !target.password_hash) throw new ApiError(409, 'SELF_GOOGLE_ACCESS', 'Google es tu único acceso. Otro administrador debe gestionar su retirada.');
    if (current.active && current.role === 'administrador' && (!input.active || input.role !== 'administrador')) {
      const count = Number((await db.query("SELECT count(*) AS n FROM cenit.accounts WHERE active AND role='administrador'")).rows[0].n);
      if (count <= 1) throw new ApiError(409, 'LAST_ADMINISTRATOR', 'Debe permanecer al menos un administrador activo.');
    }
    if (input.googleEnabled && !current.googleEnabled && !await this.emailAllowed(current.googleEmail)) throw new ApiError(400, 'GOOGLE_EMAIL_NOT_ALLOWED', 'Ese correo no pertenece a un dominio autorizado en este entorno.');
    if (input.googleEnabled) await db.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2) ON CONFLICT(account_id) DO NOTHING', [id,current.googleEmail]);
    await db.query('UPDATE cenit.accounts SET name=$2,role=$3,active=$4,google_access_enabled=$5,user_version=user_version+1,updated_at=greatest(now(),updated_at) WHERE id=$1', [id,input.name.trim(),input.role,input.active,input.googleEnabled]);
    if (current.role !== input.role || !input.active || (current.googleEnabled && !input.googleEnabled)) {
      await db.query('UPDATE cenit.sessions SET revoked_at=greatest(now(),created_at) WHERE account_id=$1 AND revoked_at IS NULL', [id]);
      await db.query('DELETE FROM cenit.google_challenges WHERE account_id=$1', [id]);
    }
    return this.read(db,id);
  }
}

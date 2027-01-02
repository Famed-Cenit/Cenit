import type pg from 'pg';
import type { AccessDomain, AccessDomainUpdate, AccessPolicy } from '@cenit/contracts/auth';
import { studentDomain } from '@cenit/contracts/auth';
import { ApiError } from '../../../infrastructure/errors.js';
import { readGoogleEmailExceptions } from '../services/google-policy.js';
import { USER_MANAGEMENT_LOCK } from './users.js';

const exactEmail = /^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/;

/** Dominios y correos que pueden ingresar con Google. Cada cuenta sigue necesitando su autorización exacta. */
export class AccessPolicyRepository {
  constructor(private readonly pool: pg.Pool, private readonly exceptions: ReadonlySet<string> = readGoogleEmailExceptions()) {}
  readonly allows = async (value: string): Promise<boolean> => {
    const email = value.trim().toLowerCase();
    if (!exactEmail.test(email)) return false;
    return this.exceptions.has(email) || this.permitted(this.pool, email);
  };
  private async permitted(db: pg.Pool | pg.PoolClient, email: string): Promise<boolean> {
    return (await db.query<{ allowed: boolean }>(`SELECT EXISTS (SELECT 1 FROM cenit.access_domains WHERE domain=split_part($1,'@',2) AND allowed)
      OR EXISTS (SELECT 1 FROM cenit.access_emails WHERE email=$1) AS allowed`, [email])).rows[0]!.allowed;
  }
  private async view(db: pg.Pool | pg.PoolClient, actorId: string): Promise<AccessPolicy> {
    const domains = (await db.query<AccessDomain>(`SELECT domain,allowed,auto_create AS "autoCreate" FROM cenit.access_domains ORDER BY domain<>'alumnos.ucn.cl',length(domain),domain`)).rows;
    const emails = (await db.query<AccessPolicy['emails'][number]>(`SELECT e.email,(w.account_id IS NOT NULL) AS "hasAccount",coalesce(w.account_id=$1,false) AS own
      FROM cenit.access_emails e LEFT JOIN cenit.google_authorizations w ON w.email=e.email ORDER BY own DESC,e.email`, [actorId])).rows;
    return { domains, emails };
  }
  read(actorId: string) { return this.view(this.pool, actorId); }
  private async change(actorId: string, action: (db: pg.PoolClient) => Promise<void>): Promise<AccessPolicy> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock($1)', [USER_MANAGEMENT_LOCK]);
      const actor = (await db.query<{ role: string; active: boolean; email: string | null }>(`SELECT a.role,a.active,w.email FROM cenit.accounts a
        LEFT JOIN cenit.google_authorizations w ON w.account_id=a.id WHERE a.id=$1 FOR UPDATE OF a`, [actorId])).rows[0];
      if (!actor?.active || actor.role !== 'administrador') throw new ApiError(403, 'FORBIDDEN', 'No tienes acceso a la gestión de usuarios.');
      // Sólo protege un ingreso que hoy funciona: quien entra con contraseña puede seguir administrando.
      const enters = Boolean(actor.email) && !this.exceptions.has(actor.email!) && await this.permitted(db, actor.email!);
      await action(db);
      if (enters && !await this.permitted(db, actor.email!)) {
        throw new ApiError(409, 'SELF_GOOGLE_ACCESS', 'Ese cambio te dejaría sin ingreso a ti. Debe hacerlo otro administrador.');
      }
      const view = await this.view(db, actorId);
      await db.query('COMMIT'); return view;
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }
  updateDomain(actorId: string, domain: AccessDomain['domain'], input: AccessDomainUpdate) {
    if (input.autoCreate && (domain !== studentDomain || !input.allowed)) throw new ApiError(400, 'VALIDATION_ERROR', 'Las cuentas automáticas sólo se crean para estudiantes con ingreso permitido.');
    return this.change(actorId, async db => { await db.query('UPDATE cenit.access_domains SET allowed=$2,auto_create=$3 WHERE domain=$1', [domain, input.allowed, input.autoCreate]); });
  }
  addEmail(actorId: string, value: string) {
    const email = value.trim().toLowerCase();
    if (!exactEmail.test(email)) throw new ApiError(400, 'VALIDATION_ERROR', 'Revisa el correo.');
    return this.change(actorId, async db => {
      if ((await db.query('SELECT 1 FROM cenit.access_domains WHERE domain=split_part($1,\'@\',2)', [email])).rowCount) throw new ApiError(400, 'VALIDATION_ERROR', 'Los correos de la UCN se permiten por dominio.');
      await db.query('INSERT INTO cenit.access_emails(email,created_by) VALUES($1,$2) ON CONFLICT(email) DO NOTHING', [email, actorId]);
    });
  }
  removeEmail(actorId: string, value: string) {
    return this.change(actorId, async db => { await db.query('DELETE FROM cenit.access_emails WHERE email=$1', [value.trim().toLowerCase()]); });
  }
}

import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { Account } from '@cenit/contracts/auth';
import type { GoogleIdentity } from '../services/google.js';
import { ApiError } from '../../../infrastructure/errors.js';
import { USER_MANAGEMENT_LOCK } from './users.js';

export type AuthAccount = Account & { active: boolean; passwordHash: string | null };
export class AuthRepository {
  constructor(private readonly pool: pg.Pool) {}
  async account(email: string): Promise<AuthAccount | null> {
    return (await this.pool.query<AuthAccount>('SELECT id,email,name,role,active,password_hash AS "passwordHash" FROM cenit.accounts WHERE email=$1', [email])).rows[0] ?? null;
  }
  async loginGoogle(identity: GoogleIdentity, tokenHash: string, previousHash: string | null, now: Date, expiresAt: Date): Promise<AuthAccount> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await this.createStudent(db, identity);
      const account = (await db.query<AuthAccount & { googleAccessEnabled: boolean }>(`SELECT a.id,a.email,a.name,a.role,a.active,a.password_hash AS "passwordHash",a.google_access_enabled AS "googleAccessEnabled"
        FROM cenit.accounts a JOIN cenit.google_authorizations w ON w.account_id=a.id
        WHERE w.email=$1 FOR UPDATE OF a FOR SHARE OF w`, [identity.email])).rows[0];
      if (!account?.active || !account.googleAccessEnabled) throw new ApiError(403, 'GOOGLE_NOT_AUTHORIZED', 'Esta identidad Google no tiene acceso autorizado a Cenit.');
      const existing = (await db.query<{ subject: string; account_id: string }>('SELECT subject,account_id FROM cenit.google_identities WHERE account_id=$1 OR subject=$2 FOR UPDATE', [account.id, identity.sub])).rows;
      if (existing.some(row => row.account_id !== account.id || row.subject !== identity.sub)) throw new ApiError(409, 'GOOGLE_LINK_CONFLICT', 'La identidad o cuenta ya tiene otra vinculación.');
      if (!existing.length) await db.query('INSERT INTO cenit.google_identities(account_id,subject,linked_at,picture_url) VALUES($1,$2,$3,$4)', [account.id, identity.sub, now, identity.pictureUrl ?? null]);
      else await db.query('UPDATE cenit.google_identities SET picture_url=$2 WHERE account_id=$1', [account.id, identity.pictureUrl ?? null]);
      if (!existing.length) await db.query('UPDATE cenit.accounts SET user_version=user_version+1,updated_at=greatest($2,updated_at) WHERE id=$1', [account.id, now]);
      if (previousHash) await db.query('UPDATE cenit.sessions SET revoked_at=greatest($2,created_at) WHERE token_hash=$1 AND revoked_at IS NULL', [previousHash, now]);
      await db.query("INSERT INTO cenit.sessions(token_hash,account_id,created_at,expires_at,authentication_method) VALUES($1,$2,$3,$4,'google')", [tokenHash, account.id, now, expiresAt]);
      await db.query('COMMIT');
      return account;
    } catch (error) {
      await db.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') throw new ApiError(409, 'GOOGLE_LINK_CONFLICT', 'La identidad o cuenta ya tiene otra vinculación.');
      throw error;
    } finally { db.release(); }
  }
  /** Primer ingreso de un estudiante sin cuenta, sólo si el administrador lo habilitó para su dominio. */
  private async createStudent(db: pg.PoolClient, identity: GoogleIdentity) {
    const known = () => db.query('SELECT 1 FROM cenit.google_authorizations WHERE email=$1', [identity.email]);
    if ((await known()).rowCount) return;
    const enabled = async () => (await db.query("SELECT 1 FROM cenit.access_domains WHERE domain=split_part($1,'@',2) AND allowed AND auto_create", [identity.email])).rowCount;
    if (!await enabled()) return;
    // Mismo bloqueo, y antes que ningún otro, que al cambiar los dominios: apagar el alta automática espera a los ingresos en curso y se vuelve a comprobar.
    await db.query('SELECT pg_advisory_xact_lock($1)', [USER_MANAGEMENT_LOCK]);
    if (!await enabled()) return;
    // Una cuenta existente con ese correo nunca se toma automáticamente: la autoriza un administrador.
    if ((await known()).rowCount || (await db.query('SELECT 1 FROM cenit.accounts WHERE email=$1', [identity.email])).rowCount) return;
    const id = randomUUID();
    await db.query("INSERT INTO cenit.accounts(id,email,name,role,password_hash) VALUES($1,$2,$3,'estudiante',NULL)", [id, identity.email, identity.name ?? identity.email.split('@')[0]]);
    await db.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)', [id, identity.email]);
  }
  async isLocalSession(hash: string, now: Date): Promise<boolean> {
    return (await this.pool.query(`SELECT 1 FROM cenit.sessions s JOIN cenit.accounts a ON a.id=s.account_id
      WHERE s.token_hash=$1 AND s.authentication_method='local' AND s.revoked_at IS NULL AND s.created_at<=$2 AND s.expires_at>$2 AND a.active`, [hash, now])).rowCount === 1;
  }
  async createSession(accountId: string, tokenHash: string, previousHash: string | null, createdAt: Date, expiresAt: Date): Promise<boolean> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      // Lock against deactivation/credential changes while establishing the session.
      const account = (await db.query<{ active: boolean }>('SELECT active FROM cenit.accounts WHERE id=$1 FOR SHARE', [accountId])).rows[0];
      if (!account?.active) { await db.query('ROLLBACK'); return false; }
      if (previousHash) await db.query('UPDATE cenit.sessions SET revoked_at=$2 WHERE token_hash=$1 AND revoked_at IS NULL', [previousHash, createdAt]);
      // Local login remains compatible with the previous schema during preparation.
      await db.query('INSERT INTO cenit.sessions(token_hash,account_id,created_at,expires_at) VALUES($1,$2,$3,$4)', [tokenHash, accountId, createdAt, expiresAt]);
      await db.query('COMMIT'); return true;
    } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
  }
  async session(tokenHash: string, now: Date): Promise<{ account: Account; expiresAt: Date; authenticationMethod: string; googleEmail: string | null } | null> {
    const result = await this.pool.query<Account & { expiresAt: Date; authenticationMethod: string; googleEmail: string | null }>(
      `SELECT a.id,a.email,a.name,a.role,s.expires_at AS "expiresAt",s.authentication_method AS "authenticationMethod",
      (SELECT email FROM cenit.google_authorizations WHERE account_id=a.id) AS "googleEmail"
      FROM cenit.sessions s JOIN cenit.accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>$2 AND s.created_at<=$2 AND a.active AND (s.authentication_method='local' OR (a.google_access_enabled AND EXISTS (SELECT 1 FROM cenit.google_authorizations w JOIN cenit.google_identities g ON g.account_id=w.account_id WHERE w.account_id=a.id)))`, [tokenHash, now]);
    const row = result.rows[0];
    if (!row) return null;
    const { expiresAt, authenticationMethod, googleEmail, ...account } = row;
    return { account, expiresAt, authenticationMethod, googleEmail };
  }
  async revoke(tokenHash: string, now: Date): Promise<void> {
    await this.pool.query('UPDATE cenit.sessions SET revoked_at=$2 WHERE token_hash=$1 AND revoked_at IS NULL AND created_at<=$2', [tokenHash, now]);
  }
}

import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import type pg from 'pg';
import { createPool } from '../../apps/api/src/infrastructure/database/connection.js';
import { USER_MANAGEMENT_LOCK } from '../../apps/api/src/modules/acceso/repositories/users.js';

// Explicit operator action, never called by migrations, application startup or deployment.
export async function bootstrapAdministrator(pool: pg.Pool, id: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Error('Indica un UUID de cuenta válido.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock($1)', [USER_MANAGEMENT_LOCK]);
    const account = (await db.query('SELECT active,role,password_hash FROM cenit.accounts WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!account?.active || !account.password_hash || account.role === 'estudiante') throw new Error('Selecciona una cuenta activa no estudiantil con acceso local existente.');
    if (account.role !== 'administrador') {
      if ((await db.query("SELECT 1 FROM cenit.accounts WHERE active AND role='administrador'")).rowCount) throw new Error('Ya hay un administrador activo. Usa la gestión de usuarios.');
      await db.query("UPDATE cenit.accounts SET role='administrador',user_version=user_version+1,updated_at=greatest(now(),updated_at) WHERE id=$1", [id]);
      await db.query('UPDATE cenit.sessions SET revoked_at=greatest(now(),created_at) WHERE account_id=$1 AND revoked_at IS NULL', [id]);
    }
    await db.query('COMMIT');
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = createPool();
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--account-id') throw new Error('Usa --account-id UUID sobre una cuenta existente.');
    await bootstrapAdministrator(pool,process.argv[3]!);
    console.log('Administrador inicial preparado; vuelve a iniciar sesión.');
  } catch (error) { console.error(error instanceof Error ? error.message : 'No se pudo preparar el administrador.'); process.exitCode=1; }
  finally { await pool.end(); }
}

import { test, expect } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createTestPool, closeTestPool } from './support/postgres.js';
import { createDemoCredentials, prepareDemoAccounts } from '../../db/seeds/auth-demo.js';
import { loadCatalog, readCatalog } from '../../db/seeds/load-academic.js';
import { seedAcademicDemo } from '../../db/seeds/academic-demo.js';
import { PurchaseRepository } from '../../apps/api/src/modules/purchases/repositories/purchases.js';
import { manualPurchaseExample } from '../../packages/contracts/src/purchases/record-examples.js';
import { createReadiness } from '../../apps/api/src/infrastructure/database/readiness.js';

const folder = resolve('db/migrations');
const migrations = readMigrationFiles({ migrationsFolder: folder });
const registerIndex = (JSON.parse(readFileSync(resolve(folder, 'meta/_journal.json'), 'utf8')) as {
  entries: { tag: string }[];
}).entries.findIndex(entry => entry.tag === '0014_purchase_register');
const progress = migrations[7]!;
const adminUrl = process.env.ACADEMIC_TEST_ADMIN_URL_FILE ? readFileSync(process.env.ACADEMIC_TEST_ADMIN_URL_FILE, 'utf8').trim()
  : process.env.DATABASE_URL ?? (() => { const url = new URL('postgres://cenit_admin@127.0.0.1:55432/cenit_demo'); url.password = readFileSync('.local/secrets/postgres-password', 'utf8').trim(); return url.toString(); })();

for (const source of ['nutricion', 'rediseño', 'bienes']) {
  test(`integra las migraciones independientes de ${source} conservando su historial`, async () => {
    process.env.APP_ENV = 'test';
    const suffix = randomBytes(6).toString('hex');
    const database = `cenit_branch_migration_${suffix}`;
    const admin = createTestPool({ connectionString: adminUrl });
    const url = new URL(adminUrl); url.pathname = `/${database}`;
    const pool = createTestPool({ connectionString: url.href });
    const root = resolve('tmp/migration-branches', suffix); mkdirSync(root, { recursive: true });
    const file = resolve(root, 'migration-url'); writeFileSync(file, url.href, { mode: 0o600 });
    const run = () => execFileSync(process.execPath, ['deploy/migrate.cjs'], { env: { ...process.env, DATABASE_URL_FILE: file }, stdio: 'pipe' });
    try {
      await admin.query(`CREATE DATABASE ${database}`);
      await pool.query('CREATE SCHEMA cenit; CREATE TABLE cenit.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)');
      const previous = migrations.filter(({ folderMillis }) => {
        if (source === 'nutricion') return folderMillis <= 1797300882743;
        if (source === 'rediseño') return folderMillis !== 1797297406761 && folderMillis !== 1797300882743;
        return folderMillis <= 1797129712488;
      });
      for (const migration of previous) {
        for (const sql of migration.sql) if (sql.trim()) await pool.query(sql);
        await pool.query('INSERT INTO cenit.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [migration.hash, migration.folderMillis]);
      }
      await prepareDemoAccounts(pool, createDemoCredentials());
      const accounts = async () => (await pool.query('SELECT * FROM cenit.accounts ORDER BY id')).rows;
      const ledger = async () => (await pool.query('SELECT * FROM cenit.__drizzle_migrations ORDER BY id')).rows;
      const before = await accounts(), applied = await ledger();
      run(); run();
      expect(await accounts()).toEqual(before);
      const after = await ledger();
      expect(after).toHaveLength(migrations.length);
      expect(after.slice(0, applied.length)).toEqual(applied);
      // Probe the union of both schemas, including the metadata used by readiness.
      const health = createReadiness(url.href, folder);
      try { expect(await health.check()).toBe(true); } finally { await health.close(); }
    } finally {
      await closeTestPool(pool);
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await closeTestPool(admin); rmSync(root, { recursive: true, force: true });
    }
  });
}

for (const source of ['academic', 'purchases', 'pre-registro']) {
  test(`integra el historial previo de ${source} sin alterar datos ni entradas aplicadas`, async () => {
    process.env.APP_ENV = 'test';
    // These are the hash/timestamp already used by malla-interactiva, not a new migration.
    expect(progress.hash).toBe('06868cc13dd3edc627b138fb0055d0507953bab8b65d2b63c5e60933cbc1e493');
    expect(progress.folderMillis).toBeGreaterThan(migrations[6]!.folderMillis);
    const suffix = randomBytes(6).toString('hex');
    const database = `cenit_branch_migration_${suffix}`, role = `branch_migrator_${suffix}`;
    const admin = createTestPool({ connectionString: adminUrl });
    const dbUrl = new URL(adminUrl); dbUrl.pathname = `/${database}`;
    const provisioner = createTestPool({ connectionString: dbUrl.toString() });
    const password = randomBytes(24).toString('hex');
    const migrationUrl = new URL(dbUrl); migrationUrl.username = role; migrationUrl.password = password;
    const pool = createTestPool({ connectionString: migrationUrl.toString() });
    const root = resolve('tmp/migration-branches', suffix); mkdirSync(root, { recursive: true, mode: 0o700 });
    const file = resolve(root, 'migration-url'); writeFileSync(file, migrationUrl.toString(), { mode: 0o600 });
    const run = () => execFileSync(process.execPath, ['deploy/migrate.cjs'], { env: { ...process.env, DATABASE_URL_FILE: file }, stdio: 'pipe' });
    const ledger = async () => (await pool.query('SELECT id,hash,created_at FROM cenit.__drizzle_migrations ORDER BY id')).rows;
    const accountFingerprint = async () => createHash('sha256').update(JSON.stringify((await pool.query('SELECT id,email,name,role,active,password_hash,created_at,updated_at FROM cenit.accounts ORDER BY id')).rows)).digest('hex');
    let health: ReturnType<typeof createReadiness> | undefined;
    try {
      await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
      await admin.query(`CREATE DATABASE ${database}`);
      await provisioner.query(`CREATE SCHEMA cenit AUTHORIZATION ${role}; REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
      await pool.query('CREATE TABLE cenit.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)');
      expect(registerIndex).toBeGreaterThan(0);
      const previous = source === 'academic' ? [...migrations.slice(0, 3), progress]
        : migrations.slice(0, source === 'purchases' ? 7 : registerIndex);
      for (const migration of previous) {
        for (const sql of migration.sql) if (sql.trim()) await pool.query(sql);
        await pool.query('INSERT INTO cenit.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [migration.hash, source === 'academic' && migration === progress ? 1791853110098 : migration.folderMillis]);
      }
      const credentials = createDemoCredentials();
      await prepareDemoAccounts(pool, credentials);
      const catalog = readCatalog('catalogs/academic/nutricion-diagrama-r2.json');
      const student = credentials.find(account => account.role === 'estudiante')!;
      let purchaseId: string | undefined;
      if (source === 'academic') {
        await loadCatalog(pool, catalog, true);
        await seedAcademicDemo(pool, catalog.planId, catalog.version, [{ id: randomUUID(), accountId: student.id, name: student.name, rut: '20.123.456-5', attempts: [{ code: catalog.courses[0]!.code, attempt: { attemptNumber: 1, status: 'passed', grade: '5,2' } }] }]);
      } else {
        // Seed the historical shape, before capture columns exist; current writes use the new schema.
        purchaseId = randomUUID();
        await pool.query('INSERT INTO cenit.purchase_requests(id,operation_id,payload_hash,created_by,request_number,sent_date,description,total_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [purchaseId, randomUUID(), 'a'.repeat(64), credentials.find(account => account.role === 'administrativo')!.id, manualPurchaseExample.record.requestNumber,
            manualPurchaseExample.record.recordDate, manualPurchaseExample.record.description, manualPurchaseExample.record.totalAmount]);
      }
      const rowsBefore = await ledger();
      const accountsBefore = await accountFingerprint();
      // Las columnas que existían antes deben conservarse; el repositorio actual sólo puede leer después de migrar.
      const record = async () => source === 'academic' ? (await pool.query('SELECT * FROM cenit.academic_attempts ORDER BY id')).rows
        : (await pool.query('SELECT id,request_number,description,total_amount::text,sent_date::text FROM cenit.purchase_requests WHERE id=$1', [purchaseId])).rows;
      const dataBefore = await record();
      const previousPurchaseQuery = () => pool.query('SELECT review_status,unit_name FROM cenit.purchase_requests WHERE id=$1', [purchaseId]);
      if (source === 'pre-registro') expect((await previousPurchaseQuery()).rowCount).toBe(1);
      health = createReadiness(migrationUrl.toString(), folder);
      expect(await health.check()).toBe(false);
      // Reject a duplicated known entry even while the history is still incomplete.
      const firstBefore = rowsBefore[0]!;
      await pool.query('INSERT INTO cenit.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [firstBefore.hash, firstBefore.created_at]);
      const invalidBefore = await ledger();
      expect(() => run()).toThrow(/migration failed/i);
      expect(await ledger()).toEqual(invalidBefore);
      await pool.query('DELETE FROM cenit.__drizzle_migrations WHERE id=$1', [invalidBefore.at(-1)!.id]);
      run(); run();
      const rowsAfter = await ledger();
      expect(rowsAfter).toHaveLength(migrations.length);
      expect(rowsAfter.slice(0, rowsBefore.length)).toEqual(rowsBefore);
      expect(await accountFingerprint()).toBe(accountsBefore);
      expect((await pool.query('SELECT DISTINCT google_access_enabled,user_version FROM cenit.accounts')).rows).toEqual([{google_access_enabled:true,user_version:1}]);
      expect(await record()).toEqual(dataBefore);
      expect(await health.check()).toBe(true);
      if (source !== 'academic') {
        // La migración al registro de gastos usa la fecha de envío como Fecha y deja la compra pendiente de pago.
        const repository = new PurchaseRepository(pool);
        expect((await repository.get(purchaseId!))!.record).toMatchObject({ recordDate: manualPurchaseExample.record.recordDate,
          requestNumber: manualPurchaseExample.record.requestNumber, document: 'SISTEMA DE COMPRAS', paymentSituation: 'PENDIENTE' });
        // The previous purchases image checks this prefix by timestamp. Its readiness
        // must still succeed after the additive academic migration, including rollback.
        const ordered = (await pool.query('SELECT hash,created_at FROM cenit.__drizzle_migrations ORDER BY created_at,id')).rows;
        expect(ordered.slice(0, previous.length)).toEqual(previous.map(migration => ({ hash: migration.hash, created_at: String(migration.folderMillis) })));
        if (source === 'pre-registro') {
          await expect(previousPurchaseQuery()).rejects.toMatchObject({ code: '42703' });
          const account = credentials.find(account => account.role === 'administrativo')!;
          const written = await repository.create({ ...manualPurchaseExample, operationId: randomUUID() }, account.id);
          expect(written.created).toBe(true);
          expect(await repository.get(written.record.id)).not.toBeNull();
          expect(await record()).toEqual(dataBefore);
        }
      }
      // A known migration repeated in the ledger is still corruption, even with a valid hash.
      const first = rowsAfter[0]!;
      await pool.query('INSERT INTO cenit.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [first.hash, first.created_at]);
      const duplicate = await ledger();
      expect(() => run()).toThrow(/migration failed/i);
      expect(await ledger()).toEqual(duplicate);
      expect(await health.check()).toBe(false);
      await pool.query('DELETE FROM cenit.__drizzle_migrations WHERE id=$1', [duplicate.at(-1)!.id]);
      expect(await health.check()).toBe(true);
    } finally {
      if (health) await health.close();
      await closeTestPool(pool); await closeTestPool(provisioner);
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await admin.query(`DROP ROLE IF EXISTS ${role}`);
      await closeTestPool(admin); rmSync(root, { recursive: true, force: true });
    }
  });
}

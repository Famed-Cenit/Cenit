import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Value } from '@sinclair/typebox/value';
import { GoogleChallengeResponseSchema, ProfileResponseSchema, SessionResponseSchema } from '../../packages/contracts/src/auth/index.js';
import { crearAplicacionApi } from '../../apps/api/src/app.js';
import { PurchaseRepository } from '../../apps/api/src/modules/compras/repositories/purchases.js';
import { RepositorioBienes } from '../../apps/api/src/modules/bienes/repositories/bienes.js';
import { AcademicRepository } from '../../apps/api/src/modules/academico/repositories/academic.js';
import { CatalogRepository } from '../../apps/api/src/modules/academico/repositories/catalog.js';
import { loadCatalog, readCatalog } from '../../db/seeds/load-academic.js';
import type { EditableCatalog } from '../../packages/contracts/src/academic/index.js';
import { AuthRepository } from '../../apps/api/src/modules/acceso/repositories/auth.js';
import { readGoogleEmailPolicy } from '../../apps/api/src/modules/acceso/services/google-policy.js';
import { AccessPolicyRepository } from '../../apps/api/src/modules/acceso/repositories/access-policy.js';
import { UsersRepository } from '../../apps/api/src/modules/acceso/repositories/users.js';
import { bootstrapAdministrator } from '../../db/seeds/bootstrap-administrator.js';
import { GoogleRepository } from '../../apps/api/src/modules/acceso/repositories/google.js';
import { AuthService } from '../../apps/api/src/modules/acceso/services/auth.js';
import { GoogleService, googleHash, invalidGoogle } from '../../apps/api/src/modules/acceso/services/google.js';
import { createDemoCredentials, prepareDemoAccounts } from '../../db/seeds/auth-demo.js';
import { configureGoogleAuthorizations } from '../../db/seeds/google-authorizations.js';
import { createTestPool, closeTestPool } from './support/postgres.js';

const suffix = randomBytes(6).toString('hex');
const databases = [`cenit_google_test_${suffix}_existing`, `cenit_google_test_${suffix}_empty`];
const runtimeRole = `google_runtime_${suffix}`, runtimePassword = randomBytes(24).toString('hex');
const adminUrl = process.env.ACADEMIC_TEST_ADMIN_URL_FILE ? readFileSync(process.env.ACADEMIC_TEST_ADMIN_URL_FILE, 'utf8').trim() : process.env.DATABASE_URL;
if (!adminUrl) throw new Error('Configura PostgreSQL exclusivo de QA para las pruebas de Google.');
const admin = createTestPool({ connectionString: adminUrl });
const connection = (database: string, runtime = false) => {
  const url = new URL(adminUrl); url.pathname = `/${database}`;
  if (runtime) { url.username = runtimeRole; url.password = runtimePassword; }
  return url.toString();
};
const pools: ReturnType<typeof createTestPool>[] = [];
const credentials = createDemoCredentials();
const origin = 'http://127.0.0.1:3000', clientId = '123-demo.apps.googleusercontent.com';
const account = credentials[0]!;
const identity = { sub: '123456789', email: 'authorized@ucn.cl' };
let now = new Date('2026-11-07T12:00:00.000Z');
let policy: AccessPolicyRepository;
let pool: ReturnType<typeof createTestPool>, auth: AuthService, googleRepo: GoogleRepository;
let app: ReturnType<typeof crearAplicacionApi>, oldToken: string;
let counter = 1;
function build(enabled = true) {
  return crearAplicacionApi({ users: new UsersRepository(pool, policy.allows), accessPolicy: policy, repositorioAcademico: new AcademicRepository(pool), catalogs: new CatalogRepository(pool), auth: { service: auth, config: { allowedOrigins: [origin], cookieSecure: true },
    google: new GoogleService(enabled ? { enabled: true, clientId } : { enabled: false }, googleRepo, auth, async (credential, hash) => {
      const parsed = JSON.parse(credential);
      if (googleHash(parsed.nonce) !== hash) throw invalidGoogle();
      return { sub: parsed.sub, email: parsed.email, name: parsed.name ?? null, pictureUrl: parsed.pictureUrl ?? null };
    }, () => now) } });
}
const request = (url: string, payload?: object, cookie?: string, suppliedOrigin: string | undefined = origin, remoteAddress?: string) => app.inject({
  method: payload ? 'POST' : 'GET', url: `/api/v1/auth${url}`, ...(payload ? { payload } : {}),
  headers: { ...(cookie ? { cookie } : {}), ...(suppliedOrigin ? { origin: suppliedOrigin } : {}) }, remoteAddress: remoteAddress ?? `192.0.2.${counter++}`,
});
type Response = Awaited<ReturnType<typeof request>>;
const cookie = (response: Response, name: string) => `${name}=${response.cookies.find(c => c.name === name)!.value}`;
const authorize = (id = account.id, email = identity.email) => configureGoogleAuthorizations(pool, [{ accountId: id, googleEmail: email }], 'authorize');
const local = async (selected = account) => `cenit_session=${(await auth.login({ email: selected.email, password: selected.password })).token}`;
async function challenge(purpose: 'login' | 'link', session?: string) {
  const response = await request('/google/challenge', { purpose }, session);
  expect(response.statusCode).toBe(200);
  expect(Value.Check(GoogleChallengeResponseSchema, response.json())).toBe(true);
  return { nonce: response.json().data.nonce as string, cookie: [session, cookie(response, 'cenit_google_challenge')].filter(Boolean).join('; ') };
}
const complete = (purpose: 'login' | 'link', challenge: { nonce: string; cookie: string }, selected = identity) => request(`/google/${purpose}`, { credential: JSON.stringify({ ...selected, nonce: challenge.nonce }) }, challenge.cookie);
const runMigrator = (url: string) => {
  const dir = resolve('tmp/google-auth-tests', suffix); mkdirSync(dir, { recursive: true });
  const file = resolve(dir, 'migration-url'); writeFileSync(file, url, { mode: 0o600 });
  try { execFileSync(process.execPath, ['deploy/migrate.cjs'], { env: { ...process.env, DATABASE_URL_FILE: file }, stdio: 'pipe' }); }
  finally { unlinkSync(file); }
};
beforeAll(async () => {
  process.env.APP_ENV = 'test';
  await admin.query(`CREATE ROLE ${runtimeRole} LOGIN PASSWORD '${runtimePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  for (const [index, database] of databases.entries()) {
    await admin.query(`CREATE DATABASE ${database}`);
    const owner = createTestPool({ connectionString: connection(database) }); pools.push(owner);
    await owner.query('CREATE SCHEMA cenit');
    if (index === 0) {
      await owner.query('CREATE TABLE cenit.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint)');
      for (const file of readMigrationFiles({ migrationsFolder: 'db/migrations' }).slice(0, -1)) {
        for (const statement of file.sql) if (statement.trim()) await owner.query(statement);
        await owner.query('INSERT INTO cenit.__drizzle_migrations(hash,created_at) VALUES($1,$2)', [file.hash, file.folderMillis]);
      }
      await prepareDemoAccounts(owner, credentials);
      oldToken = (await new AuthService(new AuthRepository(owner), () => now).login({ email: account.email, password: account.password })).token;
    }
    runMigrator(connection(database)); runMigrator(connection(database));
    await owner.query(`GRANT USAGE ON SCHEMA cenit TO ${runtimeRole}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA cenit TO ${runtimeRole}`);
  }
  pool = createTestPool({ connectionString: connection(databases[0]!, true) }); pools.push(pool);
  policy = new AccessPolicyRepository(pool, new Set());
  auth = new AuthService(new AuthRepository(pool), () => now, policy.allows);
  googleRepo = new GoogleRepository(pool);
  app = build(); await app.ready();
});
afterAll(async () => {
  await app?.close();
  await Promise.all(pools.map(closeTestPool));
  for (const database of databases) await admin.query(`DROP DATABASE IF EXISTS ${database}`);
  await admin.query(`DROP ROLE IF EXISTS ${runtimeRole}`);
  await closeTestPool(admin);
});
beforeEach(async () => {
  now = new Date('2026-11-07T12:00:00.000Z');
  await pool.query('DELETE FROM cenit.google_challenges; DELETE FROM cenit.google_identities; DELETE FROM cenit.google_authorizations');
  await pool.query('DELETE FROM cenit.access_emails; UPDATE cenit.access_domains SET allowed=true,auto_create=false');
  const ids=credentials.map(c=>c.id);
  await pool.query('DELETE FROM cenit.sessions WHERE NOT (account_id=ANY($1::uuid[]))',[ids]);
  await pool.query('DELETE FROM cenit.accounts WHERE NOT (id=ANY($1::uuid[]))',[ids]);
  for (const c of credentials) await pool.query('UPDATE cenit.accounts SET role=$2,active=true,google_access_enabled=true WHERE id=$1',[c.id,c.role]);
});
it('migración vacía y existente repetible, sin semillas ni pérdida de sesión local', async () => {
  expect((await pools[1]!.query('SELECT count(*)::int AS n FROM cenit.accounts')).rows[0].n).toBe(0);
  expect((await pools[1]!.query('SELECT count(*)::int AS n FROM cenit.google_authorizations')).rows[0].n).toBe(0);
  expect((await auth.session(oldToken))?.data.account.id).toBe(account.id);
  expect((await pool.query('SELECT authentication_method FROM cenit.sessions WHERE account_id=$1', [account.id])).rows[0].authentication_method).toBe('local');
  expect((await pool.query("SELECT has_schema_privilege(current_user,'cenit','CREATE') AS allowed")).rows[0].allowed).toBe(false);
});
it('disponibilidad, Origin exacto, esquema estricto y límite de intentos', async () => {
  expect((await request('/google')).json()).toEqual({ data: { enabled: true, clientId } });
  expect((await request('/google/challenge', { purpose: 'login' }, undefined, 'https://foreign.invalid')).statusCode).toBe(403);
  expect((await request('/google/challenge', { purpose: 'login', role: 'administrativo' })).statusCode).toBe(400);
  for (let i = 0; i < 240; i++) expect((await request('/google/challenge', { purpose: 'login' }, undefined, origin, '198.51.100.44')).statusCode).toBe(200);
  expect((await request('/google/challenge', { purpose: 'login' }, undefined, origin, '198.51.100.44')).statusCode).toBe(429);
});
it('proveedor apagado no impide el acceso local y no ejecuta Google', async () => {
  const disabled = build(false);
  try {
    expect((await disabled.inject('/api/v1/auth/google')).json()).toEqual({ data: { enabled: false, clientId: null } });
    expect((await disabled.inject({ method: 'POST', url: '/api/v1/auth/google/challenge', headers: { origin }, payload: { purpose: 'login' } })).statusCode).toBe(503);
    expect((await disabled.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin }, payload: { email: account.email, password: account.password } })).statusCode).toBe(200);
  } finally { await disabled.close(); }
});
it('vincula sólo desde sesión local autorizada, sin cambiar cuenta/contraseña/rol', async () => {
  await authorize();
  expect((await request('/google/challenge', { purpose: 'link' })).statusCode).toBe(401);
  const session = await local();
  const before = (await pool.query('SELECT id,email,name,role,active,password_hash FROM cenit.accounts ORDER BY id')).rows;
  const link = await complete('link', await challenge('link', session));
  expect(link.statusCode).toBe(200); expect(link.json()).toEqual({ data: { linked: true } });
  expect((await request('/google/link', undefined, session)).json()).toEqual({ data: { linked: true } });
  expect((await pool.query('SELECT id,email,name,role,active,password_hash FROM cenit.accounts ORDER BY id')).rows).toEqual(before);
  expect((await complete('link', await challenge('link', session))).statusCode).toBe(200);
});
it('correo coincidente no crea ni vincula identidades; requiere autorización exacta', async () => {
  const selected = { ...identity, email: account.email };
  await authorize(account.id, selected.email);
  expect((await complete('login', await challenge('login'), selected)).statusCode).toBe(403);
  expect((await complete('link', await challenge('link', await local()), identity)).statusCode).toBe(403);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(0);
});
it('rechaza vincular un subject declarado sin credencial Google', async () => {
  await authorize();
  const session = await local();
  expect((await request('/google/link', { sub: 'unverified-foreign-sub' }, session)).statusCode).toBe(400);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(0);
  expect((await request('/session', undefined, session)).statusCode).toBe(200);
});
it('el perfil es privado, conserva foto al vincular y la actualiza al entrar con Google', async () => {
  expect((await request('/profile')).statusCode).toBe(401);
  await authorize();
  const session = await local();
  const initial = await request('/profile', undefined, session);
  expect(Value.Check(ProfileResponseSchema, initial.json())).toBe(true);
  expect(initial.json().data.google).toMatchObject({ linked: false, pictureUrl: null });
  const selected = { ...identity, pictureUrl: 'https://lh3.googleusercontent.com/a/fictitious' };
  expect((await complete('link', await challenge('link', session), selected)).statusCode).toBe(200);
  expect((await request('/profile', undefined, session)).json().data.google).toEqual({ enabled: true, linked: true, email: identity.email, pictureUrl: selected.pictureUrl });
  const other = await local(credentials[1]!);
  expect((await request('/profile', undefined, other)).json().data.google).toMatchObject({ linked: false, pictureUrl: null, email: null });
  const updated = { ...selected, pictureUrl: 'https://lh3.googleusercontent.com/a/updated' };
  const login = await complete('login', await challenge('login'), updated);
  const response = await request('/profile', undefined, cookie(login, 'cenit_session'));
  expect(response.json().data.google.pictureUrl).toBe(updated.pictureUrl);
  await expect(pool.query('UPDATE cenit.google_identities SET picture_url=$2 WHERE account_id=$1', [account.id, 'https://example.invalid/photo'])).rejects.toMatchObject({ code: '23514' });
  expect((await request('/profile', undefined, session)).json().data.google.pictureUrl).toBe(updated.pictureUrl);
});
it('rechaza replay, nonce ajeno, falta de cookie y desafío vencido', async () => {
  const attempt = await challenge('login');
  expect((await request('/google/login', { credential: '{}' })).statusCode).toBe(401);
  expect((await complete('login', { ...attempt, nonce: 'b'.repeat(64) })).statusCode).toBe(401);
  expect((await complete('login', attempt)).statusCode).toBe(401);
  const expired = await challenge('login'); now = new Date(now.getTime() + 300000);
  expect((await complete('login', expired)).statusCode).toBe(401);
});
it('desafío ligado a cuenta/sesión y propósito, incluso después de logout', async () => {
  await authorize();
  const session = await local();
  const attempt = await challenge('link', session);
  expect((await complete('login', attempt)).statusCode).toBe(401);
  const pending = await challenge('link', session);
  await auth.logout(session.split('=')[1]);
  expect((await complete('link', pending)).statusCode).toBe(401);
  const other = await local(credentials[1]!);
  const switched = await challenge('link', await local());
  switched.cookie = switched.cookie.replace(/cenit_session=[^;]+/, other);
  expect((await complete('link', switched)).statusCode).toBe(401);
});
it('dos usos simultáneos del desafío producen una sola vinculación', async () => {
  await authorize();
  const attempt = await challenge('link', await local());
  const responses = await Promise.all([complete('link', attempt), complete('link', attempt)]);
  expect(responses.map(r => r.statusCode).sort()).toEqual([200, 401]);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(1);
});
it('sub único entre cuentas, vínculos concurrentes y reemplazo rechazado', async () => {
  const other = credentials[1]!;
  await authorize(); await authorize(other.id, 'other@ucn.cl');
  const results = await Promise.all([
    complete('link', await challenge('link', await local())),
    complete('link', await challenge('link', await local(other)), { ...identity, email: 'other@ucn.cl' }),
  ]);
  expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(1);
});
it('acceso Google rota sesión, conserva rol y vence exactamente a las dos horas sin actividad extensible', async () => {
  await authorize();
  const previous = await local();
  await complete('link', await challenge('link', previous));
  const response = await complete('login', await challenge('login', previous));
  expect(response.statusCode).toBe(200); expect(Value.Check(SessionResponseSchema, response.json())).toBe(true);
  expect(response.headers['cache-control']).toBe('no-store');
  const session = cookie(response, 'cenit_session');
  expect(response.cookies.find(c => c.name === 'cenit_session')).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', maxAge: 7200 });
  expect(response.json().data.account.role).toBe(account.role);
  expect(await auth.session(previous.split('=')[1])).toBeNull();
  expect((await request('/google/challenge', { purpose: 'link' }, session)).statusCode).toBe(401);
  now = new Date(now.getTime() + 7199000); expect((await request('/session', undefined, session)).statusCode).toBe(200);
  now = new Date(now.getTime() + 1000); expect((await request('/session', undefined, session)).statusCode).toBe(401);
});
it('revocar autorización invalida todas las sesiones y conserva la contraseña local', async () => {
  await authorize(); const session = await local();
  await complete('link', await challenge('link', session));
  const google = await complete('login', await challenge('login'));
  await configureGoogleAuthorizations(pool, [{ accountId: account.id, googleEmail: identity.email }], 'revoke');
  expect((await request('/session', undefined, cookie(google, 'cenit_session'))).statusCode).toBe(401);
  expect((await request('/session', undefined, session)).statusCode).toBe(401);
  expect((await request('/session', undefined, await local())).statusCode).toBe(200);
  expect((await complete('login', await challenge('login'))).statusCode).toBe(403);
});
it('los tres roles conservan sus permisos y logout revoca también la sesión Google', async () => {
  for (const [index, selected] of credentials.entries()) {
    const googleIdentity = { sub: `role-${index}`, email: `role-${index}@ucn.cl` };
    await authorize(selected.id, googleIdentity.email);
    expect((await complete('link', await challenge('link', await local(selected)), googleIdentity)).statusCode).toBe(200);
    const response = await complete('login', await challenge('login'), googleIdentity);
    expect(response.statusCode).toBe(200);
    expect(response.json().data.account).toMatchObject({ id: selected.id, role: selected.role, email: selected.email });
    const session = cookie(response, 'cenit_session');
    const plans = await app.inject({ url: '/api/v1/academic/plans', headers: { cookie: session } });
    expect(plans.statusCode).toBe(selected.role === 'administrativo' ? 403 : 200);
    const logout = await request('/logout', {}, session);
    expect(logout.statusCode).toBe(204);
    expect(logout.cookies.find(c => c.name === 'cenit_google_challenge')).toMatchObject({ maxAge: 0, path: '/api/v1/auth/google' });
    expect((await request('/session', undefined, session)).statusCode).toBe(401);
  }
});
it('FK, correo y subject únicos y desafíos restringidos en PostgreSQL', async () => {
  await expect(pool.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)', ['ffffffff-ffff-ffff-ffff-ffffffffffff', identity.email])).rejects.toMatchObject({ code: '23503' });
  await expect(pool.query('INSERT INTO cenit.google_authorizations(account_id,email) VALUES($1,$2)', [account.id, 'Upper@cenit.invalid'])).rejects.toMatchObject({ code: '23514' });
  await authorize();
  await expect(authorize(credentials[1]!.id, identity.email)).rejects.toMatchObject({ code: '23505' });
  await expect(pool.query('INSERT INTO cenit.google_identities(account_id,subject) VALUES($1,$2)', [account.id, ''])).rejects.toMatchObject({ code: '23514' });
  await expect(pool.query(`INSERT INTO cenit.google_challenges(token_hash,nonce_hash,purpose,created_at,expires_at)
    VALUES($1,$2,'link',$3,$4)`, ['a'.repeat(64), 'b'.repeat(64), now, new Date(now.getTime() + 300000)])).rejects.toMatchObject({ code: '23514' });
});
it('el comando compilado aplica y revoca el archivo privado explícitamente', async () => {
  const dir = resolve('tmp/google-auth-tests', suffix);
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, 'authorizations.json'), urlFile = resolve(dir, 'operator-url');
  writeFileSync(file, JSON.stringify([{ accountId: account.id, googleEmail: identity.email }]), { mode: 0o600 });
  writeFileSync(urlFile, connection(databases[0]!, true), { mode: 0o600 });
  try {
    for (const action of ['authorize', 'revoke']) {
      const output = execFileSync(process.execPath, ['dist/operations/db/seeds/google-authorizations.js', action, file], {
        env: { ...process.env, DATABASE_URL_FILE: urlFile }, encoding: 'utf8', stdio: 'pipe',
      });
      expect(output).not.toContain(identity.email);
      expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_authorizations')).rows[0].n).toBe(1);
      expect((await pool.query('SELECT google_access_enabled AS enabled FROM cenit.accounts WHERE id=$1',[account.id])).rows[0].enabled).toBe(action === 'authorize');
    }
  } finally { unlinkSync(file); unlinkSync(urlFile); }
});
it('lista blanca transaccional revierte un lote inválido y la cuenta inactiva no entra', async () => {
  await expect(configureGoogleAuthorizations(pool, [{ accountId: account.id, googleEmail: identity.email }, { accountId: 'ffffffff-ffff-ffff-ffff-ffffffffffff', googleEmail: 'other@ucn.cl' }], 'authorize')).rejects.toThrow();
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_authorizations')).rows[0].n).toBe(0);
  await authorize(); await complete('link', await challenge('link', await local()));
  await pool.query('UPDATE cenit.accounts SET active=false WHERE id=$1', [account.id]);
  try { expect((await complete('login', await challenge('login'))).statusCode).toBe(403); }
  finally { await pool.query('UPDATE cenit.accounts SET active=true WHERE id=$1', [account.id]); }
});

it('primer ingreso directo y concurrente vincula una vez y conserva el rol sin sesión local', async () => {
  await authorize();
  const attempts=await Promise.all([challenge('login'),challenge('login')]);
  const responses=await Promise.all(attempts.map(attempt=>complete('login',attempt)));
  expect(responses.map(r=>r.statusCode)).toEqual([200,200]);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(1);
  for(const response of responses) expect(response.json().data.account).toMatchObject({id:account.id,role:account.role});
  expect((await complete('login',await challenge('login'),{...identity,sub:'another-subject'})).statusCode).toBe(409);
});
it('dominio permitido sin autorización no crea cuenta ni identidad', async () => {
  const before=(await pool.query('SELECT count(*)::int AS n FROM cenit.accounts')).rows[0].n;
  expect((await complete('login',await challenge('login'))).statusCode).toBe(403);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.accounts')).rows[0].n).toBe(before);
  expect((await pool.query('SELECT count(*)::int AS n FROM cenit.google_identities')).rows[0].n).toBe(0);
});
const adminCredential=credentials[2]!;
async function administrator() {
  await bootstrapAdministrator(pool,adminCredential.id);
  return local(adminCredential);
}
const usersRequest=(method:'GET'|'POST'|'PATCH',path:string,session?:string,payload?:object,suppliedOrigin:string|null=origin)=>app.inject({
  method,url:`/api/v1/users/${path}`,headers:{...(session?{cookie:session}:{}),...(suppliedOrigin?{origin:suppliedOrigin}:{})},
  ...(payload?{payload}:{}),remoteAddress:'198.51.100.100',
});
const newUser=(session:string,email='new@ucn.cl',role:'docente'|'administrador'|'administrativo'='docente')=>usersRequest('POST','',session,{name:'Persona ficticia',email,role});
const updateUser=(session:string,user:import('../../packages/contracts/src/auth/index.js').ManagedUser,changes:object={})=>usersRequest('PATCH',user.id,session,{name:user.name,role:user.role,active:user.active,googleEnabled:user.googleEnabled,expectedVersion:user.version,...changes});
it('usuarios exige sesión y nuevo rol; rechaza otros roles en listado y escrituras', async () => {
  expect((await usersRequest('GET','')).statusCode).toBe(401);
  for(const c of credentials) {
    const session=await local(c);
    expect((await usersRequest('GET','',session)).statusCode).toBe(403);
    expect((await usersRequest('POST','',session,{name:'Ficticio',email:'fake@ucn.cl',role:'docente'})).statusCode).toBe(403);
    expect((await usersRequest('PATCH',account.id,session,{})).statusCode).toBe(403);
  }
});
it('bootstrap explícito es repetible, conserva contraseña y no promueve otra cuenta ni estudiante', async () => {
  const old=await local(adminCredential);
  const password=(await pool.query('SELECT password_hash FROM cenit.accounts WHERE id=$1',[adminCredential.id])).rows[0].password_hash;
  await bootstrapAdministrator(pool,adminCredential.id); await bootstrapAdministrator(pool,adminCredential.id);
  await prepareDemoAccounts(pool,credentials);
  expect((await pool.query('SELECT role FROM cenit.accounts WHERE id=$1',[adminCredential.id])).rows[0].role).toBe('administrador');
  expect((await request('/session',undefined,old)).statusCode).toBe(401);
  expect((await pool.query('SELECT password_hash FROM cenit.accounts WHERE id=$1',[adminCredential.id])).rows[0].password_hash).toBe(password);
  await expect(bootstrapAdministrator(pool,account.id)).rejects.toThrow();
  await expect(bootstrapAdministrator(pool,credentials[1]!.id)).rejects.toThrow();
});
it('alta manual Google-only y primer ingreso real del servicio, sin contraseña ficticia', async () => {
  const session=await administrator();
  const response=await newUser(session); expect(response.statusCode).toBe(201);
  const user=response.json().data;
  expect(user).toMatchObject({role:'docente',googleEnabled:true,googleLinked:false,active:true});
  expect((await pool.query('SELECT password_hash FROM cenit.accounts WHERE id=$1',[user.id])).rows[0].password_hash).toBeNull();
  const login=await complete('login',await challenge('login'),{sub:'new-user-sub',email:user.googleEmail});
  expect(login.statusCode).toBe(200); expect(login.json().data.account.id).toBe(user.id);
  const denied=await request('/login',{email:user.email,password:'any-fictitious-input'});
  expect(denied.statusCode).toBe(401);
  expect((await newUser(session)).statusCode).toBe(409);
  expect((await newUser(session,'outside@gmail.com')).statusCode).toBe(400);
  expect((await usersRequest('POST','',session,{name:'Estudiante',email:'student@alumnos.ucn.cl',role:'estudiante'})).json().data).toMatchObject({role:'estudiante',hasHistory:false});
});
it('listado privado busca correo Google legado y filtra estado/rol, con paginación validada', async () => {
  await authorize(); const session=await administrator();
  const response=await usersRequest('GET','?q=authorized%40ucn.cl&role=docente&status=active&page=1',session);
  expect(response.statusCode).toBe(200);expect(response.json().total).toBe(1);expect(response.json().data[0].id).toBe(account.id);
  expect(JSON.stringify(response.json())).not.toContain('password');
  expect((await usersRequest('GET','?page=0',session)).statusCode).toBe(400);
  expect((await usersRequest('GET','?role=unknown',session)).statusCode).toBe(400);
  expect((await newUser(session,identity.email)).statusCode).toBe(409);
  expect((await usersRequest('POST','',session,{name:' ',email:'blank@ucn.cl',role:'docente'})).statusCode).toBe(400);
});
it('Origin, esquema y conflictos de edición se verifican antes de cambiar la cuenta', async () => {
  const session=await administrator(), created=await newUser(session); const user=created.json().data;
  expect((await usersRequest('PATCH',user.id,session,{name:'No permitido'},'https://foreign.invalid')).statusCode).toBe(403);
  expect((await usersRequest('PATCH',user.id,session,{name:'No permitido'},null)).statusCode).toBe(403);
  expect((await updateUser(session,user,{email:'overwrite@ucn.cl'})).statusCode).toBe(400);
  const responses=await Promise.all([updateUser(session,user,{name:'Primera revisión'}),updateUser(session,user,{name:'Segunda revisión'})]);
  expect(responses.map(r=>r.statusCode).sort()).toEqual([200,409]);
});
it('retirar Google revoca todas las sesiones, conserva identidad y correo legado; reactivar no reasigna', async () => {
  await authorize(); const localSession=await local();
  const google=await complete('login',await challenge('login'));
  const session=await administrator();
  const user=(await usersRequest('GET','?q=authorized%40ucn.cl',session)).json().data[0];
  expect((await updateUser(session,user,{googleEnabled:false})).statusCode).toBe(200);
  expect((await request('/session',undefined,localSession)).statusCode).toBe(401);
  expect((await request('/session',undefined,cookie(google,'cenit_session'))).statusCode).toBe(401);
  expect((await complete('login',await challenge('login'))).statusCode).toBe(403);
  const disabled=(await usersRequest('GET','?q=authorized%40ucn.cl',session)).json().data[0];
  expect(disabled).toMatchObject({googleEmail:identity.email,googleLinked:true,googleEnabled:false});
  expect((await updateUser(session,disabled,{googleEnabled:true})).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'))).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'),{...identity,sub:'other-identity'})).statusCode).toBe(409);
});
it('un estudiante con historial conserva su rol; propio rol y estado no se cambian', async () => {
  const session=await administrator();
  const list=(await usersRequest('GET','',session)).json().data;
  const student=list.find((row:{role:string})=>row.role==='estudiante'),self=list.find((row:{id:string})=>row.id===adminCredential.id);
  const changed=await updateUser(session,student,{role:'docente'});expect(changed.statusCode).toBe(200);
  const back=await updateUser(session,changed.json().data,{role:'estudiante'});expect(back.statusCode).toBe(200);
  Object.assign(student,back.json().data);
  await pool.query("INSERT INTO cenit.academic_students(id,account_id,name,rut,rut_search) VALUES('00000000-0000-4000-8000-0000000000bb',$1,'Estudiante','20.123.456-5','20123456-5')",[student.id]);
  try { expect((await updateUser(session,student,{role:'docente'})).json().error.code).toBe('STUDENT_ROLE_FIXED'); }
  finally { await pool.query("DELETE FROM cenit.academic_students WHERE id='00000000-0000-4000-8000-0000000000bb'"); }
  expect((await updateUser(session,self,{role:'docente'})).statusCode).toBe(409);
  expect((await updateUser(session,self,{active:false})).statusCode).toBe(409);
  expect((await updateUser(session,student,{name:'Estudiante revisado',googleEnabled:false})).statusCode).toBe(200);
});
it('dos administradores no pueden desactivar al otro simultáneamente dejando cero administradores', async () => {
  const first=await administrator();
  const created=await newUser(first,'second@ucn.cl','administrador'); const second=created.json().data;
  const secondLogin=await complete('login',await challenge('login'),{sub:'second-admin',email:second.googleEmail});
  const session=cookie(secondLogin,'cenit_session');
  const firstUser=(await usersRequest('GET',`?q=${encodeURIComponent(adminCredential.email)}`,first)).json().data[0];
  const secondUser=(await usersRequest('GET','?q=second%40ucn.cl',first)).json().data[0];
  const results=await Promise.all([updateUser(first,secondUser,{active:false}),updateUser(session,firstUser,{active:false})]);
  expect(results.filter(r=>r.statusCode===200)).toHaveLength(1);
  expect(results.filter(r=>[401,403].includes(r.statusCode))).toHaveLength(1);
  expect((await pool.query("SELECT count(*)::int AS n FROM cenit.accounts WHERE role='administrador' AND active")).rows[0].n).toBe(1);
});
it('administrador consulta catálogo e historiales; docente y estudiante conservan sus límites', async () => {
  const session=await administrator();
  const get=(path:string,cookie:string)=>app.inject({url:`/api/v1/academic${path}`,headers:{cookie}});
  expect((await get('/plans',session)).statusCode).toBe(200);
  expect((await get('/students?page=1&pageSize=20',session)).statusCode).toBe(200);
  expect((await get('/students/10000000-0000-4000-8000-000000000001/progress',session)).statusCode).toBe(404);
  // No tiene avance propio: consulta el de otros, igual que un docente.
  expect((await get('/me/progress',session)).statusCode).toBe(403);
  expect((await get('/students?page=1&pageSize=20',await local(credentials[1]!))).statusCode).toBe(403);
});

const policyRequest=(method:'GET'|'POST'|'PUT',path:string,session?:string,payload?:object,suppliedOrigin:string|null=origin)=>app.inject({
  method,url:`/api/v1/access-policy${path}`,headers:{...(session?{cookie:session}:{}),...(suppliedOrigin?{origin:suppliedOrigin}:{})},
  ...(payload?{payload}:{}),remoteAddress:`198.51.101.${counter++%250}`,
});
const setStudents=(session:string,allowed:boolean,autoCreate:boolean)=>policyRequest('PUT','/domains/alumnos.ucn.cl',session,{allowed,autoCreate});
const newcomer={sub:'newcomer',email:'nueva.persona@alumnos.ucn.cl',name:'Nueva Persona'};
it('Ingreso UCN: sólo administrador, Origin exacto y sin altas automáticas de fábrica', async () => {
  expect((await policyRequest('GET','')).statusCode).toBe(401);
  for(const c of credentials) expect((await policyRequest('GET','',await local(c))).statusCode).toBe(403);
  const session=await administrator();
  expect((await policyRequest('GET','',session)).json().data).toEqual({emails:[],domains:['alumnos.ucn.cl','ucn.cl','ce.ucn.cl'].map(domain=>({domain,allowed:true,autoCreate:false}))});
  expect((await policyRequest('PUT','/domains/alumnos.ucn.cl',session,{allowed:true,autoCreate:true},'https://foreign.invalid')).statusCode).toBe(403);
  expect((await policyRequest('PUT','/domains/ucn.cl',session,{allowed:true,autoCreate:true})).statusCode).toBe(400);
  expect((await setStudents(session,false,true)).statusCode).toBe(400);
  expect((await policyRequest('PUT','/domains/gmail.com',session,{allowed:true,autoCreate:false})).statusCode).toBe(400);
  expect((await complete('login',await challenge('login'),newcomer)).statusCode).toBe(403);
});
it('un estudiante nuevo obtiene su cuenta al entrar; apagarlo no afecta a quien ya la tiene', async () => {
  const session=await administrator();
  expect((await setStudents(session,true,true)).statusCode).toBe(200);
  // Dos primeros ingresos simultáneos crean una sola cuenta.
  const attempts=[await challenge('login'),await challenge('login')];
  const both=await Promise.all(attempts.map(attempt=>complete('login',attempt,newcomer)));
  expect(both.map(r=>r.statusCode)).toEqual([200,200]);
  expect(both[0]!.json().data.account).toMatchObject({email:newcomer.email,name:'Nueva Persona',role:'estudiante'});
  const user=(await usersRequest('GET','?status=withoutHistory&q=nueva.persona',session)).json();
  expect(user.total).toBe(1);expect(user.data[0]).toMatchObject({googleLinked:true,hasHistory:false,active:true});
  // Sólo el dominio de estudiantes crea cuentas.
  for(const email of ['nueva@ucn.cl','nueva@ce.ucn.cl','nueva@gmail.com','nueva@falso.alumnos.ucn.cl']) expect((await complete('login',await challenge('login'),{sub:`x-${email.length}`,email})).statusCode).toBe(403);
  expect((await setStudents(session,true,false)).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'),newcomer)).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'),{sub:'late',email:'tarde@alumnos.ucn.cl'})).statusCode).toBe(403);
  // Deshabilitada no se vuelve a crear, aunque el alta automática siga encendida.
  await setStudents(session,true,true);
  const current=(await usersRequest('GET','?q=nueva.persona',session)).json().data[0];
  expect((await updateUser(session,current,{active:false})).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'),newcomer)).statusCode).toBe(403);
});
it('el alta automática no toma una cuenta local existente con el mismo correo', async () => {
  const session=await administrator(); await setStudents(session,true,true);
  await pool.query("INSERT INTO cenit.accounts(id,email,name,role) VALUES('00000000-0000-4000-8000-0000000000aa','previa@alumnos.ucn.cl','Cuenta previa','administrativo')");
  expect((await complete('login',await challenge('login'),{sub:'previa',email:'previa@alumnos.ucn.cl'})).statusCode).toBe(403);
});
it('cerrar un dominio corta sus sesiones Google y el administrador no puede quitarse su propio ingreso', async () => {
  const session=await administrator(); await setStudents(session,true,true);
  const student=cookie(await complete('login',await challenge('login'),newcomer),'cenit_session');
  expect((await setStudents(session,false,false)).statusCode).toBe(200);
  expect((await request('/session',undefined,student)).statusCode).toBe(401);
  expect((await complete('login',await challenge('login'),newcomer)).statusCode).toBe(403);
  // Correo externo: autorizarlo, crear su cuenta de administración y usarla.
  expect((await newUser(session,'admin.externo@gmail.com','administrador')).statusCode).toBe(400);
  expect((await policyRequest('POST','/emails',session,{email:' Admin.Externo@gmail.com '})).statusCode).toBe(400);
  expect((await policyRequest('POST','/emails',session,{email:'Admin.Externo@gmail.com'})).json().data.emails).toEqual([{email:'admin.externo@gmail.com',hasAccount:false,own:false}]);
  expect((await policyRequest('POST','/emails',session,{email:'otra@ucn.cl'})).statusCode).toBe(400);
  expect((await newUser(session,'admin.externo@gmail.com','administrador')).statusCode).toBe(201);
  const external=cookie(await complete('login',await challenge('login'),{sub:'externo',email:'admin.externo@gmail.com'}),'cenit_session');
  expect((await policyRequest('GET','',external)).json().data.emails).toEqual([{email:'admin.externo@gmail.com',hasAccount:true,own:true}]);
  const denied=await policyRequest('POST','/emails/remove',external,{email:'admin.externo@gmail.com'});
  expect(denied.statusCode).toBe(409);expect(denied.json().error.code).toBe('SELF_GOOGLE_ACCESS');
  expect((await policyRequest('POST','/emails/remove',session,{email:'admin.externo@gmail.com'})).statusCode).toBe(200);
  expect((await request('/session',undefined,external)).statusCode).toBe(401);
});
it('resumen de cuentas: coincide con los filtros por rol, muestra pocas personas y es sólo del administrador', async () => {
  const users = new UsersRepository(pool), summary = await users.summary();
  for (const role of ['estudiante', 'docente', 'administrativo', 'administrador'] as const) {
    expect(summary.roles[role]).toBe((await users.list({ role })).total);
    expect(summary.people.filter(person => person.role === role)).toHaveLength(Math.min(4, summary.roles[role]));
  }
  expect(summary.total).toBe((await users.list({})).total);
  expect(Object.values(summary.roles).reduce((sum, value) => sum + value, 0)).toBe(summary.total);
  expect(summary.domains.reduce((sum, item) => sum + item.accounts, 0)).toBe(summary.total);
  expect(new Set(summary.recent.map(item => item.id)).size).toBe(summary.recent.length);
  expect((await app.inject({ url: '/api/v1/users/summary' })).statusCode).toBe(401);
});
it('cambio en grupo: se aplica a todas las cuentas o a ninguna', async () => {
  const session=await administrator();
  const one=(await newUser(session,'uno@ucn.cl')).json().data,two=(await newUser(session,'dos@ucn.cl')).json().data;
  const bulk=(users:{id:string;version:number}[],change:object)=>usersRequest('PATCH','',session,{users:users.map(u=>({id:u.id,expectedVersion:u.version})),...change});
  const saved=await bulk([one,two],{active:false});
  expect(saved.statusCode).toBe(200);expect(saved.json().data.map((u:{active:boolean})=>u.active)).toEqual([false,false]);
  const next=saved.json().data;
  expect((await bulk([next[0],two],{active:true})).statusCode).toBe(409);
  const self=(await usersRequest('GET',`?q=${encodeURIComponent(adminCredential.email)}`,session)).json().data[0];
  expect((await bulk([next[0],self],{role:'administrativo'})).statusCode).toBe(409);
  expect((await usersRequest('GET','?status=inactive',session)).json().total).toBe(2);
  expect((await bulk([next[0],next[0]],{active:true})).statusCode).toBe(400);
  expect((await bulk([next[0]],{})).statusCode).toBe(400);
  expect((await bulk(next,{role:'administrativo'})).json().data.map((u:{role:string})=>u.role)).toEqual(['administrativo','administrativo']);
});

it('correo personal explícito sólo local; la sesión no funciona al pasar a política de despliegue', async () => {
  const email='persona-ficticia@gmail.com'; await authorize(account.id,email);
  const localAuth=new AuthService(new AuthRepository(pool),()=>now,readGoogleEmailPolicy({APP_ENV:'test',AUTH_ALLOWED_ORIGINS:origin,AUTH_GOOGLE_LOCAL_EMAILS:email}));
  const signed=await localAuth.loginGoogle({sub:'local-personal',email});
  expect((await localAuth.session(signed.token))?.data.account.id).toBe(account.id);
  expect(await auth.session(signed.token)).toBeNull();
  await expect(auth.loginGoogle({sub:'local-personal',email})).rejects.toMatchObject({status:403});
});
it('cambiar rol o desactivar revoca sesiones; reactivar conserva el vínculo y el rol actualizado', async () => {
  const session=await administrator();
  const user=(await newUser(session)).json().data;
  const identity={sub:'changed-role',email:user.googleEmail};
  const signed=await complete('login',await challenge('login'),identity);
  const current=(await usersRequest('GET','?q=new%40ucn.cl',session)).json().data[0];
  const updated=await updateUser(session,current,{role:'administrativo'});expect(updated.statusCode).toBe(200);
  expect((await request('/session',undefined,cookie(signed,'cenit_session'))).statusCode).toBe(401);
  const next=await complete('login',await challenge('login'),identity);expect(next.json().data.account.role).toBe('administrativo');
  const deactivated=await updateUser(session,updated.json().data,{active:false});expect(deactivated.statusCode).toBe(200);
  expect((await request('/session',undefined,cookie(next,'cenit_session'))).statusCode).toBe(401);
  expect((await complete('login',await challenge('login'),identity)).statusCode).toBe(403);
  expect((await updateUser(session,deactivated.json().data,{active:true})).statusCode).toBe(200);
  expect((await complete('login',await challenge('login'),identity)).statusCode).toBe(200);
});

it('una cuenta administradora Google-only no retira su propio único acceso', async () => {
  const first=await administrator();
  const user=(await newUser(first,'google-admin@ucn.cl','administrador')).json().data;
  const signed=await complete('login',await challenge('login'),{sub:'google-only-admin',email:user.googleEmail});
  const session=cookie(signed,'cenit_session');
  const current=(await usersRequest('GET','?q=google-admin%40ucn.cl',session)).json().data[0];
  const response=await updateUser(session,current,{googleEnabled:false});
  expect(response.statusCode).toBe(409); expect(response.json().error.code).toBe('SELF_GOOGLE_ACCESS');
  expect((await request('/session',undefined,session)).statusCode).toBe(200);
});

it('administrador accede a Compras, Bienes y Personal sin conceder esos permisos a docente', async () => {
  const session=await administrator();
  const expanded=crearAplicacionApi({repositorioAcademico: new AcademicRepository(pool),purchases:new PurchaseRepository(pool),assets:new RepositorioBienes(pool),auth:{service:auth,config:{allowedOrigins:[origin],cookieSecure:true}}});
  try {
    for(const url of ['/api/v1/purchases/summary','/api/v1/assets/summary']) {
      expect((await expanded.inject({url,headers:{cookie:session}})).statusCode).toBe(200);
      expect((await expanded.inject({url,headers:{cookie:await local(account)}})).statusCode).toBe(403);
    }
    for(const path of ['service-commissions','leave-requests']) {
      const response=await expanded.inject({method:'POST',url:`/api/v1/personnel/${path}/pdf`,headers:{cookie:session,origin},payload:{}});
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('VALIDATION_ERROR');
    }
  } finally {await expanded.close();}
});

const catalogRequest=(method:'GET'|'POST'|'PUT'|'DELETE',path:string,session?:string,payload?:object,suppliedOrigin:string|null=origin)=>app.inject({
  method,url:`/api/v1/academic/catalogs/${path}`,headers:{...(session?{cookie:session}:{}),...(suppliedOrigin?{origin:suppliedOrigin}:{})},
  ...(payload?{payload}:{}),remoteAddress:`198.51.102.${counter++%250}`,
});
const catalogPath=(item:EditableCatalog)=>`${item.planId}/${item.version}`;
const draftBody=(item:EditableCatalog,changes:Partial<EditableCatalog>={})=>{ const {name,label,courses,relations}={...item,...changes}; return {expectedRevision:item.revision,name,label,courses,relations}; };
const newCourse=(code:string,name:string,semester:number):EditableCatalog['courses'][number]=>({code,codeKind:'internal',officialCode:null,name,semester,semesterEnd:semester,credits:5.5,displayOrder:1,prerequisites:{kind:'pending',description:'Requisitos por confirmar.'}});
it('mallas: sólo el administrador las edita y exige Origin', async () => {
  expect((await catalogRequest('GET','')).statusCode).toBe(401);
  for(const other of [credentials[0]!,credentials[1]!]) expect((await catalogRequest('GET','',await local(other))).statusCode).toBe(403);
  const session=await administrator();
  expect((await catalogRequest('GET','',session)).statusCode).toBe(200);
  expect((await catalogRequest('POST','',session,{name:'Carrera ficticia',label:'Malla 1'},'https://foreign.invalid')).statusCode).toBe(403);
  expect((await catalogRequest('POST','',await local(credentials[0]!),{name:'Carrera ficticia',label:'Malla 1'})).statusCode).toBe(403);
});
it('mallas: se crean a mano, se publican, se editan publicadas y se ocultan', async () => {
  const session=await administrator();
  const created=await catalogRequest('POST','',session,{name:'Carrera Ficticia',label:'Malla de prueba'});
  expect(created.statusCode).toBe(201);
  let item:EditableCatalog=created.json().data;
  expect(item).toMatchObject({planId:'carrera-ficticia',version:'malla-de-prueba',status:'draft',revision:1,courses:[]});
  expect((await catalogRequest('POST','',session,{name:'carrera ficticia',label:'Malla de prueba'})).statusCode).toBe(409);
  const path=catalogPath(item),put=async(payload:object,suffix='')=>catalogRequest('PUT',`${path}${suffix}`,session,payload);
  expect((await put({expectedRevision:1,status:'published'},'/status')).statusCode).toBe(400);
  const courses=[newCourse('RAMO-001','Uno',1),newCourse('RAMO-002','Dos',2)];
  courses[1]!.prerequisites={kind:'course',code:'RAMO-001'};
  const relations=[{fromCode:'RAMO-001',toCode:'RAMO-002'}];
  item=(await put(draftBody(item,{courses,relations}))).json().data;
  expect(item).toMatchObject({revision:2,relations}); expect(item.courses.map(course=>course.name)).toEqual(['Uno','Dos']);
  // Quien no es administrador no ve el borrador.
  const docente=await local(credentials[0]!),plans=async()=>JSON.stringify((await app.inject({url:'/api/v1/academic/plans',headers:{cookie:docente}})).json());
  expect(await plans()).not.toContain('carrera-ficticia');
  item=(await put({expectedRevision:2,status:'published'},'/status')).json().data;
  expect(item).toMatchObject({status:'published',revision:3}); expect(await plans()).toContain('Malla de prueba');
  // Publicada: cambia nombres y orden; un círculo o una referencia inexistente no dejan rastro.
  const renamed=[{...item.courses[1]!,name:'Dos corregido'},item.courses[0]!];
  item=(await put(draftBody(item,{name:'Carrera Renombrada',courses:renamed}))).json().data;
  expect(item).toMatchObject({name:'Carrera Renombrada',revision:4}); expect(item.courses.map(course=>course.name)).toEqual(['Dos corregido','Uno']);
  const shown=(await app.inject({url:`/api/v1/academic/plans/${item.planId}/versions/${item.version}`,headers:{cookie:docente}})).json();
  expect(JSON.stringify(shown)).toContain('Dos corregido');
  const circle=item.courses.map(course=>course.code==='RAMO-001'?{...course,prerequisites:{kind:'course' as const,code:'RAMO-002'}}:course);
  expect((await put(draftBody(item,{courses:circle}))).statusCode).toBe(400);
  expect((await put(draftBody(item,{relations:[{fromCode:'NO-EXISTE',toCode:'RAMO-001'}]}))).statusCode).toBe(400);
  expect((await put(draftBody(item,{courses:[],relations:[]}))).statusCode).toBe(400);
  expect((await catalogRequest('GET',path,session)).json().data).toEqual(item);
  expect((await put({...draftBody(item),expectedRevision:3})).statusCode).toBe(409);
  const both=await Promise.all([put(draftBody(item,{label:'Una'})),put(draftBody(item,{label:'Otra'}))]);
  expect(both.map(response=>response.statusCode).sort()).toEqual([200,409]);
  // Fuera de la edición, la base sigue rechazando cambios a lo publicado.
  await expect(pool.query("UPDATE cenit.academic_courses SET name='Directo' WHERE code='RAMO-001'")).rejects.toMatchObject({code:'23514'});
  expect((await catalogRequest('DELETE',path,session,{expectedRevision:5})).statusCode).toBe(409);
  const hidden=await put({expectedRevision:5,status:'draft'},'/status'); expect(hidden.statusCode).toBe(200);
  expect(await plans()).not.toContain('carrera-ficticia');
  expect((await catalogRequest('DELETE',path,session,{expectedRevision:6})).statusCode).toBe(204);
  expect((await catalogRequest('GET',path,session)).statusCode).toBe(404);
  expect((await pool.query("SELECT count(*)::int AS n FROM cenit.academic_plans WHERE id='carrera-ficticia'")).rows[0].n).toBe(0);
});
it('mallas: ningún cambio deja dos iguales a la vista y los mensajes nombran los ramos', async () => {
  const session=await administrator(),create=async(name:string,label:string)=>catalogRequest('POST','',session,{name,label});
  const first:EditableCatalog=(await create('Repetida Uno','Malla 1')).json().data,second:EditableCatalog=(await create('Repetida Dos','Malla 1')).json().data;
  const refused=await catalogRequest('PUT',catalogPath(second),session,draftBody(second,{name:'REPETIDA  uno'}));
  expect(refused.statusCode).toBe(409); expect(refused.json().error).toMatchObject({code:'CATALOG_EXISTS',message:expect.stringContaining('Cambia uno de los dos nombres')});
  // Un nombre que quedó libre se puede volver a usar, con otro identificador.
  expect((await catalogRequest('PUT',catalogPath(first),session,draftBody(first,{label:'Malla vieja'}))).statusCode).toBe(200);
  const reused=await create('Repetida Uno','Malla 1');
  expect(reused.statusCode).toBe(201); expect(reused.json().data.planId).toBe(first.planId); expect(reused.json().data.version).not.toBe(first.version);
  const courses=[newCourse('RAMO-001','Uno',1),newCourse('RAMO-002','Dos',2)];
  courses[0]!.prerequisites={kind:'course',code:'RAMO-002'}; courses[1]!.prerequisites={kind:'course',code:'RAMO-001'};
  const circle=await catalogRequest('PUT',catalogPath(second),session,draftBody(second,{courses}));
  expect(circle.statusCode).toBe(400); expect(circle.json().error.message).toMatch(/«Uno».+«Dos».+se piden entre sí|«Dos».+«Uno».+se piden entre sí/);
});
it('un carácter nulo en la búsqueda es un dato inválido', async () => {
  expect((await usersRequest('GET','?q=%00',await administrator())).statusCode).toBe(400);
});
it('mallas: la cargada se renombra completa y se copia; los ramos con historial no se quitan', async () => {
  const session=await administrator(),source=readCatalog('catalogs/academic/nutricion-diagrama-r2.json');
  await loadCatalog(pools[0]!,source,true);
  const path=`${source.planId}/${source.version}`;
  let item:EditableCatalog=(await catalogRequest('GET',path,session)).json().data;
  expect(item.courses).toHaveLength(source.courses.length);
  const [first]=item.courses,notes=async()=>(await pool.query('SELECT from_code,to_code,source_id,interpretation,note FROM cenit.academic_prerequisite_edges e JOIN cenit.academic_versions v ON v.id=e.version_id WHERE v.version=$1 ORDER BY 1,2',[source.version])).rows,before=await notes();
  const saved=await catalogRequest('PUT',path,session,draftBody(item,{courses:item.courses.map(course=>course===first?{...course,name:'Ramo renombrado'}:course)}));
  expect(saved.statusCode).toBe(200); item=saved.json().data;
  expect(item.courses[0]!.name).toBe('Ramo renombrado'); expect(await notes()).toEqual(before);
  // Volver a cargar el catálogo de siempre no pisa lo editado.
  expect(await loadCatalog(pools[0]!,source,true)).toBe('unchanged');
  const copy=await catalogRequest('POST','',session,{name:item.name,label:'Copia de prueba',from:{planId:item.planId,version:item.version}});
  expect(copy.statusCode).toBe(201); expect(copy.json().data).toMatchObject({planId:source.planId,status:'draft',courses:item.courses,relations:item.relations});
  const student='30000000-0000-4000-8000-000000000001',enrollment='30000000-0000-4000-8000-000000000002';
  await pool.query("INSERT INTO cenit.academic_students(id,account_id,name,rut,rut_search) VALUES($1,$2,'Estudiante ficticio','99.999.999-9','99999999-9')",[student,credentials[1]!.id]);
  await pool.query('INSERT INTO cenit.academic_enrollments(id,student_id,version_id) SELECT $1,$2,id FROM cenit.academic_versions WHERE version=$3',[enrollment,student,source.version]);
  await pool.query("INSERT INTO cenit.academic_attempts(id,enrollment_id,version_id,course_code,attempt_number,status,grade) SELECT '30000000-0000-4000-8000-000000000003',$1,id,$2,1,'passed',5.5 FROM cenit.academic_versions WHERE version=$3",[enrollment,first!.code,source.version]);
  item=(await catalogRequest('GET',path,session)).json().data;
  expect(item).toMatchObject({students:1,usedCourses:[first!.code]});
  const without=item.courses.filter(course=>course.code!==first!.code).map(course=>({...course,prerequisites:{kind:'none' as const}}));
  const refused=await catalogRequest('PUT',path,session,draftBody(item,{courses:without,relations:[]}));
  expect(refused.statusCode).toBe(409); expect(refused.json().error.code).toBe('COURSE_IN_USE');
  expect((await catalogRequest('PUT',`${path}/status`,session,{expectedRevision:item.revision,status:'draft'})).statusCode).toBe(409);
});

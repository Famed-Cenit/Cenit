import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Value } from '@sinclair/typebox/value';
import { GoogleChallengeResponseSchema, ProfileResponseSchema, SessionResponseSchema } from '../../packages/contracts/src/auth/index.js';
import { buildAcademicApp } from '../../apps/api/src/app.js';
import { PurchaseRepository } from '../../apps/api/src/modules/purchases/repositories/purchases.js';
import { AssetRepository } from '../../apps/api/src/modules/assets/repositories/assets.js';
import { AcademicRepository } from '../../apps/api/src/modules/academic/repositories/academic.js';
import { AuthRepository } from '../../apps/api/src/modules/auth/repositories/auth.js';
import { readGoogleEmailPolicy } from '../../apps/api/src/modules/auth/services/google-policy.js';
import { UsersRepository } from '../../apps/api/src/modules/auth/repositories/users.js';
import { bootstrapAdministrator } from '../../db/seeds/bootstrap-administrator.js';
import { GoogleRepository } from '../../apps/api/src/modules/auth/repositories/google.js';
import { AuthService } from '../../apps/api/src/modules/auth/services/auth.js';
import { GoogleService, googleHash, invalidGoogle } from '../../apps/api/src/modules/auth/services/google.js';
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
let pool: ReturnType<typeof createTestPool>, auth: AuthService, googleRepo: GoogleRepository;
let app: ReturnType<typeof buildAcademicApp>, oldToken: string;
let counter = 1;
function build(enabled = true, basePath = '') {
  return buildAcademicApp({ users: new UsersRepository(pool), repository: new AcademicRepository(pool), auth: { service: auth, config: { allowedOrigins: [origin], cookieSecure: true, basePath },
    google: new GoogleService(enabled ? { enabled: true, clientId } : { enabled: false }, googleRepo, auth, async (credential, hash) => {
      const parsed = JSON.parse(credential);
      if (googleHash(parsed.nonce) !== hash) throw invalidGoogle();
      return { sub: parsed.sub, email: parsed.email, pictureUrl: parsed.pictureUrl ?? null };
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
  auth = new AuthService(new AuthRepository(pool), () => now);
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
it('desafío Google se emite y se limpia dentro del montaje público', async () => {
  const mounted = build(true, '/fasol/cenit');
  try {
    const challenge = await mounted.inject({ method: 'POST', url: '/api/v1/auth/google/challenge', headers: { origin }, payload: { purpose: 'login' } });
    expect(challenge.statusCode).toBe(200);
    expect(challenge.headers['set-cookie']).toContain('Path=/fasol/cenit/api/v1/auth/google;');
    const logout = await mounted.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { origin }, payload: {} });
    expect(logout.statusCode).toBe(204);
    expect(String(logout.headers['set-cookie'])).toContain('Path=/fasol/cenit/api/v1/auth/google;');
    expect(String(logout.headers['set-cookie'])).toContain('Path=/fasol/cenit;');
  } finally { await mounted.close(); }
});

it('disponibilidad, Origin exacto, esquema estricto y límite de intentos', async () => {
  expect((await request('/google')).json()).toEqual({ data: { enabled: true, clientId } });
  expect((await request('/google/challenge', { purpose: 'login' }, undefined, 'https://foreign.invalid')).statusCode).toBe(403);
  expect((await request('/google/challenge', { purpose: 'login', role: 'administrativo' })).statusCode).toBe(400);
  for (let i = 0; i < 10; i++) expect((await request('/google/challenge', { purpose: 'login' }, undefined, origin, '198.51.100.44')).statusCode).toBe(200);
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
  expect((await usersRequest('POST','',session,{name:'Estudiante',email:'student@alumnos.ucn.cl',role:'estudiante'})).statusCode).toBe(400);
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
it('estudiantes conservan rol y vínculos; propio rol y estado no se cambian', async () => {
  const session=await administrator();
  const list=(await usersRequest('GET','',session)).json().data;
  const student=list.find((row:{role:string})=>row.role==='estudiante'),self=list.find((row:{id:string})=>row.id===adminCredential.id);
  expect((await updateUser(session,student,{role:'docente'})).statusCode).toBe(400);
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
it('administrador no accede a catálogo ni historiales académicos', async () => {
  const session=await administrator();
  expect((await app.inject({url:'/api/v1/academic/plans',headers:{cookie:session}})).statusCode).toBe(403);
  expect((await app.inject({url:'/api/v1/academic/me/progress',headers:{cookie:session}})).statusCode).toBe(403);
  const response=await app.inject({url:'/api/v1/academic/students?page=1&pageSize=20',headers:{cookie:session}});
  expect(response.statusCode).toBe(403);
  expect((await app.inject({url:'/api/v1/academic/students/10000000-0000-4000-8000-000000000001/progress',headers:{cookie:session}})).statusCode).toBe(403);
  expect((await app.inject({url:'/api/v1/academic/plans/nutricion-dietetica/versions/diagrama-r2',headers:{cookie:session}})).statusCode).toBe(403);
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
  const expanded=buildAcademicApp({repository:new AcademicRepository(pool),purchases:new PurchaseRepository(pool),assets:new AssetRepository(pool),auth:{service:auth,config:{allowedOrigins:[origin],cookieSecure:true}}});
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

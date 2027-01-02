// Bienes (propuesta general) — carreras y validaciones que sólo PostgreSQL y el servidor compilado pueden demostrar.
// Usa el servidor compilado (`apps/api/dist/server.js`, requiere `npm run build`), una base descartable propia
// y un rol de runtime sin DDL, igual que las pruebas de compras.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { RepositorioBienes } from '../../apps/api/src/modules/bienes/repositories/bienes.js';
import { PurchaseRepository } from '../../apps/api/src/modules/compras/repositories/purchases.js';
import { manualPurchaseExample } from '../../packages/contracts/src/purchases/record-examples.js';
import { createDemoCredentials, prepareDemoAccounts } from '../../db/seeds/auth-demo.js';
import { createTestPool, closeTestPool } from './support/postgres.js';

const suffix = randomBytes(6).toString('hex');
const database = `cenit_assets_${suffix}`;
const runtimeRole = `cenit_assets_app_${suffix}`;
const runtimePassword = randomBytes(24).toString('hex');
const adminUrl = (() => {
  if (process.env.ACADEMIC_TEST_ADMIN_URL_FILE) return readFileSync(process.env.ACADEMIC_TEST_ADMIN_URL_FILE, 'utf8').trim();
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const url = new URL('postgres://127.0.0.1:55432/cenit_demo'); url.username = 'cenit_admin'; url.password = readFileSync('.local/secrets/postgres-password', 'utf8').trim(); return url.toString();
})();
const admin = createTestPool({ connectionString: adminUrl });
let db: Pool;
const dir = resolve('tmp/assets-tests', suffix);
const migratorFile = resolve(dir, 'migrator-url'), runtimeFile = resolve(dir, 'runtime-url');
const credentials = createDemoCredentials();
const account = credentials.find(entry => entry.role === 'administrativo')!;
let base = '', cookie = '';
let child: ChildProcess | undefined;
let stderr = '';

const freePort = async () => {
  const listener = createServer();
  await new Promise<void>(done => listener.listen(0, '127.0.0.1', done));
  const value = (listener.address() as { port: number }).port;
  await new Promise<void>((done, fail) => listener.close(error => error ? fail(error) : done()));
  return value;
};
const api = (path: string, method = 'GET', body?: unknown) => fetch(`${base}/api/v1/assets${path}`, {
  method, headers: { origin: base, cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
});
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

const newPerson = async (name: string) => (await (await api('/people', 'POST', { name, rut: null, unit: 'Docencia', position: null })).json()).data as { id: string };
const assetBody = (description: string, custodianId: string | null = null) => ({
  operationId: randomUUID(), kind: 'equipo', quantity: 1, description, inventoryNumber: null, brand: 'Marca', model: 'Modelo', serialNumber: null, furnitureType: null, material: null,
  dimensions: null, area: null, systemPart: false, wallMounted: false, assembled: false, notes: null, purchaseId: null, unitValue: null, location: 'Docencia', custodianId, registeredOn: today(),
});
const newAsset = async (description: string, custodianId: string | null = null) => {
  const response = await api('/', 'POST', assetBody(description, custodianId));
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string };
};
const loanBody = (borrowerId: string, assetIds: string[]) => ({
  operationId: randomUUID(), borrowerId, loanedOn: today(), dueOn: null, location: null, authorizerName: 'Autoriza Ficticio', authorizerUnit: null, notes: null, assetIds,
});

beforeAll(async () => {
  process.env.APP_ENV = 'test';
  mkdirSync(dir, { recursive: true });
  await admin.query(`CREATE DATABASE ${database}`);
  const url = new URL(adminUrl); url.pathname = `/${database}`;
  db = createTestPool({ connectionString: url.toString() });
  await db.query('CREATE SCHEMA cenit');
  writeFileSync(migratorFile, url.toString(), { mode: 0o600 });
  execFileSync(process.execPath, ['deploy/migrate.cjs'], { env: { ...process.env, DATABASE_URL_FILE: migratorFile }, stdio: 'pipe' });
  await admin.query(`CREATE ROLE ${runtimeRole} LOGIN PASSWORD '${runtimePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  await db.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO ${runtimeRole}; GRANT USAGE ON SCHEMA cenit TO ${runtimeRole};
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA cenit TO ${runtimeRole}; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cenit TO ${runtimeRole};`);
  const runtimeUrl = new URL(url.toString()); runtimeUrl.username = runtimeRole; runtimeUrl.password = runtimePassword;
  writeFileSync(runtimeFile, runtimeUrl.toString(), { mode: 0o600 });
  await prepareDemoAccounts(db, credentials);
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['apps/api/dist/server.js'], {
    env: { ...process.env, DATABASE_URL: '', NODE_ENV: 'production', APP_ENV: 'demo', HOST: '127.0.0.1', PORT: String(port), DATABASE_URL_FILE: runtimeFile, AUTH_COOKIE_SECURE: 'false', AUTH_ALLOWED_ORIGINS: base },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr!.on('data', chunk => { stderr += String(chunk); });
  for (let retry = 0; retry < 150; retry++) {
    if (child.exitCode !== null) throw new Error(`La API terminó antes de estar disponible: ${stderr}`);
    try { if ((await fetch(`${base}/health/ready`, { signal: AbortSignal.timeout(500) })).ok) break; } catch { /* sondeo acotado */ }
    await new Promise(done => setTimeout(done, 100));
  }
  const login = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ email: account.email, password: account.password }) });
  expect(login.status).toBe(200);
  cookie = login.headers.get('set-cookie')!.split(';')[0]!;
});

afterAll(async () => {
  const current = child; child = undefined;
  if (current && current.exitCode === null) { const exited = new Promise<void>(done => current.once('exit', () => done())); current.kill('SIGTERM'); await exited; }
  if (db) await closeTestPool(db);
  await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await admin.query(`DROP ROLE IF EXISTS ${runtimeRole}`);
  await closeTestPool(admin);
  rmSync(dir, { recursive: true, force: true });
});

describe('Bienes: préstamos simultáneos', () => {
  it('de dos préstamos del mismo bien sólo uno se acepta y el inventario no lo duplica', async () => {
    expect((await (await api('/form-options')).json()).data).toEqual({ locations: [], attributes: [], givers: [], authorizers: [] });
    const borrower = await newPerson('Persona ficticia carrera');
    for (let round = 0; round < 5; round++) { // varias rondas: la carrera depende del orden de los bloqueos
      const token = `carrera${randomBytes(4).toString('hex')}`; // palabra única: la búsqueda no distingue «Bien 1» de «Bien 10»
      const asset = await newAsset(`Bien ${token}`);
      const statuses = (await Promise.all([api('/loans', 'POST', loanBody(borrower.id, [asset.id])), api('/loans', 'POST', loanBody(borrower.id, [asset.id]))])).map(response => response.status).sort();
      expect(statuses).toEqual([201, 409]);
      const open = await db.query(`SELECT count(*)::int AS n FROM cenit.asset_loan_items i JOIN cenit.asset_loans l ON l.id = i.loan_id WHERE i.asset_id = $1 AND l.returned_on IS NULL`, [asset.id]);
      expect(open.rows[0].n).toBe(1);
      const list = await (await api(`/?q=${token}`)).json();
      expect(list.data.filter((row: { id: string }) => row.id === asset.id)).toHaveLength(1);
    }
  });

  it('conserva los préstamos legados y muestra cada bien una sola vez', async () => {
    const borrower = await newPerson('Prestatario de inventario importado');
    const asset = await newAsset('Equipo con préstamos legados');
    const response = await api('/loans', 'POST', loanBody(borrower.id, [asset.id]));
    expect(response.status).toBe(201);
    const latest = (await response.json()).data;
    const initialSummary = (await (await api('/summary')).json()).data;

    const oldId = randomUUID();
    const referenceDate = today();
    await db.query(`INSERT INTO cenit.asset_loans(id, operation_id, year, number, loaned_on, borrower_id, authorizer_name, created_by)
      VALUES($1, $2, extract(year FROM ($3::date - 1)), 90, $3::date - 1, $4, 'Autorización ficticia', $5)`,
    [oldId, randomUUID(), referenceDate, borrower.id, account.id]);
    await db.query('INSERT INTO cenit.asset_loan_items(loan_id, position, asset_id) VALUES($1, 1, $2)', [oldId, asset.id]);
    await db.query(`INSERT INTO cenit.asset_events(id, asset_id, kind, occurred_on, loan_id, created_by)
      VALUES($1, $2, 'prestamo', $3::date - 1, $4, $5)`, [randomUUID(), asset.id, referenceDate, oldId, account.id]);

    const summary = (await (await api('/summary')).json()).data;
    expect(summary.total).toBe(initialSummary.total);
    expect(summary.onLoan).toBe(initialSummary.onLoan);
    const inventory = await (await api('/?q=préstamos%20legados')).json();
    expect(inventory.pagination.total).toBe(1);
    expect(inventory.data).toMatchObject([{ id: asset.id, loan: { id: latest.id } }]);
    const detail = (await (await api(`/${asset.id}`)).json()).data;
    expect(detail.loan.id).toBe(latest.id);
    expect(detail.events.filter((event: { kind: string }) => event.kind === 'prestamo')).toMatchObject([
      { document: { id: latest.id } }, { document: { id: oldId } },
    ]);
  });
});

it('repite altas, entregas y préstamos simultáneos sin duplicar y rechaza cambios de la misma operación', async () => {
  const person = await newPerson('Responsable para reintentos ficticios');
  const asset = await newAsset('Bien para reintentos de documentos');
  const operations = [
    { path: '/', input: assetBody('Alta para reintento'), changed: { description: 'Otra descripción' } },
    { path: '/deliveries', input: { operationId: randomUUID(), receiverId: person.id, deliveredOn: today(),
      reason: 'Prueba de reintento', destination: null, giverName: 'Entrega Ficticio', giverPosition: null,
      giverUnit: null, notes: null, items: [{ assetId: asset.id }] }, changed: { reason: 'Otro motivo' } },
    { path: '/loans', input: loanBody(person.id, [asset.id]), changed: { notes: 'Otra nota' } },
  ];
  for (const { path, input, changed } of operations) {
    const responses = await Promise.all([api(path, 'POST', input), api(path, 'POST', input)]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(responses.map(response => response.json()));
    expect(first.data.id).toBe(second.data.id);
    const conflict = await api(path, 'POST', { ...input, ...changed });
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe('OPERATION_CONFLICT');
  }
});

it('conserva los datos emitidos y no recorta folios ni códigos largos', async () => {
  const receiver = await newPerson('Persona para documentos ficticios');
  const asset = await newAsset('Equipo antes de su edición');
  await db.query(`SELECT setval(pg_get_serial_sequence('cenit.assets', 'number'), 9999)`);
  const large = await newAsset('Bien con código largo');
  expect((await (await api(`/${large.id}`)).json()).data.code).toBe('BN-10000');
  const deliveredOn = '2040-03-01';
  const delivery = await api('/deliveries', 'POST', {
    operationId: randomUUID(), receiverId: receiver.id, deliveredOn, reason: 'Prueba', destination: null,
    giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null, items: [{ assetId: asset.id }],
  });
  expect(delivery.status).toBe(201);
  const issuedDelivery = (await delivery.json()).data;
  await db.query('UPDATE cenit.asset_deliveries SET number = 999 WHERE id = $1', [issuedDelivery.id]);
  const nextDelivery = await api('/deliveries', 'POST', {
    operationId: randomUUID(), receiverId: receiver.id, deliveredOn, reason: 'Prueba', destination: null,
    giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null, items: [{ assetId: large.id }],
  });
  expect(nextDelivery.status).toBe(201);
  expect((await nextDelivery.json()).data.number).toBe('1000/2040');
  const loan = await api('/loans', 'POST', loanBody(receiver.id, [asset.id]));
  expect(loan.status).toBe(201);
  const issuedLoan = (await loan.json()).data;
  await db.query("UPDATE cenit.assets SET description = 'Equipo editado', brand = 'Nueva marca', quantity = 3 WHERE id = $1", [asset.id]);
  for (const [path, original] of [[`/deliveries/${issuedDelivery.id}`, issuedDelivery], [`/loans/${issuedLoan.id}`, issuedLoan]]) {
    expect((await (await api(path)).json()).data.items).toEqual(original.items);
    expect((await api(`${path}/pdf`)).headers.get('content-type')).toContain('application/pdf');
  }
});

describe('Bienes: «por revisar» y responsables', () => {
  it('cuenta y lista el bien prestado cuyo responsable ya no pertenece', async () => {
    const holder = await newPerson('Responsable que se va');
    const borrower = await newPerson('Persona que recibe el préstamo');
    const asset = await newAsset('Bien prestado de quien se va', holder.id);
    expect((await api('/loans', 'POST', loanBody(borrower.id, [asset.id]))).status).toBe(201);
    expect((await api(`/people/${holder.id}/status`, 'POST', { active: false })).status).toBe(200);
    const summary = (await (await api('/summary')).json()).data;
    expect(summary.review).toBe(1);
    expect(summary.peopleReview).toBe(1);
    const review = await (await api('/?status=revisar')).json();
    expect(review.data.map((row: { id: string; status: string }) => [row.id, row.status])).toEqual([[asset.id, 'prestamo']]);
  });

  it('cuenta los asignados y los tipos, filtra por ubicación y deja primero los préstamos vencidos', async () => {
    const holder = await newPerson('Responsable con bien asignado');
    const before = (await (await api('/summary')).json()).data;
    const assigned = await newAsset('Bien asignado del resumen', holder.id);
    const overdue = await newAsset('Bien con préstamo vencido');
    const loan = await api('/loans', 'POST', { ...loanBody(holder.id, [overdue.id]), loanedOn: '2026-01-02', dueOn: '2026-01-05' });
    expect(loan.status).toBe(201);
    const summary = (await (await api('/summary')).json()).data;
    expect(summary.assigned).toBe(before.assigned + 1);
    expect(summary.kinds).toHaveLength(7);
    expect(summary.kinds.find((row: { kind: string }) => row.kind === 'equipo').count).toBe(before.kinds.find((row: { kind: string }) => row.kind === 'equipo').count + 2);
    const placed = await (await api('/?location=Docencia&pageSize=100&page=1')).json();
    expect(placed.data.map((row: { id: string }) => row.id)).toEqual(expect.arrayContaining([assigned.id, overdue.id]));
    expect((await (await api('/?location=Otra%20sala&pageSize=100&page=1')).json()).data.some((row: { id: string }) => row.id === assigned.id)).toBe(false);
    const first = (await (await api('/?pageSize=100&page=1')).json()).data;
    const lastOverdue = first.map((row: { status: string }) => row.status).lastIndexOf('vencido');
    expect(first.slice(0, lastOverdue + 1).every((row: { status: string }) => row.status === 'vencido')).toBe(true);
  });
});

describe('Bienes: validaciones con mensaje claro', () => {
  it('rechaza con 422 una fecha que no existe en el calendario, sin error 500', async () => {
    const receiver = await newPerson('Persona fechas');
    const asset = await newAsset('Bien fechas');
    const response = await api('/deliveries', 'POST', {
      operationId: randomUUID(), receiverId: receiver.id, deliveredOn: '2026-02-31', reason: 'Prueba', destination: null, giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null,
      items: [{ assetId: asset.id }],
    });
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toMatch(/no existe en el calendario/);
  });
  it('rechaza con 422 un carácter que el PDF no puede imprimir', async () => {
    const response = await api('/people', 'POST', { name: 'Ana ✓ Ficticia', rut: null, unit: null, position: null });
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toMatch(/no se puede imprimir/);
  });
  it('no guarda un préstamo que no cabe en el formulario oficial', async () => {
    const borrower = await newPerson('Persona texto largo');
    const asset = await newAsset(`Bien con descripción larga ${'detalle '.repeat(55)}`);
    const before = (await (await api('/summary')).json()).data.loans;
    const response = await api('/loans', 'POST', { ...loanBody(borrower.id, [asset.id]), notes: 'Observación extensa del préstamo. '.repeat(29).trim() });
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe('DOCUMENT_TOO_LONG');
    expect((await (await api('/summary')).json()).data.loans).toBe(before);
    expect((await (await api(`/${asset.id}`)).json()).data.loan).toBeNull();
  });
  it('no acepta devoluciones futuras ni anteriores al préstamo', async () => {
    const borrower = await newPerson('Persona devolución');
    const asset = await newAsset('Bien para devolver');
    const loan = (await (await api('/loans', 'POST', loanBody(borrower.id, [asset.id]))).json()).data as { id: string };
    const back = (returnedOn: string) => api(`/loans/${loan.id}/return`, 'POST', { returnedOn, note: null });
    expect((await back('2999-01-01')).status).toBe(422);
    expect((await back('2020-01-01')).status).toBe(422);
    expect((await back(today())).status).toBe(200);
  });
  it('no acepta un préstamo con fecha futura', async () => {
    const borrower = await newPerson('Persona préstamo futuro'), asset = await newAsset('Bien préstamo futuro');
    const response = await api('/loans', 'POST', { ...loanBody(borrower.id, [asset.id]), loanedOn: '2999-01-01' });
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toMatch(/fecha futura/);
    expect((await (await api(`/${asset.id}`)).json()).data.loan).toBeNull();
  });
  it('rechaza un RUT con dígito verificador inválido al crear a una persona', async () => {
    const response = await api('/people', 'POST', { name: 'Persona RUT inválido', rut: '12.345.678-9', unit: null, position: null });
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toMatch(/RUT no es válido/);
  });
  it('no repite el RUT de una persona activa, tampoco en altas simultáneas', async () => {
    const add = (name: string, rut: string) => api('/people', 'POST', { name, rut, unit: null, position: null });
    const both = await Promise.all([add('Persona RUT uno', '20.000.003-K'), add('Persona RUT dos', '20000003k')]);
    expect(both.map(response => response.status).sort()).toEqual([201, 409]);
    const [created, refused] = both[0]!.status === 201 ? both : [both[1]!, both[0]!];
    expect((await refused!.json()).error).toMatchObject({ code: 'PERSON_RUT_CONFLICT', message: expect.stringContaining('ya está en la lista con ese RUT') });
    const { id } = (await created!.json()).data as { id: string }, status = (active: boolean) => api(`/people/${id}/status`, 'POST', { active });
    expect((await status(false)).status).toBe(200);
    expect((await add('Persona RUT tres', '20.000.003-K')).status).toBe(201);
    expect((await status(true)).status).toBe(409);
  });
  it('limita a ocho los bienes de una entrega, las filas del acta oficial', async () => {
    const receiver = await newPerson('Persona límite');
    const response = await api('/deliveries', 'POST', {
      operationId: randomUUID(), receiverId: receiver.id, deliveredOn: today(), reason: 'Prueba', destination: null, giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null,
      items: Array.from({ length: 9 }, () => ({ assetId: randomUUID() })),
    });
    expect(response.status).toBe(400);
  });
  it('cuenta las actas por mes con la búsqueda aplicada, más allá de la página pedida', async () => {
    const receiver = await newPerson('Persona actas por mes');
    for (const description of ['Bien primer acta', 'Bien segunda acta']) {
      const asset = await newAsset(description);
      expect((await api('/deliveries', 'POST', {
        operationId: randomUUID(), receiverId: receiver.id, deliveredOn: today(), reason: 'Prueba', destination: null, giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null,
        items: [{ assetId: asset.id }],
      })).status).toBe(201);
    }
    const list = await (await api(`/deliveries?q=${encodeURIComponent('actas por mes')}&page=1&pageSize=1`)).json();
    expect(list.data).toHaveLength(1);
    expect(list.months).toEqual([{ month: today().slice(0, 7), count: 2 }]);
  });
  it('presta un solo bien por documento, como el formulario oficial', async () => {
    const borrower = await newPerson('Persona préstamo único');
    expect((await api('/loans', 'POST', loanBody(borrower.id, [randomUUID(), randomUUID()]))).status).toBe(400);
  });
});

describe('Bienes: anular entregas y préstamos', () => {
  const annul = (type: 'deliveries' | 'loans', id: string, reason = 'Se registró por error') => api(`/${type}/${id}/annul`, 'POST', { reason });
  const deliver = async (receiverId: string, items: unknown[], destination: string | null = null) => {
    const response = await api('/deliveries', 'POST', { operationId: randomUUID(), receiverId, deliveredOn: today(), reason: 'Prueba', destination, giverName: 'Entrega Ficticio', giverPosition: null, giverUnit: null, notes: null, items });
    expect(response.status).toBe(201);
    return (await response.json()).data as { id: string; number: string; items: { assetId: string }[] };
  };
  const detail = async (id: string) => (await (await api(`/${id}`)).json()).data;

  it('un préstamo anulado libera el bien, conserva su folio y ya no se descarga ni se devuelve', async () => {
    const borrower = await newPerson('Persona anulación préstamo'), asset = await newAsset('Bien préstamo anulado', borrower.id);
    const open = (await (await api('/summary')).json()).data.loans;
    const loan = (await (await api('/loans', 'POST', loanBody(borrower.id, [asset.id]))).json()).data as { id: string; number: string };
    expect((await annul('loans', loan.id, '   ')).status).toBe(400);
    const statuses = (await Promise.all([annul('loans', loan.id), annul('loans', loan.id)])).map(response => response.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect((await (await api(`/loans/${loan.id}`)).json()).data).toMatchObject({ status: 'anulado', returnedOn: null, annulment: { reason: 'Se registró por error' } });
    expect((await (await api('/summary')).json()).data.loans).toBe(open);
    const current = await detail(asset.id);
    expect(current).toMatchObject({ loan: null, status: 'asignado', custodian: { id: borrower.id } });
    expect(current.events.filter((event: { kind: string }) => event.kind === 'anulacion')).toMatchObject([{ note: 'Se registró por error', document: { type: 'loan', number: loan.number } }]);
    expect((await api(`/loans/${loan.id}/pdf`)).status).toBe(409);
    expect((await api(`/loans/${loan.id}/return`, 'POST', { returnedOn: today(), note: null })).status).toBe(409);
    const listed = async (status: string) => (await (await api(`/loans?status=${status}&q=${encodeURIComponent('anulación préstamo')}`)).json());
    expect((await listed('abierto')).data).toHaveLength(0);
    expect(await listed('anulado')).toMatchObject({ data: [{ id: loan.id, status: 'anulado' }], counts: { activo: 0, anulado: 1 } });
    const again = (await (await api('/loans', 'POST', loanBody(borrower.id, [asset.id]))).json()).data as { id: string; number: string };
    expect(again.number).not.toBe(loan.number);
    expect((await api(`/loans/${again.id}/return`, 'POST', { returnedOn: today(), note: null })).status).toBe(200);
    expect((await annul('loans', again.id)).status).toBe(409);
  });

  it('una entrega anulada devuelve el responsable y la ubicación anteriores, de la más reciente a la más antigua', async () => {
    const initial = await newPerson('Persona inicial'), first = await newPerson('Persona primera'), second = await newPerson('Persona segunda');
    const asset = await newAsset('Bien entregado dos veces', initial.id);
    const one = await deliver(first.id, [{ assetId: asset.id }], 'Sala uno'), two = await deliver(second.id, [{ assetId: asset.id }], 'Sala dos');
    const blocked = await annul('deliveries', one.id);
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe('ASSET_MOVED');
    expect((await annul('deliveries', two.id)).status).toBe(200);
    expect(await detail(asset.id)).toMatchObject({ custodian: { id: first.id }, location: 'Sala uno' });
    expect((await annul('deliveries', one.id)).status).toBe(200);
    expect(await detail(asset.id)).toMatchObject({ custodian: { id: initial.id }, location: 'Docencia' });
    expect((await annul('deliveries', one.id)).status).toBe(409);
    expect((await api(`/deliveries/${one.id}/pdf`)).status).toBe(409);
    const list = await (await api(`/deliveries?q=${encodeURIComponent('entregado dos veces')}`)).json();
    expect(list.data.map((row: { annulled: boolean }) => row.annulled)).toEqual([true, true]);
  });

  it('no anula una entrega con un préstamo o un cambio de ubicación posterior, y deja sin responsable el bien que nació con ella', async () => {
    const receiver = await newPerson('Persona entrega con movimientos');
    const delivery = await deliver(receiver.id, [{ newAsset: { kind: 'equipo', quantity: 1, description: 'Bien nacido en la entrega', brand: null, serialNumber: null, unitValue: null } }]);
    const id = delivery.items[0]!.assetId;
    const loan = (await (await api('/loans', 'POST', loanBody(receiver.id, [id]))).json()).data as { id: string };
    expect((await annul('deliveries', delivery.id)).status).toBe(409);
    expect((await annul('loans', loan.id)).status).toBe(200);
    expect((await annul('deliveries', delivery.id)).status).toBe(200);
    expect(await detail(id)).toMatchObject({ custodian: null, status: 'sin_responsable' });
    const moved = await newAsset('Bien trasladado'), other = await deliver(receiver.id, [{ assetId: moved.id }]);
    const { version } = await detail(moved.id);
    expect((await api(`/${moved.id}/location`, 'POST', { expectedVersion: version, location: 'Otra sala', occurredOn: today(), note: null })).status).toBe(200);
    expect((await annul('deliveries', other.id)).status).toBe(409);
    expect((await annul('deliveries', randomUUID())).status).toBe(404);
  });
});

describe('Bienes: valor unitario y UF', () => {
  it('lee la referencia de Compras y usa su fecha para la UF sin conservar un vínculo borrado', async () => {
    const dates: string[] = [];
    const repository = new RepositorioBienes(db, async date => { dates.push(date); return '40000.00'; });
    const purchases = new PurchaseRepository(db);
    const actor = (await db.query<{ id: string }>('SELECT id FROM cenit.accounts WHERE email = $1', [account.email])).rows[0]!.id;
    const { record: purchase } = await purchases.create({ ...manualPurchaseExample, operationId: randomUUID() }, actor);
    const input = { kind: 'equipo' as const, quantity: 1, description: 'Bien ficticio con compra asociada', inventoryNumber: null, brand: null, model: null,
      serialNumber: null, furnitureType: null, material: null, dimensions: null, area: null, systemPart: false, wallMounted: false, assembled: false,
      notes: null, purchaseId: purchase.id, unitValue: '400001', location: 'Docencia', custodianId: null, registeredOn: '2026-11-01' };
    const { record } = await repository.create({ ...input, operationId: randomUUID() }, actor);
    expect(dates).toEqual([manualPurchaseExample.record.recordDate]);
    const response = await api(`/${record.id}`);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ purchaseId: purchase.id, purchase: {
      id: purchase.id, requestNumber: manualPurchaseExample.record.requestNumber, description: manualPurchaseExample.record.description,
      recordDate: manualPurchaseExample.record.recordDate,
    } });

    await purchases.delete(purchase.id, purchase.version);
    expect(await repository.get(record.id)).toMatchObject({ purchaseId: null, purchase: null });
    await expect(repository.create({ ...input, unitValue: null, operationId: randomUUID() }, actor)).rejects.toMatchObject({ status: 422 });
  });

  it('guarda la UF de la fecha de alta, la conserva al editar y la quita junto con el valor', async () => {
    const asked: string[] = [];
    const repository = new RepositorioBienes(db, async date => { asked.push(date); return '40000.00'; });
    const actor = (await db.query('SELECT id FROM cenit.accounts WHERE email = $1', [account.email])).rows[0].id as string;
    const data = { kind: 'equipo' as const, quantity: 2, description: 'Bien con valor', inventoryNumber: null, brand: null, model: null, serialNumber: null, furnitureType: null, material: null,
      dimensions: null, area: null, systemPart: false, wallMounted: false, assembled: false, notes: null, purchaseId: null, unitValue: '400001' };
    const { record } = await repository.create({ ...data, operationId: randomUUID(), location: 'Docencia', custodianId: null, registeredOn: '2026-04-01' }, actor);
    expect(record).toMatchObject({ unitValue: '400001', uf: { value: '40000.00', date: '2026-04-01' } });
    const edited = await repository.update(record.id, { ...data, unitValue: '90000', expectedVersion: record.version }, actor);
    expect(edited).toMatchObject({ unitValue: '90000', uf: { date: '2026-04-01' } });
    expect(asked).toEqual(['2026-04-01']);
    const cleared = await repository.update(record.id, { ...data, unitValue: null, expectedVersion: edited.version }, actor);
    expect(cleared).toMatchObject({ unitValue: null, uf: null });
  });
});

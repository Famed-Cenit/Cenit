import { afterEach, expect, test, vi } from 'vitest';
import { crearAplicacionApi } from './app.js';

type Options = Parameters<typeof crearAplicacionApi>[0];
const origin = 'http://127.0.0.1:3000', id = '00000000-0000-4000-8000-000000000001';
const failing = (error: unknown) => async () => { throw error; };
const build = (options: Partial<Options>) => crearAplicacionApi({
  repositorioAcademico: {} as Options['repositorioAcademico'], authenticate: async () => ({ accountId: id, role: 'administrador' }), ...options,
});
afterEach(() => { vi.restoreAllMocks(); });

test('un fallo inesperado queda registrado sin datos de la solicitud ni el mensaje del error', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = build({ users: { list: failing(Object.assign(new Error('valor secreto\nsegunda línea'), { code: '23514', detail: 'secreto', table: 'accounts' })) } as unknown as Options['users'] });
  const response = await app.inject({ url: '/api/v1/users?q=secreto' });
  expect(response.statusCode).toBe(500);
  expect(response.json().error).toMatchObject({ code: 'INTERNAL_ERROR', message: 'No fue posible completar la solicitud.' });
  expect(log).toHaveBeenCalledTimes(1);
  const line = String(log.mock.calls[0]![0]);
  expect(JSON.parse(line)).toMatchObject({ event: 'request_failed', requestId: response.json().error.requestId, method: 'GET', status: 500, error: 'Error', code: '23514', table: 'accounts' });
  expect(JSON.parse(line).at[0]).toContain('app.test.ts');
  expect(line).not.toMatch(/secreto|segunda/);
  await app.close();
});
test('la base caída responde 503 y queda registrada; un rechazo esperado no', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = build({ users: { list: failing(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })) } as unknown as Options['users'] });
  expect((await app.inject({ url: '/api/v1/users' })).statusCode).toBe(503);
  expect(log).toHaveBeenCalledTimes(1);
  expect((await app.inject({ url: '/api/v1/users?pageSize=nada' })).statusCode).toBe(400);
  expect((await app.inject({ url: '/api/v1/inexistente' })).statusCode).toBe(404);
  expect(log).toHaveBeenCalledTimes(1);
  await app.close();
});
test('un carácter nulo es un dato inválido, no una falla', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const code of ['22021', '22P05']) {
    const app = build({ users: { list: failing(Object.assign(new Error('x'), { code })) } as unknown as Options['users'] });
    const response = await app.inject({ url: '/api/v1/users?q=%00' });
    expect(response.statusCode).toBe(400); expect(response.json().error.code).toBe('VALIDATION_ERROR');
    await app.close();
  }
  expect(log).not.toHaveBeenCalled();
});
test('una regla de malla anidada sin límite se rechaza antes de validarla', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const save = vi.fn();
  const app = build({ catalogs: { save } as unknown as Options['catalogs'], authenticate: undefined, auth: {
    service: { session: async () => ({ data: { account: { id, role: 'administrador' } } }) } as unknown as NonNullable<Options['auth']>['service'], config: { allowedOrigins: [origin], cookieSecure: true } } });
  const depth = 10_000, rule = `${'{"kind":"allOf","rules":['.repeat(depth)}{"kind":"none"}${']}'.repeat(depth)}`;
  const response = await app.inject({ method: 'PUT', url: '/api/v1/academic/catalogs/carrera/malla', headers: { origin, 'content-type': 'application/json' }, payload: `{"courses":[{"prerequisites":${rule}}]}` });
  expect(response.statusCode).toBe(400); expect(response.json().error.message).toMatch(/grupos anidados/);
  await app.close();
  expect(save).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled();
});

test('toda respuesta lleva las protecciones del navegador; HSTS sólo con HTTPS', async () => {
  for (const cookieSecure of [true, false]) {
    const app = build({ authenticate: undefined, auth: { service: {}, config: { cookieSecure, allowedOrigins: [origin] } } as unknown as Options['auth'] });
    const { headers } = await app.inject({ url: '/api/v1/inexistente' });
    expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' });
    expect(headers['strict-transport-security']).toBe(cookieSecure ? 'max-age=31536000' : undefined);
    await app.close();
  }
});

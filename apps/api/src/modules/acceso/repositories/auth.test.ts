import type pg from 'pg';
import { expect, test } from 'vitest';
import { AuthRepository } from './auth.js';

const identity = { sub: '1', email: 'nueva.persona@alumnos.ucn.cl', name: 'Nueva Persona', pictureUrl: null };
/** Registra las consultas y responde si el alta automática está encendida en cada lectura. */
function login(enabled: boolean[]) {
  const queries: string[] = [];
  const db = { release: () => {}, query: async (sql: string) => { queries.push(sql); const on = sql.includes('access_domains') && enabled.shift(); return { rows: [], rowCount: on ? 1 : 0 }; } };
  const done = new AuthRepository({ connect: async () => db } as unknown as pg.Pool).loginGoogle(identity, 'hash', null, new Date(), new Date()).catch((error: { code: string }) => error.code);
  return done.then(code => ({ code, queries, at: (text: string) => queries.findIndex(sql => sql.includes(text)) }));
}
// PostgreSQL detectaba un interbloqueo cuando el ingreso retenía el dominio y el administrador el bloqueo de cuentas.
test('el alta automática toma el bloqueo de cuentas antes que cualquier fila', async () => {
  const { queries, at } = await login([true, true]);
  expect(at('pg_advisory_xact_lock')).toBeGreaterThan(0);
  expect(queries.slice(0, at('pg_advisory_xact_lock')).join('\n')).not.toMatch(/FOR (?:UPDATE|SHARE)|INSERT|UPDATE/);
  expect(at('INSERT INTO cenit.accounts')).toBeGreaterThan(at('pg_advisory_xact_lock'));
});
test('si el administrador la apagó mientras esperaba, no crea la cuenta', async () => {
  const { code, at } = await login([true, false]);
  expect(at('INSERT INTO')).toBe(-1); expect(code).toBe('GOOGLE_NOT_AUTHORIZED');
});
test('con el alta apagada el ingreso no espera el bloqueo', async () => {
  expect((await login([false])).at('pg_advisory_xact_lock')).toBe(-1);
});

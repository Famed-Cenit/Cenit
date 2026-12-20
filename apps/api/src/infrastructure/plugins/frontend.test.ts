import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { crearAplicacionApi } from '../../app.js';

const root = mkdtempSync(join(tmpdir(), 'cenit-frontend-'));
mkdirSync(join(root, 'assets'));
writeFileSync(join(root, 'index.html'), '<!doctype html>');
writeFileSync(join(root, 'assets', 'index-AbCd1234.js'), 'export {};');
const app = crearAplicacionApi({ repositorioAcademico: {} as Parameters<typeof crearAplicacionApi>[0]['repositorioAcademico'], frontendRoot: root });
afterAll(async () => { await app.close(); rmSync(root, { recursive: true, force: true }); });

test('sólo los archivos compilados se guardan en el navegador', async () => {
  const built = await app.inject({ url: '/assets/index-AbCd1234.js' });
  expect(built.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  const again = await app.inject({ url: '/assets/index-AbCd1234.js', headers: { 'if-none-match': String(built.headers.etag) } });
  expect(again.statusCode).toBe(304);
  for (const url of ['/', '/login', '/assets/falta-AbCd1234.js', '/api/v1/inexistente']) {
    expect((await app.inject({ url, headers: { accept: 'text/html' } })).headers['cache-control']).toBe('no-store');
  }
});

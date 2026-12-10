import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPool, databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { reviewArgosOptions } from './argos-options.js';

async function main() {
  const [archiveFlag, archive, databaseFlag, expectedDatabase, action, ...extra] = process.argv.slice(2);
  if (archiveFlag !== '--archive' || !archive || databaseFlag !== '--database-name' || !expectedDatabase ||
      (action && action !== '--apply') || extra.length) {
    throw new Error('Uso: --archive ARCHIVO --database-name BASE [--apply].');
  }
  const target = new URL(databaseUrl());
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.pathname !== `/${expectedDatabase}`) {
    throw new Error('El cotejo sólo admite una base piloto local explícita.');
  }
  const script = fileURLToPath(new URL('../../deploy/scripts/review_argos_options.py', import.meta.url));
  const output = execFileSync('python3', [script, '--archive', archive, '--stream'], {
    encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CENIT_IMPORT_PIPE: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' },
  });
  const pool = createPool();
  try {
    console.log(JSON.stringify(await reviewArgosOptions(pool, JSON.parse(output), expectedDatabase, action === '--apply')));
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error('No se completó el cotejo de electivas. Revisa la fuente, el lote, la versión y la conexión de la base piloto.');
  process.exitCode = 1;
});

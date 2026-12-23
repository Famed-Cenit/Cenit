import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPool, databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { reviewArgosOptions } from './argos-options.js';

async function main() {
  const values = new Map<string, string>(), args = process.argv.slice(2);
  let apply = false, skipMissingEmail = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i]!;
    if (key === '--apply') { if (apply) throw new Error('Argumento repetido.'); apply = true; continue; }
    if (key === '--skip-missing-email') { if (skipMissingEmail) throw new Error('Argumento repetido.'); skipMissingEmail = true; continue; }
    if (!['--archive', '--database-name', '--catalog'].includes(key) || values.has(key) || !args[i+1] || args[i+1]!.startsWith('--')) throw new Error('Argumentos inválidos.');
    values.set(key, args[++i]!);
  }
  const archive = values.get('--archive'), expectedDatabase = values.get('--database-name');
  const catalog = values.get('--catalog') ?? '202610';
  if (!archive || !expectedDatabase || !['201810','202610'].includes(catalog)) throw new Error('Falta un argumento de alcance.');
  const target = new URL(databaseUrl());
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.pathname !== `/${expectedDatabase}`) {
    throw new Error('El cotejo sólo admite una base piloto local explícita.');
  }
  const script = fileURLToPath(new URL('../../deploy/scripts/review_argos_options.py', import.meta.url));
  const output = execFileSync('python3', [script, '--archive', archive, '--catalog', catalog, '--stream', ...(skipMissingEmail ? ['--skip-missing-email'] : [])], {
    encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CENIT_IMPORT_PIPE: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' },
  });
  const pool = createPool();
  try {
    console.log(JSON.stringify(await reviewArgosOptions(pool, JSON.parse(output), expectedDatabase, apply)));
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error('No se completó el cotejo de electivas. Revisa la fuente, el lote, la versión y la conexión de la base piloto.');
  process.exitCode = 1;
});

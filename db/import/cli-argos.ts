import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPool, databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { loadArgosPilot } from './argos.js';

async function main() {
  const values=new Map<string,string>(),allowed=new Set(['--archive','--career','--catalog','--expected-students','--reviewed-at','--database-name']);
  let apply=false;
  const args=process.argv.slice(2);
  for(let i=0;i<args.length;i++) {
    const key=args[i]!;
    if(key==='--apply'){if(apply)throw new Error('Argumento repetido.');apply=true;continue;}
    if(!allowed.has(key) || values.has(key) || !args[i+1] || args[i+1]!.startsWith('--'))throw new Error('Argumentos inválidos.');
    values.set(key,args[++i]!);
  }
  for(const key of [...allowed].filter(k=>k!=='--database-name')) if(!values.has(key))throw new Error('Falta un argumento de alcance.');
  if(apply) {
    const url=new URL(databaseUrl());
    if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname) || !values.has('--database-name') || url.pathname.slice(1)!==values.get('--database-name'))throw new Error('La carga piloto requiere una conexión local y una base explícita coincidente.');
  }
  const parameters=[fileURLToPath(new URL('../../deploy/scripts/extract_argos.py',import.meta.url)),
    ...['--archive','--career','--catalog','--expected-students','--reviewed-at'].flatMap(key=>[key,values.get(key)!]),
    ...(apply?['--stream']:[])];
  const output=execFileSync('python',parameters,{encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000,stdio:['ignore','pipe','pipe'],
    env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',CENIT_IMPORT_PIPE:apply?'1':'0'}});
  const payload:unknown=JSON.parse(output);
  if(!apply){console.log(JSON.stringify(payload));return;}
  const pool=createPool();
  try {console.log(JSON.stringify(await loadArgosPilot(pool,payload,values.get('--database-name')!)));}
  finally {await pool.end();}
}
main().catch((error:unknown)=>{
  console.error((error as {status?:number})?.status===3
    ? 'Falta el archivo .archive descomprimido. Las carpetas locales de Argos se preparan automáticamente; coloca el respaldo en .local/academic/argos/extracted/ y repite el comando.'
    : 'Carga piloto no completada. Revisar conexión, alcance, migraciones y conflictos. No se muestran datos personales.');
  process.exitCode=1;
});

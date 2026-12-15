import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Value } from '@sinclair/typebox/value';
import { createPool, databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { ArgosImportSchema, loadArgosWithElectives } from './argos.js';
import { ArgosOptionsReportSchema } from './argos-options.js';

async function main() {
  const values=new Map<string,string>(),allowed=new Set(['--archive','--career','--catalog','--expected-students','--reviewed-at','--database-name']);
  const flags=new Set<string>(),args=process.argv.slice(2);
  for(let i=0;i<args.length;i++) {
    const key=args[i]!;
    if(['--apply','--skip-missing-email','--all-nutrition'].includes(key)){
      if(flags.has(key))throw new Error('Argumento repetido.');flags.add(key);continue;
    }
    if(!allowed.has(key)||values.has(key)||!args[i+1]||args[i+1]!.startsWith('--'))throw new Error('Argumentos inválidos.');
    values.set(key,args[++i]!);
  }
  const all=flags.has('--all-nutrition'),apply=flags.has('--apply');
  if(!values.has('--archive'))throw new Error('Falta el respaldo.');
  if(all&&(['--career','--catalog','--expected-students','--reviewed-at'].some(k=>values.has(k))||flags.has('--skip-missing-email')))throw new Error('El alcance conjunto tiene catálogos, conteos y fechas cotejados propios.');
  if(!all)for(const key of ['--career','--catalog','--expected-students','--reviewed-at'])if(!values.has(key))throw new Error('Falta un argumento de alcance.');
  if(apply){
    const url=new URL(databaseUrl());
    if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!values.has('--database-name')||url.pathname.slice(1)!==values.get('--database-name'))throw new Error('La carga piloto requiere una conexión local y una base explícita coincidente.');
  }
  const scopes=all?[
    {career:'NUTRICION Y DIETETICA',catalog:'202610',expected:'56',date:'2026-11-29',skip:false},
    {career:'NUTRICION Y DIETETICA',catalog:'201810',expected:'110',date:'2026-12-14',skip:true},
  ]:[{career:values.get('--career')!,catalog:values.get('--catalog')!,expected:values.get('--expected-students')!,date:values.get('--reviewed-at')!,skip:flags.has('--skip-missing-email')}];
  const run=(script:string,parameters:string[])=>JSON.parse(execFileSync(process.platform==='win32'?'python':'python3',[
    fileURLToPath(new URL(`../../deploy/scripts/${script}`,import.meta.url)),...parameters,'--stream',
  ],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:120000,stdio:['ignore','pipe','pipe'],
    env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',CENIT_IMPORT_PIPE:'1'}})) as unknown;
  // Validate every selection before connecting or writing. Private rows stay in memory.
  const prepared=scopes.map(scope=>{
    const common=['--archive',values.get('--archive')!,...(scope.skip?['--skip-missing-email']:[])];
    const data=run('extract_argos.py',[...common,'--career',scope.career,'--catalog',scope.catalog,'--expected-students',scope.expected,'--reviewed-at',scope.date]);
    const electives=run('review_argos_options.py',[...common,'--catalog',scope.catalog]);
    if(!Value.Check(ArgosImportSchema,data)||!Value.Check(ArgosOptionsReportSchema,electives)||data.sourceHash!==electives.sourceHash||data.sourceCatalog!==electives.catalog)throw new Error('La extracción y sus electivos no coinciden.');
    return {data,electives};
  });
  if(!apply){for(const {data,electives} of prepared)console.log(JSON.stringify({catalog:data.sourceCatalog,...data.summary,electiveCandidates:electives.matches.length}));return;}
  const pool=createPool();
  try{for(const {data,electives} of prepared)console.log(JSON.stringify({catalog:data.sourceCatalog,...await loadArgosWithElectives(pool,data,electives,values.get('--database-name')!)}));}
  finally{await pool.end();}
}
main().catch((error:unknown)=>{
  console.error((error as {status?:number})?.status===3
    ? 'Falta el archivo .archive descomprimido. Colócalo en .local/academic/argos/extracted/ y repite el comando.'
    : 'Importación no completada. Revisar conexión, alcance, migraciones y conflictos. Puede haber etapas ya confirmadas: repetir el mismo comando las conserva y completa las pendientes. No se muestran datos personales.');
  process.exitCode=1;
});

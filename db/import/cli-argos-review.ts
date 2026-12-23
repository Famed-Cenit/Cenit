import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPool,databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { applyArgosReview } from './argos-review.js';

async function main(){
  const args=process.argv.slice(2);
  if(args.length!==4 || args[0]!=='--archive' || args[2]!=='--reviewed-at')throw Error('Indica archivo y fecha explícitos.');
  const target=new URL(databaseUrl());
  if(!['127.0.0.1','localhost','[::1]'].includes(target.hostname))throw Error('La conexión debe ser local.');
  const output=execFileSync('python',[fileURLToPath(new URL('../../deploy/scripts/review_argos_prerequisites.py',import.meta.url)),'--archive',args[1]!],{
    encoding:'utf8',stdio:'pipe',maxBuffer:4*1024*1024,timeout:120000,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',PYTHONUTF8:'1'},
  });
  const pool=createPool();try{console.log(JSON.stringify(await applyArgosReview(pool,JSON.parse(output),args[3]!)));}finally{await pool.end();}
}
main().catch(()=>{console.error('No se aplicó el cotejo curricular. Revisar fuentes, permisos y catálogo; no se muestran datos personales.');process.exitCode=1;});

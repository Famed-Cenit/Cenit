import { resolve } from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { createPool, databaseUrl } from '../../apps/api/src/infrastructure/database/connection.js';
import { stagingImportTarget, previewNutritionStaging, applyNutritionStaging } from './argos-staging.js';

async function main(){
  const [action,confirmation,backupSha256,...extra]=process.argv.slice(2);
  if(extra.length||!['preview','apply'].includes(action??'')||(action==='preview'&&(confirmation||backupSha256))||
    (action==='apply'&&(!/^[0-9a-f]{64}$/.test(confirmation??'')||!/^[0-9a-f]{64}$/.test(backupSha256??''))))throw new Error('Argumentos de operación inválidos.');
  stagingImportTarget(process.env,new URL(databaseUrl()));
  const chunks:Buffer[]=[];let size=0;
  for await(const chunk of process.stdin){const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);size+=data.length;if(size>32*1024*1024)throw new Error('La entrada excede el límite.');chunks.push(data);}
  const input:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const pool=createPool();
  try{
    const applied=new Set((await pool.query<{hash:string}>('SELECT hash FROM cenit.__drizzle_migrations')).rows.map(r=>r.hash));
    const migrations=readMigrationFiles({migrationsFolder:resolve('db/migrations')});
    // Schema changes belong to CD's separate migrator, never to this data operation.
    if(migrations.some(m=>!applied.has(m.hash)))throw new Error('Completar la entrega y sus migraciones antes de importar.');
    if((await pool.query<{name:string}>('SELECT current_user AS name')).rows[0]!.name!=='cenit_migrator')throw new Error('Usar el rol migrador preparado.');
    const result=action==='apply'?await applyNutritionStaging(pool,input,confirmation!,backupSha256!):await previewNutritionStaging(pool,input);
    console.log(JSON.stringify(result));
  }finally{await pool.end();}
}
main().catch(()=>{console.error('Importación de staging no completada. Revisar entrega, destino, respaldo, confirmación y conflictos. Puede haber etapas confirmadas; repetir conserva esas etapas. No se muestran datos personales.');process.exitCode=1;});

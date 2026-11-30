import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

// Explicit local pilot: no migrations, seeds, imports or external synchronization.
try {
  const file=resolve('.local/academic/pilot/runtime-url');
  const url=new URL(readFileSync(file,'utf8').trim());
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.pathname!=='/cenit_academic_pilot')throw Error('Destino piloto inválido.');
  const env={...process.env,NODE_ENV:'production',APP_ENV:'development',HOST:'127.0.0.1',PORT:'5173',
    DATABASE_URL_FILE:file,AUTH_COOKIE_SECURE:'false',AUTH_ALLOWED_ORIGINS:'http://127.0.0.1:5173,http://localhost:5173',
    CENIT_PURCHASE_SHEETS_SYNC_ENABLED:'false',CENIT_PURCHASE_SECOND_REVIEW_ENABLED:'false'};
  for(const key of ['DATABASE_URL','AUTH_GOOGLE_LOCAL_EMAILS','OCR_URL','GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_SHEETS_KEY_FILE','AUTH_GOOGLE_CLIENT_ID','AUTH_GOOGLE_ENABLED','CAPTURE_RECEIPT_KEY_FILE'])delete env[key];
  // Only public OAuth configuration is reused; private integrations stay disconnected.
  if(existsSync('.env'))for(const line of readFileSync('.env','utf8').split(/\r?\n/)){
    const match=/^\s*(AUTH_GOOGLE_CLIENT_ID|AUTH_GOOGLE_ENABLED)\s*=\s*(.*?)\s*$/.exec(line);
    if(match)env[match[1]]=match[2].replace(/^(["'])(.*)\1$/,'$2');
  }
  const child=spawn(process.execPath,['apps/api/dist/server.js'],{env,stdio:'inherit'});
  child.on('error',()=>{console.error('No se pudo iniciar el piloto local.');process.exitCode=1;});
  child.on('exit',code=>{process.exitCode=code??1;});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{child.kill(signal);});
}catch{console.error('Prepara la conexión privada del piloto y ejecuta npm run build antes de iniciarlo.');process.exitCode=1;}

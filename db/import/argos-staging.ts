import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { ArgosImportSchema, loadArgosWithElectives } from './argos.js';
import { ArgosOptionsReportSchema, reviewArgosOptions } from './argos-options.js';
import { canonicalJson, validateCatalog } from '../../apps/api/src/modules/academico/services/catalog.js';
import { normalizeRutSearch } from '../../apps/api/src/modules/academico/services/progress.js';
import { catalogContentHash } from '../seeds/load-academic.js';

export const NutritionBundleSchema=Type.Object({format:Type.Literal(1),datasets:Type.Array(Type.Object({
  data:ArgosImportSchema,electives:ArgosOptionsReportSchema,
},{additionalProperties:false}),{minItems:2,maxItems:2})},{additionalProperties:false});
const reviewedHash='748dcf96ee1c806a3dea2ed9c216c70eb7adab39c4545eccf5a102b099814e5b';

export function stagingImportTarget(env:NodeJS.ProcessEnv,url:URL){
  if(env.CENIT_ENV!=='staging'||url.hostname!=='db'||url.pathname!=='/cenit_demo'||url.username!=='cenit_migrator')throw new Error('Usa exclusivamente el contenedor migrador del proyecto cenit-staging.');
}

export async function previewNutritionStaging(pool:Pool,input:unknown){
  if(!Value.Check(NutritionBundleSchema,input))throw new Error('Formato privado de Nutrición inválido.');
  const catalogs=input.datasets.map(item=>item.data.sourceCatalog).sort();
  if(catalogs.join(',')!=='201810,202610'||new Set(input.datasets.map(item=>item.data.sourceCareer)).size!==1)throw new Error('El alcance debe contener ambos catálogos de Nutrición.');
  if((await pool.query<{name:string}>('SELECT current_database() AS name')).rows[0]!.name!=='cenit_demo')throw new Error('Base de staging distinta de la esperada.');
  const summaries=[];
  for(const {data,electives} of input.datasets){
    const expected=data.sourceCatalog==='201810'?108:56;
    if(data.sourceHash!==reviewedHash||electives.sourceHash!==data.sourceHash||electives.catalog!==data.sourceCatalog||data.students.length!==expected||data.summary.students!==expected||data.plan.courses.length!==(data.sourceCatalog==='201810'?55:52)||
      data.plan.version!==`argos-${data.sourceCatalog}`||data.plan.planId!=='nutricion-dietetica'||data.plan.source.sha256!==reviewedHash||data.plan.isExample)throw new Error('Fuente o cohortes distintas de las cotejadas.');
    const plan=validateCatalog(data.plan);
    const version=(await pool.query<{content_hash:string}>('SELECT content_hash FROM cenit.academic_versions WHERE plan_id=$1 AND version=$2',[plan.planId,plan.version])).rows[0];
    if(version&&version.content_hash!==catalogContentHash(plan))throw new Error('El catálogo publicado tiene otro contenido.');
    const batch=(await pool.query<{payload_hash:string}>('SELECT payload_hash FROM cenit.academic_import_batches WHERE source_hash=$1 AND source_career=$2 AND source_catalog=$3',[data.sourceHash,data.sourceCareer,data.sourceCatalog])).rows[0];
    if(batch&&batch.payload_hash!==createHash('sha256').update(JSON.stringify(data)).digest('hex'))throw new Error('El lote existente tiene otra transformación.');
    if(!batch){
      const identities=data.students.map(s=>({email:s.email,rut:normalizeRutSearch(s.rut)}));
      const {rows:[collision]}=await pool.query<{n:number}>(`SELECT count(*)::int n FROM jsonb_to_recordset($1::jsonb) p(email text,rut text)
        WHERE EXISTS(SELECT 1 FROM cenit.accounts a WHERE a.email=p.email)
          OR EXISTS(SELECT 1 FROM cenit.google_authorizations g WHERE g.email=p.email)
          OR EXISTS(SELECT 1 FROM cenit.academic_students s WHERE s.rut_search=p.rut)`,[JSON.stringify(identities)]);
      if(collision!.n)throw new Error('Hay identidades existentes que requieren revisión.');
    }
    summaries.push({catalog:data.sourceCatalog,...data.summary,baseAlreadyLoaded:Boolean(batch),electiveCandidates:electives.matches.length,
      ...(batch?{electives:await reviewArgosOptions(pool,electives,'cenit_demo',false,'staging')}:{})});
  }
  return {status:'preview' as const,confirmation:createHash('sha256').update(canonicalJson(input)).digest('hex'),catalogs:summaries};
}

export async function applyNutritionStaging(pool:Pool,input:unknown,confirmation:string,backupSha256:string){
  if(!/^[0-9a-f]{64}$/.test(backupSha256))throw new Error('Falta la huella del respaldo previo verificado.');
  const preview=await previewNutritionStaging(pool,input);
  if(preview.confirmation!==confirmation)throw new Error('La confirmación no coincide con la vista previa.');
  if(!Value.Check(NutritionBundleSchema,input))throw new Error('Formato inválido.');
  const results=[];
  for(const {data,electives} of input.datasets)results.push({catalog:data.sourceCatalog,...await loadArgosWithElectives(pool,data,electives,'cenit_demo','staging')});
  return {status:'completed',confirmation,backupSha256,catalogs:results};
}

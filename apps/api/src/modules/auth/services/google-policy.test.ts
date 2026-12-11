import { expect, it } from 'vitest';
import { readGoogleEmailPolicy } from './google-policy.js';

it('dominios exactos; no acepta dominios parecidos ni autorización por un sufijo', () => {
  const allowed=readGoogleEmailPolicy({});
  for (const email of ['docente@ucn.cl','hora@ce.ucn.cl','alumno@alumnos.ucn.cl','PERSONA@UCN.CL']) expect(allowed(email)).toBe(true);
  for (const email of ['persona@gmail.com','persona@ucn.cl.evil.invalid','persona@sub.ucn.cl','persona@alumnos.cl','invalid','a@b@ucn.cl']) expect(allowed(email)).toBe(false);
});
it('excepciones locales individuales requieren entorno y orígenes loopback, nunca producción', () => {
  const env={APP_ENV:'development',AUTH_ALLOWED_ORIGINS:'http://localhost:5173,http://127.0.0.1:5173',AUTH_GOOGLE_LOCAL_EMAILS:' ficticio@gmail.com '};
  const allowed=readGoogleEmailPolicy(env);
  expect(allowed('ficticio@gmail.com')).toBe(true); expect(allowed('otro@gmail.com')).toBe(false);
  for(const extra of [{NODE_ENV:'production'},{APP_ENV:'staging'},{APP_ENV:'production'},{AUTH_ALLOWED_ORIGINS:'https://cenit.example'},{AUTH_ALLOWED_ORIGINS:''}]) expect(()=>readGoogleEmailPolicy({...env,...extra})).toThrow();
  expect(()=>readGoogleEmailPolicy({...env,AUTH_GOOGLE_LOCAL_EMAILS:'*@gmail.com,invalid'})).toThrow();
});

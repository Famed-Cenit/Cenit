const domains = new Set(['ucn.cl', 'ce.ucn.cl', 'alumnos.ucn.cl']);
export type GoogleEmailPolicy = (email: string) => boolean;
// Exceptions require both a local environment and loopback origins. APP_ENV alone cannot open a deployed demo.
export function readGoogleEmailPolicy(env: NodeJS.ProcessEnv = process.env): GoogleEmailPolicy {
  const exceptions = (env.AUTH_GOOGLE_LOCAL_EMAILS ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
  if (exceptions.some(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('AUTH_GOOGLE_LOCAL_EMAILS requiere correos exactos.');
  const origins = (env.AUTH_ALLOWED_ORIGINS ?? '').split(',');
  const local = ['development', 'test', 'demo'].includes(env.APP_ENV ?? '') && env.NODE_ENV !== 'production' && origins.length > 0 && origins.every(origin => {
    try { const url = new URL(origin); return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.origin === origin; } catch { return false; }
  });
  if (exceptions.length && !local) throw new Error('Las excepciones Google sólo se permiten en desarrollo/pruebas locales.');
  const allowed = new Set(exceptions);
  return email => {
    const normalized = email.trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) && (domains.has(normalized.split('@')[1]!) || (local && allowed.has(normalized)));
  };
}

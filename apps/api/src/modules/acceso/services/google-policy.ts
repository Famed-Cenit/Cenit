const domains = new Set(['ucn.cl', 'ce.ucn.cl', 'alumnos.ucn.cl']);
const exactEmail = /^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/;
export type GoogleEmailPolicy = (email: string) => boolean;

function readExceptions(value: string | undefined, variable: string) {
  const emails = (value ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
  if (emails.some(email => !exactEmail.test(email))) throw new Error(`${variable} requiere correos exactos.`);
  return emails;
}

export function readGoogleEmailPolicy(env: NodeJS.ProcessEnv = process.env): GoogleEmailPolicy {
  const localEmails = readExceptions(env.AUTH_GOOGLE_LOCAL_EMAILS, 'AUTH_GOOGLE_LOCAL_EMAILS');
  const stagingEmails = readExceptions(env.AUTH_GOOGLE_STAGING_EMAILS, 'AUTH_GOOGLE_STAGING_EMAILS');
  if (localEmails.length) {
    const loopback = (env.AUTH_ALLOWED_ORIGINS ?? '').split(',').every(origin => {
      try { const url = new URL(origin); return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.origin === origin; } catch { return false; }
    });
    // APP_ENV alone cannot open a deployed demo.
    if (!['development', 'test', 'demo'].includes(env.APP_ENV ?? '') || env.NODE_ENV === 'production' || !loopback) {
      throw new Error('Las excepciones Google locales requieren un entorno de desarrollo/pruebas en loopback.');
    }
  }
  // Compose puts CENIT_ENV in the service environment, overriding the private env file.
  if (stagingEmails.length && (env.CENIT_ENV !== 'staging' || env.NODE_ENV !== 'production' || env.APP_ENV !== 'demo')) {
    throw new Error('Las excepciones Google de staging requieren el entorno de entrega staging.');
  }

  const allowed = new Set([...localEmails, ...stagingEmails]);
  return email => {
    const normalized = email.trim().toLowerCase();
    return exactEmail.test(normalized) && (domains.has(normalized.split('@')[1]!) || allowed.has(normalized));
  };
}

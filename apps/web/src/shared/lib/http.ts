import { Value } from '@sinclair/typebox/value';
import { ErrorResponseSchema } from '@cenit/contracts';
import { publicPath } from './public-path.js';

export class HttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly body?: unknown) { super(message); }
}
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(publicPath(`/api/v1${path}`), { ...init, credentials: 'same-origin', cache: 'no-store' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new HttpError(0, 'No se pudo conectar con el servidor. Intenta nuevamente.');
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message = Value.Check(ErrorResponseSchema, body) ? body.error.message : 'No se pudo completar la solicitud.';
    const credentialRejected = init.method === 'POST' && ['/auth/google/login', '/auth/google/link', '/auth/google/challenge'].includes(path);
    if (response.status === 401 && !credentialRejected && !['/auth/login', '/auth/session'].includes(path)) window.dispatchEvent(new Event('cenit:unauthenticated'));
    throw new HttpError(response.status, message, body);
  }
  return response;
}

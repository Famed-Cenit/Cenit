import type { FastifyRequest } from 'fastify';
import { ApiError } from '../../../infrastructure/errors.js';
import type { Authenticate } from '../services/principal.js';

/** Sesión de administrador del sistema y, al escribir, Origin exacto. */
export function administratorOnly({ authenticate, allowedOrigins }: { authenticate: Authenticate; allowedOrigins: string[] }) {
  const actors = new WeakMap<FastifyRequest, string>();
  const access = async (request: FastifyRequest) => {
    const principal = await authenticate(request);
    if (!principal) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Debes iniciar sesión.');
    if (principal.role !== 'administrador') throw new ApiError(403, 'FORBIDDEN', 'Sólo el administrador del sistema puede hacer esto.');
    actors.set(request, principal.accountId);
    if (request.method !== 'GET' && (!request.headers.origin || !allowedOrigins.includes(request.headers.origin))) throw new ApiError(403, 'FORBIDDEN', 'Origen no autorizado.');
  };
  return { access, actor: (request: FastifyRequest) => actors.get(request)! };
}

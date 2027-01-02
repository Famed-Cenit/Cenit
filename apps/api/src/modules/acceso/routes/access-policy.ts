import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ErrorResponseSchema } from '@cenit/contracts';
import { AccessDomainParamsSchema, AccessDomainUpdateSchema, AccessEmailInputSchema, AccessPolicyResponseSchema, type AccessDomain, type AccessDomainUpdate } from '@cenit/contracts/auth';
import type { AccessPolicyRepository } from '../repositories/access-policy.js';
import type { Authenticate } from '../services/principal.js';
import { administratorOnly } from './administrator.js';

export async function accessPolicyRoutes(app: FastifyInstance, options: { repository: AccessPolicyRepository; authenticate: Authenticate; allowedOrigins: string[] }) {
  const { access, actor } = administratorOnly(options);
  const { repository } = options;
  const errors = Object.fromEntries([400, 401, 403, 409, 429, 500, 503].map(status => [status, ErrorResponseSchema]));
  const write = { onRequest: access, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };
  const response = { 200: AccessPolicyResponseSchema, ...errors };
  const reply = async (policy: ReturnType<AccessPolicyRepository['read']>) => ({ data: await policy });
  app.get('/', { onRequest: access, schema: { response } }, (request: FastifyRequest) => reply(repository.read(actor(request))));
  app.put<{ Params: { domain: AccessDomain['domain'] }; Body: AccessDomainUpdate }>('/domains/:domain', { ...write, schema: { params: AccessDomainParamsSchema, body: AccessDomainUpdateSchema, response } },
    request => reply(repository.updateDomain(actor(request), request.params.domain, request.body)));
  // El correo viaja en el cuerpo para que no quede en direcciones ni registros.
  app.post<{ Body: { email: string } }>('/emails', { ...write, schema: { body: AccessEmailInputSchema, response } }, request => reply(repository.addEmail(actor(request), request.body.email)));
  app.post<{ Body: { email: string } }>('/emails/remove', { ...write, schema: { body: AccessEmailInputSchema, response } }, request => reply(repository.removeEmail(actor(request), request.body.email)));
}

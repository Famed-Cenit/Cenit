import type { FastifyInstance } from 'fastify';
import { Type, type Static } from '@sinclair/typebox';
import { ErrorResponseSchema } from '@cenit/contracts';
import { CatalogCreateSchema, CatalogListResponseSchema, CatalogRemoveSchema, CatalogStatusUpdateSchema, CatalogUpdateSchema, EditableCatalogResponseSchema, PlanParamsSchema,
  type CatalogCreate, type CatalogStatusUpdate, type CatalogUpdate } from '@cenit/contracts/academic';
import type { Authenticate } from '../../acceso/services/principal.js';
import { administratorOnly } from '../../acceso/routes/administrator.js';
import { ApiError } from '../../../infrastructure/errors.js';
import type { CatalogRepository } from '../repositories/catalog.js';
import { checkStructure } from '../services/catalog.js';

type Params = Static<typeof PlanParamsSchema>;
/** Los requisitos se anidan: su profundidad se acota antes de la validación recursiva del contrato. */
const shallow = async ({ body }: { body: unknown }) => {
  try { checkStructure(body); } catch (error) { throw new ApiError(400, 'VALIDATION_ERROR', (error as Error).message); }
};
/** Edición de mallas: sólo el administrador del sistema; los demás roles leen las publicadas por las rutas de consulta. */
export async function catalogRoutes(app: FastifyInstance, options: { repository: CatalogRepository; authenticate: Authenticate; allowedOrigins: string[] }) {
  const { access, actor } = administratorOnly(options), { repository } = options;
  const errors = Object.fromEntries([400, 401, 403, 404, 409, 413, 429, 500, 503].map(status => [status, ErrorResponseSchema]));
  const response = { 200: EditableCatalogResponseSchema, ...errors }, config = { rateLimit: { max: 60, timeWindow: '1 minute' } };
  app.get('/', { onRequest: access, schema: { response: { 200: CatalogListResponseSchema, ...errors } } }, async () => ({ data: await repository.list() }));
  app.post<{ Body: CatalogCreate }>('/', { onRequest: access, config, schema: { body: CatalogCreateSchema, response: { 201: EditableCatalogResponseSchema, ...errors } } },
    async (request, reply) => reply.code(201).send({ data: await repository.create(actor(request), request.body) }));
  app.get<{ Params: Params }>('/:planId/:version', { onRequest: access, schema: { params: PlanParamsSchema, response } },
    async ({ params }) => ({ data: await repository.get(params.planId, params.version) }));
  // La malla viaja completa: una de 500 ramos con sus requisitos supera el límite general de la API.
  app.put<{ Params: Params; Body: CatalogUpdate }>('/:planId/:version', { onRequest: access, config, bodyLimit: 1024 * 1024, preValidation: shallow, schema: { params: PlanParamsSchema, body: CatalogUpdateSchema, response } },
    async request => ({ data: await repository.save(actor(request), request.params.planId, request.params.version, request.body) }));
  app.put<{ Params: Params; Body: CatalogStatusUpdate }>('/:planId/:version/status', { onRequest: access, config, schema: { params: PlanParamsSchema, body: CatalogStatusUpdateSchema, response } },
    async request => ({ data: await repository.setStatus(actor(request), request.params.planId, request.params.version, request.body) }));
  app.delete<{ Params: Params; Body: Static<typeof CatalogRemoveSchema> }>('/:planId/:version', { onRequest: access, config, schema: { params: PlanParamsSchema, body: CatalogRemoveSchema, response: { 204: Type.Null(), ...errors } } },
    async (request, reply) => { await repository.remove(request.params.planId, request.params.version, request.body.expectedRevision); return reply.code(204).send(); });
}

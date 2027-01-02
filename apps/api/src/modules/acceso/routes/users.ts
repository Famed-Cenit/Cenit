import type { FastifyInstance } from 'fastify';
import { ErrorResponseSchema } from '@cenit/contracts';
import { ManagedUserResponseSchema, UserCreateSchema, UserUpdateSchema, UserParamsSchema, UsersQuerySchema, UsersResponseSchema,
  ManagedUsersResponseSchema, UsersSummaryResponseSchema, UsersBulkUpdateSchema, type UsersBulkUpdate,
  type UserCreate, type UserUpdate, type UsersQuery } from '@cenit/contracts/auth';
import type { Authenticate } from '../services/principal.js';
import { administratorOnly } from './administrator.js';
import type { UsersRepository } from '../repositories/users.js';

export async function usersRoutes(app: FastifyInstance, options: { repository: UsersRepository; authenticate: Authenticate; allowedOrigins: string[] }) {
  const { access, actor } = administratorOnly(options);
  const errors = Object.fromEntries([400,401,403,404,409,429,500,503].map(status=>[status,ErrorResponseSchema]));
  app.get<{ Querystring: UsersQuery }>('/', { onRequest: access, schema: { querystring: UsersQuerySchema, response: { 200: UsersResponseSchema,...errors } },
    preValidation: async request => {
      const query = request.query as Record<string,unknown>;
      if (typeof query.page === 'string' && /^[1-9][0-9]*$/.test(query.page)) query.page=Number(query.page);
    },
  }, request => options.repository.list(request.query));
  app.get('/summary', { onRequest: access, schema: { response: { 200: UsersSummaryResponseSchema,...errors } } }, async () => ({data:await options.repository.summary()}));
  app.post<{ Body: UserCreate }>('/', { onRequest: access, schema: { body: UserCreateSchema,response: { 201: ManagedUserResponseSchema,...errors } },
    config: { rateLimit: { max: 30,timeWindow: '1 minute' } },
  }, async (request,reply) => reply.code(201).send({data:await options.repository.create(actor(request),request.body)}));
  app.patch<{ Body: UsersBulkUpdate }>('/', { onRequest: access, schema: { body: UsersBulkUpdateSchema,response: {200:ManagedUsersResponseSchema,...errors} },
    config: { rateLimit: { max: 30,timeWindow: '1 minute' } },
  }, async request => ({data:await options.repository.updateMany(actor(request),request.body)}));
  app.patch<{ Params: {id:string}; Body: UserUpdate }>('/:id', { onRequest: access, schema: { params: UserParamsSchema,body: UserUpdateSchema,response: {200:ManagedUserResponseSchema,...errors} },
    config: { rateLimit: { max: 30,timeWindow: '1 minute' } },
  }, async request => ({data:await options.repository.update(actor(request),request.params.id,request.body)}));
}

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ErrorResponseSchema } from '@cenit/contracts';
import { ManagedUserResponseSchema, UserCreateSchema, UserUpdateSchema, UserParamsSchema, UsersQuerySchema, UsersResponseSchema,
  type UserCreate, type UserUpdate, type UsersQuery } from '@cenit/contracts/auth';
import { ApiError } from '../../../infrastructure/errors.js';
import type { Authenticate } from '../services/principal.js';
import type { UsersRepository } from '../repositories/users.js';

export async function usersRoutes(app: FastifyInstance, options: { repository: UsersRepository; authenticate: Authenticate; allowedOrigins: string[] }) {
  const actors = new WeakMap<FastifyRequest,string>();
  const access = async (request: FastifyRequest) => {
    const principal = await options.authenticate(request);
    if (!principal) throw new ApiError(401,'AUTHENTICATION_REQUIRED','Debes iniciar sesión.');
    if (principal.role !== 'administrador') throw new ApiError(403,'FORBIDDEN','No tienes acceso a la gestión de usuarios.');
    actors.set(request,principal.accountId);
    if (request.method !== 'GET' && (!request.headers.origin || !options.allowedOrigins.includes(request.headers.origin))) throw new ApiError(403,'FORBIDDEN','Origen no autorizado.');
  };
  const errors = Object.fromEntries([400,401,403,404,409,429,500,503].map(status=>[status,ErrorResponseSchema]));
  app.get<{ Querystring: UsersQuery }>('/', { onRequest: access, schema: { querystring: UsersQuerySchema, response: { 200: UsersResponseSchema,...errors } },
    preValidation: async request => {
      const query = request.query as Record<string,unknown>;
      if (typeof query.page === 'string' && /^[1-9][0-9]*$/.test(query.page)) query.page=Number(query.page);
    },
  }, request => options.repository.list(request.query));
  app.post<{ Body: UserCreate }>('/', { onRequest: access, schema: { body: UserCreateSchema,response: { 201: ManagedUserResponseSchema,...errors } },
    config: { rateLimit: { max: 30,timeWindow: '1 minute' } },
  }, async (request,reply) => reply.code(201).send({data:await options.repository.create(actors.get(request)!,request.body)}));
  app.patch<{ Params: {id:string}; Body: UserUpdate }>('/:id', { onRequest: access, schema: { params: UserParamsSchema,body: UserUpdateSchema,response: {200:ManagedUserResponseSchema,...errors} },
    config: { rateLimit: { max: 30,timeWindow: '1 minute' } },
  }, async request => ({data:await options.repository.update(actors.get(request)!,request.params.id,request.body)}));
}

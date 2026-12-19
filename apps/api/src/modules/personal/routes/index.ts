import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ErrorResponseSchema } from '@cenit/contracts';
import { LeaveRequestSchema, PersonnelFundingResponseSchema, PersonnelPdfErrorsSchema, ServiceCommissionErrorsSchema, ServiceCommissionSchema, StaffSearchQuerySchema, StaffSearchResponseSchema, StaffUnitsResponseSchema, type LeaveRequest, type ServiceCommission } from '@cenit/contracts/personnel';
import type { Authenticate } from '../../acceso/services/principal.js';
import { ApiError } from '../../../infrastructure/errors.js';
import { commissionPdf } from '../services/pdf.js';
import { validateCommission } from '../services/validation.js';
import { leavePdf } from '../services/leave-pdf.js';
import { validateLeave } from '../services/leave-validation.js';
import type { PersonnelRepository } from '../repository.js';

export async function personnelRoutes(app: FastifyInstance, options: { authenticate: Authenticate; allowedOrigins: string[]; repository?: PersonnelRepository }) {
  const access = async (request: FastifyRequest) => {
    const principal = await options.authenticate(request);
    if (!principal) throw new ApiError(401, 'AUTHENTICATION_REQUIRED', 'Debes iniciar sesión.');
    if (!['administrativo', 'administrador'].includes(principal.role)) throw new ApiError(403, 'FORBIDDEN', 'No tienes acceso a este recurso.');
  };
  const write = async (request: FastifyRequest) => {
    await access(request);
    if (!request.headers.origin || !options.allowedOrigins.includes(request.headers.origin)) throw new ApiError(403, 'FORBIDDEN', 'Origen no autorizado.');
  };
  const errors = Object.fromEntries([400, 401, 403, 413, 500, 503].map(status => [status, ErrorResponseSchema]));
  const repository = options.repository;
  if (repository) {
    app.get<{ Querystring: { q: string } }>('/staff', {
      onRequest: access, schema: { querystring: StaffSearchQuerySchema, response: { 200: StaffSearchResponseSchema, ...errors } },
    }, async request => ({ data: await repository.search(request.query.q) }));
    app.get('/staff/units', { onRequest: access, schema: { response: { 200: StaffUnitsResponseSchema, ...errors } } },
      async () => ({ data: await repository.units() }));
    app.get('/funding-codes', { onRequest: access, schema: { response: { 200: PersonnelFundingResponseSchema, ...errors } } },
      async () => ({ data: await repository.fundingCodes() }));
  }
  app.post<{ Body: ServiceCommission }>('/service-commissions/pdf', {
    onRequest: write,
    schema: { body: ServiceCommissionSchema, response: { ...errors, 422: ServiceCommissionErrorsSchema } },
  }, async (request, reply) => {
    let fields = validateCommission(request.body);
    let bytes: Uint8Array | undefined;
    if (!Object.keys(fields).length) ({ bytes, fields } = await commissionPdf(request.body));
    if (Object.keys(fields).length) return reply.code(422).send({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los campos indicados.', requestId: request.id, fields } });
    const { staffId, name, unit, position, group, category, categoryOther, plant, funding } = request.body;
    await repository?.remember({ staffId, name, unit, rut: null,
      commission: { position: position.trim(), group, category, categoryOther: category === 'otro' ? categoryOther.trim() : '', plant } }, funding);
    return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', 'attachment; filename="comision-servicios.pdf"').header('Cache-Control', 'no-store').send(Buffer.from(bytes!));
  });
  app.post<{ Body: LeaveRequest }>('/leave-requests/pdf', {
    onRequest: write,
    schema: { body: LeaveRequestSchema, response: { ...errors, 422: PersonnelPdfErrorsSchema } },
  }, async (request, reply) => {
    let fields = validateLeave(request.body);
    let bytes: Uint8Array | undefined;
    if (!Object.keys(fields).length) ({ bytes, fields } = await leavePdf(request.body));
    if (Object.keys(fields).length) return reply.code(422).send({ error: { code: 'VALIDATION_ERROR', message: 'Revisa los campos indicados.', requestId: request.id, fields } });
    const { staffId, name, unit, rut } = request.body;
    await repository?.remember({ staffId, name, unit, rut, commission: null });
    return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', 'attachment; filename="solicitud-permiso.pdf"').header('Cache-Control', 'no-store').send(Buffer.from(bytes!));
  });
}

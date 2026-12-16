import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { ApiError } from './infrastructure/errors.js';
import { authRoutes, SESSION_COOKIE, type AuthConfig } from './modules/auth/routes/index.js';
import type { AuthService } from './modules/auth/services/auth.js';
import type { GoogleService } from './modules/auth/services/google.js';
import { academicRoutes, type AuthenticateAcademic } from './modules/academic/routes/index.js';
import { AcademicService, type AcademicReadRepository } from './modules/academic/services/academic.js';

import { PurchaseRepository } from './modules/purchases/repositories/purchases.js';
import { PurchaseService } from './modules/purchases/services/purchases.js';
import { purchaseRoutes } from './modules/purchases/routes/index.js';
import { personnelRoutes } from './modules/personnel/routes/index.js';
import type { PersonnelRepository } from './modules/personnel/repository.js';
import { assetRoutes } from './modules/assets/routes/index.js';
import type { AssetRepository } from './modules/assets/repositories/assets.js';
import { registerFrontend } from './infrastructure/plugins/frontend.js';
import type { ExtractionService } from './modules/purchases/services/extractions.js';
import type { PurchaseCapabilities } from '@cenit/contracts/purchases';
import { defaultPurchaseCapabilities } from './modules/purchases/services/config.js';
import type { PurchaseSheetsRepository } from './modules/purchases/repositories/sheets.js';
import { usersRoutes } from './modules/auth/routes/users.js';
import type { UsersRepository } from './modules/auth/repositories/users.js';
import type { CaptureReceipts } from './modules/purchases/services/capture-receipts.js';

const normalizeAddress = (address: string) => address.toLowerCase().replace(/^::ffff:/, '');

export function buildAcademicApp(options: { repository: AcademicReadRepository; purchases?: PurchaseRepository; assets?: AssetRepository; personnel?: PersonnelRepository; users?: UsersRepository; purchaseCapabilities?: PurchaseCapabilities; sheets?: { repository: PurchaseSheetsRepository; spreadsheetId: string }; extraction?: ExtractionService; captureReceipts?: CaptureReceipts; frontendRoot?: string; authenticate?: AuthenticateAcademic; trustedProxyAddresses?: string[]; auth?: { service: AuthService; config: AuthConfig; google?: GoogleService } }) {
  if (options.auth && options.authenticate) throw new Error('No combinar sesión real con adaptador de identidad de prueba.');
  const trustedProxyAddresses = new Set((options.trustedProxyAddresses ?? []).map(address => {
    if (isIP(address) === 0) throw new Error('CENIT_TRUSTED_PROXY_IP inválida.');
    return normalizeAddress(address);
  }));
  const trustProxy = trustedProxyAddresses.size ? (address: string, hop: number) => hop === 0 && trustedProxyAddresses.has(normalizeAddress(address)) : false;
  const app = Fastify({ bodyLimit: 128 * 1024, trustProxy, genReqId: () => randomUUID(), ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });
  // Query-only coercion keeps HTTP pagination usable without accepting role/body coercion.
  app.addHook('preValidation', async request => {
    if (request.routeOptions.url !== '/api/v1/academic/students') return;
    const query = request.query as Record<string, unknown>;
    query.page ??= 1; query.pageSize ??= 20;
    for (const key of ['page', 'pageSize']) if (typeof query[key] === 'string' && /^[1-9][0-9]*$/.test(query[key])) query[key] = Number(query[key]);
  });
  app.addHook('onSend', async (request, reply) => { reply.header('X-Request-Id', request.id); reply.header('Cache-Control', 'no-store'); });
  app.setErrorHandler((error: Error & { validation?: unknown; code?: string }, request, reply) => {
    let status = 500; let code = 'INTERNAL_ERROR'; let message = 'No fue posible completar la solicitud.';
    if (error instanceof ApiError) { status = error.status; code = error.code; message = error.message; }
    else if (error.code === 'AUTH_RATE_LIMIT') { status = 429; code = 'RATE_LIMIT_EXCEEDED'; message = 'Demasiados intentos. Inténtalo más tarde.'; }
    else if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') { status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'La solicitud supera el tamaño permitido.'; }
    else if (error.validation || ['FST_ERR_CTP_INVALID_JSON_BODY', 'FST_ERR_CTP_EMPTY_JSON_BODY', 'FST_ERR_CTP_INVALID_MEDIA_TYPE', 'FST_ERR_CTP_BODY_TOO_LARGE'].includes(error.code ?? '')) { status = 400; code = 'VALIDATION_ERROR'; message = 'Revisa los datos de la solicitud.'; }
    else if (['42P01', 'ECONNREFUSED', '57P01', '57P03', 'ETIMEDOUT', '08006', '53300'].includes(error.code ?? '')) { status = 503; code = 'SERVICE_UNAVAILABLE'; message = 'El servicio no está disponible.'; }
    return reply.status(status).send({ error: { code, message, requestId: request.id } });
  });
  if (options.frontendRoot) registerFrontend(app, options.frontendRoot);
  else app.setNotFoundHandler((request, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Recurso inexistente.', requestId: request.id } }));
  if (options.auth) {
    app.register(cookie);
    app.register(rateLimit, { global: false, errorResponseBuilder: () => Object.assign(new Error('Rate limit'), { code: 'AUTH_RATE_LIMIT', statusCode: 429 }) });
    app.register(authRoutes, { prefix: '/api/v1/auth', ...options.auth });
  }
  const authenticate: AuthenticateAcademic = options.auth ? async request => {
    const session = await options.auth!.service.session(request.cookies[SESSION_COOKIE]);
    return session ? { accountId: session.data.account.id, role: session.data.account.role } : null;
  } : options.authenticate ?? (async () => null);
  if (options.users) app.register(usersRoutes, { prefix: '/api/v1/users', repository: options.users, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  app.register(academicRoutes, { prefix: '/api/v1/academic', service: new AcademicService(options.repository), authenticate });
  app.register(personnelRoutes, { prefix: '/api/v1/personnel', authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [], repository: options.personnel });
  if (options.assets) app.register(assetRoutes, { prefix: '/api/v1/assets', repository: options.assets, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  if (options.purchases) app.register(purchaseRoutes, { prefix: '/api/v1/purchases', service: new PurchaseService(options.purchases, options.captureReceipts), capabilities: options.purchaseCapabilities ?? defaultPurchaseCapabilities, sheets: options.sheets, extraction: options.extraction, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  return app;
}

import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { ApiError } from './infrastructure/errors.js';
import { logFailure } from './infrastructure/log.js';
import { authRoutes, SESSION_COOKIE, type AuthConfig } from './modules/acceso/routes/index.js';
import type { Authenticate } from './modules/acceso/services/principal.js';
import type { AuthService } from './modules/acceso/services/auth.js';
import type { GoogleService } from './modules/acceso/services/google.js';
import { academicRoutes } from './modules/academico/routes/index.js';
import { catalogRoutes } from './modules/academico/routes/catalog.js';
import type { CatalogRepository } from './modules/academico/repositories/catalog.js';
import { AcademicService, type AcademicReadRepository } from './modules/academico/services/academic.js';

import { PurchaseRepository } from './modules/compras/repositories/purchases.js';
import { PurchaseService } from './modules/compras/services/purchases.js';
import { purchaseRoutes } from './modules/compras/routes/index.js';
import { personnelRoutes } from './modules/personal/routes/index.js';
import type { PersonnelRepository } from './modules/personal/repository.js';
import { registrarRutasBienes } from './modules/bienes/routes/index.js';
import type { RepositorioBienes } from './modules/bienes/repositories/bienes.js';
import { registerFrontend } from './infrastructure/plugins/frontend.js';
import type { ExtractionService } from './modules/compras/services/extractions.js';
import type { PurchaseCapabilities } from '@cenit/contracts/purchases';
import { defaultPurchaseCapabilities } from './modules/compras/services/config.js';
import type { PurchaseSheetsRepository } from './modules/compras/repositories/sheets.js';
import { usersRoutes } from './modules/acceso/routes/users.js';
import type { UsersRepository } from './modules/acceso/repositories/users.js';
import { accessPolicyRoutes } from './modules/acceso/routes/access-policy.js';
import type { AccessPolicyRepository } from './modules/acceso/repositories/access-policy.js';
import type { CaptureReceipts } from './modules/compras/services/capture-receipts.js';

const normalizeAddress = (address: string) => address.toLowerCase().replace(/^::ffff:/, '');

export function crearAplicacionApi(options: { repositorioAcademico: AcademicReadRepository; catalogs?: CatalogRepository; purchases?: PurchaseRepository; assets?: RepositorioBienes; personnel?: PersonnelRepository; users?: UsersRepository; accessPolicy?: AccessPolicyRepository; purchaseCapabilities?: PurchaseCapabilities; sheets?: { repository: PurchaseSheetsRepository; spreadsheetId: string }; extraction?: ExtractionService; captureReceipts?: CaptureReceipts; frontendRoot?: string; authenticate?: Authenticate; trustedProxyAddresses?: string[]; auth?: { service: AuthService; config: AuthConfig; google?: GoogleService } }) {
  if (options.auth && options.authenticate) throw new Error('No combinar sesión real con adaptador de identidad de prueba.');
  const trustedProxyAddresses = new Set((options.trustedProxyAddresses ?? []).map(address => {
    if (isIP(address) === 0) throw new Error('CENIT_TRUSTED_PROXY_IP inválida.');
    return normalizeAddress(address);
  }));
  const trustProxy = trustedProxyAddresses.size ? (address: string, hop: number) => hop === 0 && trustedProxyAddresses.has(normalizeAddress(address)) : false;
  const app = Fastify({ bodyLimit: 128 * 1024, trustProxy, genReqId: () => randomUUID(), ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });
  app.addHook('onSend', async (request, reply) => {
    reply.header('X-Request-Id', request.id); reply.header('Cache-Control', 'no-store');
    // Protecciones del navegador para páginas, datos y archivos, sea cual sea el proxy que los publique.
    reply.header('X-Content-Type-Options', 'nosniff'); reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // Sólo con HTTPS: la cookie segura es la señal de que la instalación lo usa.
    if (options.auth?.config.cookieSecure) reply.header('Strict-Transport-Security', 'max-age=31536000');
  });
  app.setErrorHandler((error: Error & { validation?: unknown; code?: string }, request, reply) => {
    let status = 500; let code = 'INTERNAL_ERROR'; let message = 'No fue posible completar la solicitud.';
    if (error instanceof ApiError) { status = error.status; code = error.code; message = error.message; }
    else if (error.code === 'AUTH_RATE_LIMIT') { status = 429; code = 'RATE_LIMIT_EXCEEDED'; message = 'Demasiados intentos. Inténtalo más tarde.'; }
    else if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') { status = 413; code = 'PAYLOAD_TOO_LARGE'; message = 'La solicitud supera el tamaño permitido.'; }
    else if (error.validation || ['FST_ERR_CTP_INVALID_JSON_BODY', 'FST_ERR_CTP_EMPTY_JSON_BODY', 'FST_ERR_CTP_INVALID_MEDIA_TYPE', 'FST_ERR_CTP_BODY_TOO_LARGE'].includes(error.code ?? '')) { status = 400; code = 'VALIDATION_ERROR'; message = 'Revisa los datos de la solicitud.'; }
    // PostgreSQL no admite el carácter nulo en un texto: es un dato inválido, no una falla.
    else if (['22021', '22P05'].includes(error.code ?? '')) { status = 400; code = 'VALIDATION_ERROR'; message = 'El texto contiene un carácter que no se puede guardar ni buscar.'; }
    else if (['42P01', 'ECONNREFUSED', '57P01', '57P03', 'ETIMEDOUT', '08006', '53300'].includes(error.code ?? '')) { status = 503; code = 'SERVICE_UNAVAILABLE'; message = 'El servicio no está disponible.'; }
    if (status >= 500 && !(error instanceof ApiError)) logFailure('request_failed', error, { requestId: request.id, method: request.method, route: request.routeOptions.url ?? 'sin ruta', status });
    return reply.status(status).send({ error: { code, message, requestId: request.id } });
  });
  if (options.frontendRoot) registerFrontend(app, options.frontendRoot);
  else app.setNotFoundHandler((request, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Recurso inexistente.', requestId: request.id } }));
  if (options.auth) {
    app.register(cookie);
    app.register(rateLimit, { global: false, errorResponseBuilder: () => Object.assign(new Error('Rate limit'), { code: 'AUTH_RATE_LIMIT', statusCode: 429 }) });
    app.register(authRoutes, { prefix: '/api/v1/auth', ...options.auth });
  }
  const authenticate: Authenticate = options.auth ? async request => {
    const session = await options.auth!.service.session(request.cookies[SESSION_COOKIE]);
    return session ? { accountId: session.data.account.id, role: session.data.account.role } : null;
  } : options.authenticate ?? (async () => null);
  if (options.users) app.register(usersRoutes, { prefix: '/api/v1/users', repository: options.users, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  if (options.accessPolicy) app.register(accessPolicyRoutes, { prefix: '/api/v1/access-policy', repository: options.accessPolicy, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  app.register(academicRoutes, { prefix: '/api/v1/academic', service: new AcademicService(options.repositorioAcademico), authenticate });
  if (options.catalogs) app.register(catalogRoutes, { prefix: '/api/v1/academic/catalogs', repository: options.catalogs, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  app.register(personnelRoutes, { prefix: '/api/v1/personnel', authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [], repository: options.personnel });
  if (options.assets) app.register(registrarRutasBienes, { prefix: '/api/v1/assets', repository: options.assets, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  if (options.purchases) app.register(purchaseRoutes, { prefix: '/api/v1/purchases', service: new PurchaseService(options.purchases, options.captureReceipts), capabilities: options.purchaseCapabilities ?? defaultPurchaseCapabilities, sheets: options.sheets, extraction: options.extraction, authenticate, allowedOrigins: options.auth?.config.allowedOrigins ?? [] });
  return app;
}

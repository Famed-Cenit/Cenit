import { fileURLToPath } from 'node:url';
import { crearAplicacionApi } from './app.js';
import { createPool, databaseUrl } from './infrastructure/database/connection.js';
import { createReadiness } from './infrastructure/database/readiness.js';
import { AcademicRepository } from './modules/academico/repositories/academic.js';
import { CatalogRepository } from './modules/academico/repositories/catalog.js';
import { UsersRepository } from './modules/acceso/repositories/users.js';
import { AccessPolicyRepository } from './modules/acceso/repositories/access-policy.js';
import { AuthRepository } from './modules/acceso/repositories/auth.js';
import { AuthService } from './modules/acceso/services/auth.js';
import { GoogleRepository } from './modules/acceso/repositories/google.js';
import { GoogleService, googleTokenVerifier, readGoogleConfig } from './modules/acceso/services/google.js';
import { readAuthConfig } from './modules/acceso/routes/index.js';
import { PurchaseRepository } from './modules/compras/repositories/purchases.js';
import { ExtractionService, httpExtractionProcessor } from './modules/compras/services/extractions.js';
import { readPurchaseCapabilities } from './modules/compras/services/config.js';
import { PurchaseSheetsRepository } from './modules/compras/repositories/sheets.js';
import { createGoogleSheetsWriter, readSheetsTarget, startSheetsSync } from './modules/compras/services/sheets.js';
import { RepositorioBienes } from './modules/bienes/repositories/bienes.js';
import { PersonnelRepository } from './modules/personal/repository.js';
import { mindicadorUf } from './modules/bienes/services/uf.js';
import { readCaptureReceipts } from './modules/compras/services/capture-receipts.js';

export function createRuntimeApp() {
  const config = readAuthConfig();
  const captureReceipts = readCaptureReceipts();
  const extraction = new ExtractionService(process.env.OCR_URL ? httpExtractionProcessor(process.env.OCR_URL) : undefined, captureReceipts);
  const purchaseCapabilities = readPurchaseCapabilities();
  const target = purchaseCapabilities.sheetsSyncEnabled ? readSheetsTarget() : undefined;
  const writer = target ? createGoogleSheetsWriter(target.spreadsheetId, target.keyFile) : undefined;
  const pool = createPool();
  const accessPolicy = new AccessPolicyRepository(pool);
  const auth = new AuthService(new AuthRepository(pool), undefined, accessPolicy.allows);
  const googleConfig = readGoogleConfig();
  const google = new GoogleService(googleConfig, new GoogleRepository(pool), auth, googleConfig.enabled ? googleTokenVerifier(googleConfig.clientId) : undefined);
  const purchases = new PurchaseRepository(pool);
  const sheets = target ? { repository: new PurchaseSheetsRepository(pool, purchases), spreadsheetId: target.spreadsheetId } : undefined;
  const readiness = createReadiness(databaseUrl(), fileURLToPath(new URL('../../../db/migrations/', import.meta.url)));
  const trustedProxyAddresses = process.env.CENIT_TRUSTED_PROXY_IP ? [process.env.CENIT_TRUSTED_PROXY_IP] : [];
  const app = crearAplicacionApi({ users: new UsersRepository(pool, accessPolicy.allows), accessPolicy, extraction, captureReceipts, repositorioAcademico: new AcademicRepository(pool), catalogs: new CatalogRepository(pool), purchases, assets: new RepositorioBienes(pool, mindicadorUf()), personnel: new PersonnelRepository(pool), purchaseCapabilities, sheets, trustedProxyAddresses, frontendRoot: process.env.NODE_ENV === 'production' ? fileURLToPath(new URL('../../web/dist/', import.meta.url)) : undefined, auth: { service: auth, google, config } });
  if (sheets && writer) {
    let stop: (() => Promise<void>) | undefined;
    app.addHook('onReady', async () => { stop = startSheetsSync(sheets.repository, sheets.spreadsheetId, writer); });
    app.addHook('preClose', async () => { await stop?.(); });
  }
  app.addHook('onClose', async () => { await Promise.all([pool.end(), readiness.close()]); });
  app.get('/health/live', () => ({ status: 'live' }));
  app.get('/health/ready', async (_request, reply) => {
    const ready = await readiness.check();
    return reply.status(ready ? 200 : 503).send({ status: ready ? 'ready' : 'unavailable' });
  });
  return app;
}

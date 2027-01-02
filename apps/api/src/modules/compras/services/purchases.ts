import { validateCreatePurchase, validatePurchasePayload, validatePurchaseListQuery, type CreatePurchase, type ImportRequest, type PurchaseListQuery, type PurchasePayment, type UpdatePurchase } from '@cenit/contracts/purchases';
import { ApiError } from '../../../infrastructure/errors.js';
import { PurchaseRepository } from '../repositories/purchases.js';
import type { CaptureReceipts } from './capture-receipts.js';
import { writePurchaseWorkbook } from './export.js';
import { readPurchaseSheet } from './import.js';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finished } from 'node:stream/promises';

// PostgreSQL has no year zero; the contract already limits the year to four digits.
function parseYear(year?: string) {
  if (year === undefined) return null;
  const value = Number(year);
  if (value < 1) throw new ApiError(400, 'VALIDATION_ERROR', 'El año debe ser mayor que cero.');
  return value;
}

export class PurchaseService {
  constructor(private readonly repository: PurchaseRepository, private readonly receipts?: CaptureReceipts) {}
  create(input: CreatePurchase, accountId: string) {
    if (validateCreatePurchase(input).length) throw new ApiError(400, 'VALIDATION_ERROR', 'Revisa los formatos y los campos obligatorios.');
    const origin = input.origin;
    if (origin?.type === 'image_capture') {
      if (!this.receipts) throw new ApiError(503, 'EXTRACTION_UNAVAILABLE', 'La verificación de captura no está disponible.');
      this.receipts.verify(origin, accountId, true);
    }
    return this.repository.create(input, accountId, () => {
      if (origin?.type === 'image_capture') this.receipts!.verify(origin, accountId);
    });
  }
  update(id: string, input: UpdatePurchase) {
    const { expectedVersion, ...payload } = input;
    if (validatePurchasePayload(payload).length) throw new ApiError(400, 'VALIDATION_ERROR', 'Revisa los formatos y los campos obligatorios.');
    return this.repository.update(id, payload, expectedVersion);
  }
  list(query: PurchaseListQuery) {
    if (validatePurchaseListQuery(query).length) throw new ApiError(400, 'INVALID_FILTER', 'Revisa las fechas y los filtros de búsqueda.');
    return this.repository.list(query);
  }
  async export(query: PurchaseListQuery, signal: AbortSignal) {
    if (validatePurchaseListQuery(query).length) throw new ApiError(400, 'INVALID_FILTER', 'Revisa las fechas y los filtros de búsqueda.');
    signal.throwIfAborted();
    const directory = await mkdtemp(join(tmpdir(), 'cenit-export-'));
    const cleanup = () => rm(directory, { recursive: true, force: true, maxRetries: 3 });
    const filename = join(directory, 'registro.xlsx');
    const output = createWriteStream(filename, { flags: 'wx', mode: 0o600, signal });
    const completed = finished(output);
    const generation = writePurchaseWorkbook(output, consume => this.repository.export(query, consume, signal));
    try {
      await Promise.all([completed, generation]);
      signal.throwIfAborted();
      return { stream: createReadStream(filename, { signal }), cleanup };
    } catch (error) {
      output.destroy();
      await Promise.allSettled([completed, generation]);
      await cleanup();
      throw error;
    }
  }
  async previewImport(file: Buffer) { return { data: await this.repository.previewImport(await readPurchaseSheet(file)) }; }
  async importSheet(file: Buffer, request: ImportRequest, accountId: string) { return { data: await this.repository.importSheet(await readPurchaseSheet(file), request, accountId) }; }
  async get(id: string) {
    const record = await this.repository.get(id);
    if (!record) throw new ApiError(404, 'NOT_FOUND', 'Solicitud inexistente.');
    return { data: record };
  }
  setPaymentSituation(id: string, input: PurchasePayment) { return this.repository.setPaymentSituation(id, input.expectedVersion, input.paymentSituation.trim()); }
  async catalog() { return { data: await this.repository.catalog() }; }
  async providers(q: string) { return { data: await this.repository.providers(q) }; }
  summary(year?: string) { return this.repository.summary(parseYear(year)); }
  async projects(year?: string) { return { data: await this.repository.projects(parseYear(year)) }; }
  async project(code: string, year?: string) {
    const data = await this.repository.project(code, parseYear(year));
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'El proyecto no está en el catálogo ni en las compras registradas.');
    return { data };
  }
  delete(id: string, version: number) { return this.repository.delete(id, version); }
}

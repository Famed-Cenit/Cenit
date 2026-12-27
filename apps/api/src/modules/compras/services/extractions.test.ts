import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { Value } from '@sinclair/typebox/value';
import { CaptureOriginSchema, CreatePurchaseSchema, validateExtractionResponse } from '@cenit/contracts/purchases';
import { extractionExamples } from '../../../../../../packages/contracts/src/purchases/examples.js';
import { manualPurchaseExample } from '../../../../../../packages/contracts/src/purchases/record-examples.js';
import { CaptureReceipts } from './capture-receipts.js';
import { ExtractionService, httpExtractionProcessor, type ExtractionProcessor } from './extractions.js';
import { purchaseRoutes } from '../routes/index.js';
import type { PurchaseService } from './purchases.js';
import { ApiError } from '../../../infrastructure/errors.js';

const account = randomUUID();
const metadata = { type: 'image_capture' as const, extractionId: randomUUID(), processorVersion: 'ppocr5-latin-grid8-v1', processedAt: new Date(1000).toISOString() };
const success: ExtractionProcessor = async (image, name, mime) => {
  const result = structuredClone(extractionExamples[0]!.response); result.data.captureLayout = { status: 'compatible', signals: ['request_title', 'header_fields', 'line_section', 'eight_column_table'] };
  result.data.input = { name, mimeType: mime as 'image/png', bytes: image.length, width: 1200, height: 900 };
  return result;
};
describe('capture receipt', () => {
  it('binds metadata and account; rejects tampering, future, expiry and short key', () => {
    const now = 2000; const receipts = new CaptureReceipts(randomBytes(32), () => now);
    const origin = receipts.issue(metadata, account);
    expect(Value.Check(CaptureOriginSchema, origin)).toBe(true);
    expect(Value.Check(CreatePurchaseSchema, { ...manualPurchaseExample, operationId: randomUUID(), origin })).toBe(true);
    expect(() => receipts.verify(origin, account)).not.toThrow();
    for (const invalid of [{ ...origin, extractionId: randomUUID() }, { ...origin, processorVersion: 'other' }, { ...origin, processedAt: new Date(3000).toISOString() }]) expect(() => receipts.verify(invalid, account)).toThrow();
    expect(() => receipts.verify(origin, randomUUID())).toThrow();
    const later = new CaptureReceipts(randomBytes(32));
    expect(() => later.verify(origin, account)).toThrow();
    const key = randomBytes(32); const expired = new CaptureReceipts(key, () => 1000+7200000);
    const token = expired.issue(metadata, account);
    expect(() => expired.verify(token, account)).toThrow();
    expect(() => expired.verify(token, account, true)).not.toThrow();
    expect(() => new CaptureReceipts(Buffer.alloc(4))).toThrow();
  });
});
describe('extraction service', () => {
  const receipts = new CaptureReceipts(randomBytes(32));
  it('reports an unavailable HTTP worker without blaming the image', async () => {
    const worker = Fastify();
    worker.post('/extract', (_request, reply) => reply.code(503).send({ code: 'EXTRACTION_UNAVAILABLE' }));
    worker.addContentTypeParser('image/png', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    const url = await worker.listen({ host: '127.0.0.1', port: 0 });
    try {
      await expect(httpExtractionProcessor(url)(Buffer.from('fake'), 'fake.png', 'image/png', new AbortController().signal))
        .rejects.toMatchObject({ status: 503, code: 'EXTRACTION_UNAVAILABLE', message: 'El procesador no está disponible. Reintenta en unos instantes.' });
    } finally { await worker.close(); }
  });
  it('keeps a busy worker apart from a failed one', async () => {
    const worker = Fastify();
    worker.post('/extract', (_request, reply) => reply.code(503).send({ code: 'EXTRACTION_BUSY' }));
    worker.addContentTypeParser('image/png', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    const url = await worker.listen({ host: '127.0.0.1', port: 0 });
    try {
      await expect(httpExtractionProcessor(url)(Buffer.from('fake'), 'fake.png', 'image/png', new AbortController().signal))
        .rejects.toMatchObject({ status: 503, code: 'EXTRACTION_BUSY' });
    } finally { await worker.close(); }
  });
  it('validates output and emits verifiable provenance without persistence', async () => {
    const result = await new ExtractionService(success, receipts).extract(Buffer.from('test'), 'fake.png', 'image/png', account, new AbortController().signal);
    expect(validateExtractionResponse(result)).toEqual([]);
    expect(() => receipts.verify(result.data.origin!, account)).not.toThrow();
  });
  it('rejects unavailable, invalid output and processor errors', async () => {
    for (const service of [new ExtractionService(), new ExtractionService(async () => ({}), receipts), new ExtractionService(async () => { throw new Error('internal SQL'); }, receipts)]) {
      await expect(service.extract(Buffer.from('test'), 'fake.png', 'image/png', account, new AbortController().signal)).rejects.toMatchObject({ status: 503, code: 'EXTRACTION_UNAVAILABLE' });
    }
  });
  const read = (service: ExtractionService, name = 'fake.png', signal = new AbortController().signal) => service.extract(Buffer.from('test'), name, 'image/png', account, signal);
  it('reads two simultaneous batches of 15 one at a time, taking turns, without rejecting any', async () => {
    let running = 0, most = 0; const order: string[] = [];
    const service = new ExtractionService(async (...args) => {
      most = Math.max(most, ++running); order.push(args[1][0]!);
      await new Promise(resolve => setTimeout(resolve, 1)); running--;
      return success(...args);
    }, receipts);
    // Como en la pantalla: cada persona manda la siguiente cuando recibe la anterior.
    const batch = async (person: string) => { for (let i = 0; i < 15; i++) await read(service, `${person}-${i}.png`); };
    await Promise.all([batch('a'), batch('b')]);
    expect(most).toBe(1);
    expect(order).toHaveLength(30);
    expect(order.join('')).toBe('ab'.repeat(15));
  });
  it('passes bounded cancellation to the processor and drops a cancelled read from the line', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const seen: string[] = [];
    const service = new ExtractionService(async (...args) => { expect(args[3]).toBeInstanceOf(AbortSignal); seen.push(args[1]); await gate; return success(...args); }, receipts);
    const leaving = new AbortController();
    const first = read(service, 'first.png'), second = read(service, 'second.png', leaving.signal), third = read(service, 'third.png');
    leaving.abort();
    await expect(second).rejects.toMatchObject({ status: 503, code: 'EXTRACTION_UNAVAILABLE' });
    await expect(read(service, 'gone.png', leaving.signal)).rejects.toMatchObject({ status: 503 });
    release(); await Promise.all([first, third]);
    expect(seen).toEqual(['first.png', 'third.png']);
  });
  it('answers busy only when the line is full, and accepts reads again once it drains', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const service = new ExtractionService(async (...args) => { await gate; return success(...args); }, receipts, 60_000, 1);
    const first = read(service), second = read(service);
    await expect(read(service)).rejects.toMatchObject({ status: 503, code: 'EXTRACTION_BUSY' });
    release(); await Promise.all([first, second]);
    await expect(read(service)).resolves.toBeDefined();
  });
  it('maps a controlled timeout and cancellation to unavailable, and releases its slot', async () => {
    const processor: ExtractionProcessor = async (_image, _name, _mime, signal) => new Promise((_resolve, reject) => {
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    const service = new ExtractionService(processor, receipts, 10);
    for (let i = 0; i < 2; i++) await expect(service.extract(Buffer.from('test'), 'fake.png', 'image/png', account, new AbortController().signal)).rejects.toMatchObject({ status: 503 });
    const controller = new AbortController(); controller.abort();
    await expect(service.extract(Buffer.from('test'), 'fake.png', 'image/png', account, controller.signal)).rejects.toMatchObject({ status: 503 });
  });
});

function multipart(file: Buffer, extra = '', field = 'file', mime = 'image/png') {
  return Buffer.concat([Buffer.from(`--boundary\r\nContent-Disposition: form-data; name="${field}"; filename="fake.png"\r\nContent-Type: ${mime}\r\n\r\n`), file, Buffer.from(`\r\n${extra}--boundary--\r\n`)]);
}
async function app() {
  const server = Fastify();
  server.setErrorHandler((error, request, reply) => {
    const e = error instanceof ApiError ? error : new ApiError(500, 'INTERNAL_ERROR', 'Error');
    reply.code(e.status).send({ error: { code: e.code, message: e.message, requestId: request.id } });
  });
  await server.register(purchaseRoutes, { capabilities: { sheetsSyncEnabled: false }, prefix: '/api/v1/purchases', service: {} as PurchaseService,
    authenticate: async request => request.headers['x-test-role'] ? { accountId: account, role: request.headers['x-test-role'] as 'administrativo' } : null,
    allowedOrigins: ['http://localhost:5173'], extraction: new ExtractionService(success, new CaptureReceipts(randomBytes(32))) });
  return server;
}
describe('extraction HTTP route', () => {
  it.each([['', 401], ['docente', 403], ['estudiante', 403], ['administrativo', 200]])('checks role %s before inference', async (role, status) => {
    const server = await app();
    try {
      const response = await server.inject({ method: 'POST', url: '/api/v1/purchases/extractions', headers: { 'x-test-role': role, origin: 'http://localhost:5173', 'content-type': 'multipart/form-data; boundary=boundary' }, payload: multipart(Buffer.from('test')) });
      expect(response.statusCode).toBe(status);
    } finally { await server.close(); }
  });
  it('rejects missing Origin, extra fields/files, wrong MIME and oversized uploads', async () => {
    const server = await app();
    try {
      const send = (payload: Buffer, origin = 'http://localhost:5173') => server.inject({ method: 'POST', url: '/api/v1/purchases/extractions', headers: { 'x-test-role': 'administrativo', origin, 'content-type': 'multipart/form-data; boundary=boundary' }, payload });
      expect((await send(multipart(Buffer.from('test')), '')).statusCode).toBe(403);
      expect((await send(multipart(Buffer.from('test'), '', 'other'))).statusCode).toBe(400);
      expect((await send(multipart(Buffer.from('test'), '--boundary\r\nContent-Disposition: form-data; name="extra"\r\n\r\nx\r\n'))).statusCode).toBe(400);
      expect((await send(multipart(Buffer.from('test'), '--boundary\r\nContent-Disposition: form-data; name="file"; filename="b.png"\r\nContent-Type: image/png\r\n\r\nx\r\n'))).statusCode).toBe(400);
      expect((await send(multipart(Buffer.from('test'), '', 'file', 'application/pdf'))).statusCode).toBe(415);
      expect((await send(multipart(Buffer.alloc(5*1024*1024+1)))).statusCode).toBe(413);
    } finally { await server.close(); }
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractionExamples } from '../../../../../../packages/contracts/src/purchases/examples.js';
import { extractPurchase } from './purchases.js';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const failure = (code: string) => reply(503, { error: { code, message: 'No disponible.', requestId: 'prueba' } });
const result = structuredClone(extractionExamples[0]!.response);
result.data.captureLayout = { status: 'compatible', signals: ['request_title', 'header_fields', 'line_section', 'eight_column_table'] };
result.data.origin = { type: 'image_capture', extractionId: result.data.extractionId, processorVersion: 'prueba', processedAt: new Date(0).toISOString(), receipt: 'a'.repeat(43) };
const file = () => new File(['x'], 'captura.png', { type: 'image/png' });

describe('extractPurchase cuando el lector está ocupado', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const serve = (...replies: (() => Response)[]) => {
    const fetch = vi.fn(async () => (replies.length > 1 ? replies.shift()! : replies[0]!)());
    vi.stubGlobal('fetch', fetch); vi.useFakeTimers();
    return fetch;
  };
  it('insiste y entrega la lectura cuando se libera', async () => {
    const fetch = serve(() => failure('EXTRACTION_BUSY'), () => failure('EXTRACTION_BUSY'), () => reply(200, result));
    const read = extractPurchase(file(), new AbortController().signal);
    await vi.advanceTimersByTimeAsync(6000);
    await expect(read).resolves.toMatchObject({ data: { status: 'reviewRequired' } });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('no insiste para siempre', async () => {
    const fetch = serve(() => failure('EXTRACTION_BUSY'));
    const read = expect(extractPurchase(file(), new AbortController().signal)).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(60_000);
    await read;
    expect(fetch).toHaveBeenCalledTimes(11);
  });
  it('no reintenta una captura que no se puede leer y deja de esperar al cancelar', async () => {
    const broken = serve(() => failure('EXTRACTION_UNAVAILABLE'));
    await expect(extractPurchase(file(), new AbortController().signal)).rejects.toMatchObject({ status: 503 });
    expect(broken).toHaveBeenCalledTimes(1);
    const busy = serve(() => failure('EXTRACTION_BUSY'));
    const controller = new AbortController();
    const read = expect(extractPurchase(file(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(1000); controller.abort();
    await read;
    expect(busy).toHaveBeenCalledTimes(1);
  });
});

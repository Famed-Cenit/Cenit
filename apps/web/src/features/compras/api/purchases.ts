import { Value } from '@sinclair/typebox/value';
import type { TSchema, Static } from '@sinclair/typebox';
import { ImportPreviewResponseSchema, ImportResponseSchema, type ImportRequest, PurchaseResponseSchema, PurchaseListResponseSchema, PurchaseSummaryResponseSchema, PurchaseProjectsResponseSchema, PurchaseProjectSummaryResponseSchema, PurchaseDeletionResponseSchema, PurchaseCapabilitiesResponseSchema, PurchaseSheetsResponseSchema, PurchaseCatalogResponseSchema, PurchaseProvidersResponseSchema, validateExtractionResponse, type ExtractionResponse, type CreatePurchase, type PurchaseFilters, type PurchaseListQuery, type UpdatePurchase } from '@cenit/contracts/purchases';
import { ErrorResponseSchema } from '@cenit/contracts';
import { api, HttpError } from '../../../shared/lib/http.js';

async function read<T extends TSchema>(schema: T, response: Response): Promise<Static<T>> {
  const body: unknown = await response.json();
  if (!Value.Check(schema, body)) throw new HttpError(0, 'El servidor devolvió datos con un formato inesperado.');
  return body as Static<T>;
}
export const listPurchases = async (page: number, signal: AbortSignal, filters: PurchaseFilters & Pick<PurchaseListQuery, 'withoutAccount'> = {}, view: Pick<PurchaseListQuery, 'sort' | 'pageSize'> = { pageSize: 20 }) => {
  const query = new URLSearchParams({ page: String(page), pageSize: String(view.pageSize), ...(view.sort ? { sort: view.sort } : {}), ...filters });
  return read(PurchaseListResponseSchema, await api(`/purchases?${query}`, { signal }));
};
export const downloadPurchaseExport = async (filters: PurchaseFilters, fileName: string, signal: AbortSignal) => {
  const query = new URLSearchParams({ page: '1', pageSize: '100', ...filters });
  const response = await api(`/purchases/export.xlsx?${query}`, { signal });
  const blob = await response.blob();
  signal.throwIfAborted();
  if (blob.type !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') throw new HttpError(0, 'El servidor no devolvió un archivo Excel válido.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
};
export const previewPurchaseImport = async (file: Blob, signal: AbortSignal) => {
  const body = new FormData(); body.append('file', file, 'planilla.xlsx');
  return read(ImportPreviewResponseSchema, await api('/purchases/imports/preview', { method: 'POST', body, signal }));
};
export const importPurchases = async ({ file, ...request }: ImportRequest & { file: Blob }) => {
  const body = new FormData(); body.append('request', JSON.stringify(request)); body.append('file', file, 'planilla.xlsx');
  return read(ImportResponseSchema, await api('/purchases/imports', { method: 'POST', body }));
};
export const getPurchaseCapabilities = async (signal: AbortSignal) => read(PurchaseCapabilitiesResponseSchema, await api('/purchases/capabilities', { signal }));
export const getPurchaseSheetsStatus = async (signal: AbortSignal, purchaseId?: string) => read(PurchaseSheetsResponseSchema, await api(`/purchases/sheets-sync${purchaseId ? `?purchaseId=${encodeURIComponent(purchaseId)}` : ''}`, { signal }));
export const getPurchase = async (id: string, signal: AbortSignal) => read(PurchaseResponseSchema, await api(`/purchases/${id}`, { signal }));
// Sin año se pide el resumen del año en curso; así Inicio usa la misma ruta que antes al abrir.
export const getPurchaseSummary = async (signal: AbortSignal, year?: string) => read(PurchaseSummaryResponseSchema, await api(`/purchases/summary${year ? `?year=${year}` : ''}`, { signal }));
export const listPurchaseProjects = async (signal: AbortSignal, year?: string) => read(PurchaseProjectsResponseSchema, await api(`/purchases/projects${year ? `?year=${year}` : ''}`, { signal }));
export const getPurchaseProject = async (code: string, signal: AbortSignal, year?: string) => read(PurchaseProjectSummaryResponseSchema, await api(`/purchases/projects/${encodeURIComponent(code)}${year ? `?year=${year}` : ''}`, { signal }));
export const deletePurchase = async (id: string, expectedVersion: number) => read(PurchaseDeletionResponseSchema, await api(`/purchases/${id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion }) }));
export const createPurchase = async (input: CreatePurchase) => read(PurchaseResponseSchema, await api('/purchases', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }));
export const updatePurchase = async (id: string, input: UpdatePurchase) => read(PurchaseResponseSchema, await api(`/purchases/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }));
export const setPaymentSituation = async (id: string, expectedVersion: number, paymentSituation: string) => read(PurchaseResponseSchema, await api(`/purchases/${id}/payment-situation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion, paymentSituation }) }));
export const getPurchaseCatalog = async (signal: AbortSignal) => read(PurchaseCatalogResponseSchema, await api('/purchases/catalog', { signal }));
export const findProviders = async (q: string, signal: AbortSignal) => read(PurchaseProvidersResponseSchema, await api(`/purchases/providers?${new URLSearchParams({ q })}`, { signal }));
const busyRetries = 10, busyDelayMs = 3000;
/** Código público del error del servidor, si lo trae. */
export const errorCode = (error: unknown) => error instanceof HttpError && Value.Check(ErrorResponseSchema, error.body) ? error.body.error.code : undefined;
const readerBusy = (error: unknown) => errorCode(error) === 'EXTRACTION_BUSY';
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  signal.throwIfAborted();
  const cancel = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, ms);
  signal.addEventListener('abort', cancel, { once: true });
});
// El servidor pone en fila las capturas de todos; sólo responde «ocupado» con la fila llena, y ahí se insiste un rato.
export async function extractPurchase(file: File, signal: AbortSignal): Promise<ExtractionResponse> {
  for (let attempt = 0; ; attempt++) {
    try { return await readCapture(file, signal); }
    catch (error) {
      if (attempt >= busyRetries || !readerBusy(error)) throw error;
      await pause(busyDelayMs, signal);
    }
  }
}
async function readCapture(file: File, signal: AbortSignal): Promise<ExtractionResponse> {
  const body = new FormData(); body.append('file', file);
  const response: unknown = await (await api('/purchases/extractions', { method: 'POST', body, signal })).json();
  if (validateExtractionResponse(response).length) throw new HttpError(0, 'El servidor devolvió candidatos con un formato inesperado.');
  const result = response as ExtractionResponse;
  if (!result.data.origin || !result.data.captureLayout) throw new HttpError(0, 'La respuesta no acredita el procesamiento de la captura.');
  return result;
}

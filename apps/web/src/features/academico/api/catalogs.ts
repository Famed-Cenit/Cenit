import { Value } from '@sinclair/typebox/value';
import { CatalogListResponseSchema, EditableCatalogResponseSchema, type CatalogCreate, type CatalogStatusUpdate, type CatalogSummary, type CatalogUpdate, type EditableCatalog } from '@cenit/contracts/academic';
import { api, HttpError } from '../../../shared/lib/http.js';

export type CatalogKey = { planId: string; version: string };
const path = ({ planId, version }: CatalogKey) => `/academic/catalogs/${encodeURIComponent(planId)}/${encodeURIComponent(version)}`;
const body = (method: string, input: object): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
async function catalog(url: string, options: RequestInit): Promise<EditableCatalog> {
  const value: unknown = await (await api(url, options)).json();
  if (!Value.Check(EditableCatalogResponseSchema, value)) throw new HttpError(0, 'No pudimos comprobar la malla. Recarga antes de seguir.');
  return value.data;
}
export async function listCatalogs(signal: AbortSignal): Promise<CatalogSummary[]> {
  const value: unknown = await (await api('/academic/catalogs/', { signal })).json();
  if (!Value.Check(CatalogListResponseSchema, value)) throw new HttpError(0, 'No pudimos comprobar las mallas.');
  return value.data;
}
export const getCatalog = (key: CatalogKey, signal?: AbortSignal) => catalog(path(key), { signal });
export const createCatalog = (input: CatalogCreate) => catalog('/academic/catalogs/', body('POST', input));
export const saveCatalog = (key: CatalogKey, input: CatalogUpdate) => catalog(path(key), body('PUT', input));
export const saveCatalogStatus = (key: CatalogKey, input: CatalogStatusUpdate) => catalog(`${path(key)}/status`, body('PUT', input));
export async function removeCatalog(key: CatalogKey, expectedRevision: number) { await api(path(key), body('DELETE', { expectedRevision })); }

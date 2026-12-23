import { useQuery } from '@tanstack/react-query';
import { Value } from '@sinclair/typebox/value';
import { PersonnelFundingResponseSchema, StaffSearchResponseSchema, StaffUnitsResponseSchema } from '@cenit/contracts';
import { api, HttpError } from '../../../shared/lib/http.js';

export async function searchStaff(query: string, signal: AbortSignal) {
  const response: unknown = await (await api(`/personnel/staff?q=${encodeURIComponent(query)}`, { signal })).json();
  if (!Value.Check(StaffSearchResponseSchema, response)) throw new HttpError(0, 'No se pudieron leer las sugerencias de funcionarios.');
  return response.data;
}

export function useStaffUnits() {
  return useQuery({ queryKey: ['personnel', 'staff-units'], queryFn: async ({ signal }) => {
    const response: unknown = await (await api('/personnel/staff/units', { signal })).json();
    if (!Value.Check(StaffUnitsResponseSchema, response)) throw new HttpError(0, 'No se pudieron leer las unidades de Personal.');
    return response.data;
  } }).data ?? [];
}

export function useFundingCodes() {
  return useQuery({ queryKey: ['personnel', 'funding-codes'], queryFn: async ({ signal }) => {
    const response: unknown = await (await api('/personnel/funding-codes', { signal })).json();
    if (!Value.Check(PersonnelFundingResponseSchema, response)) throw new HttpError(0, 'No se pudieron leer los códigos presupuestarios.');
    return response.data;
  } }).data ?? [];
}

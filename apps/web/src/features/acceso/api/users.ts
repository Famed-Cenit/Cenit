import type { TSchema, Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { AccessPolicyResponseSchema, ManagedUserResponseSchema, ManagedUsersResponseSchema, UsersResponseSchema, UsersSummaryResponseSchema,
  type AccessDomain, type UserCreate, type UserUpdate, type UsersBulkUpdate, type UsersQuery } from '@cenit/contracts/auth';
import { api, HttpError } from '../../../shared/lib/http.js';

async function read<S extends TSchema>(schema: S, failure: string, path: string, options: RequestInit): Promise<Static<S>> {
  const value: unknown = await (await api(path, options)).json();
  if (!Value.Check(schema, value)) throw new HttpError(0, failure);
  return value;
}
const body = (method: string, input: object, signal?: AbortSignal): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal });

export function listUsers(query: UsersQuery, signal: AbortSignal) {
  const params = new URLSearchParams(Object.entries(query).filter(([,value])=>value !== undefined && value !== '').map(([key,value])=>[key,String(value)]));
  return read(UsersResponseSchema, 'No pudimos comprobar el listado de cuentas.', `/users/?${params}`, { signal });
}
export async function getUsersSummary(signal: AbortSignal) { return (await read(UsersSummaryResponseSchema, 'No pudimos comprobar el resumen de cuentas.', '/users/summary', { signal })).data; }
const unchecked = 'No pudimos comprobar lo guardado. Recarga antes de reintentar.';
export async function saveUser(input: UserCreate | UserUpdate, id?: string, signal?: AbortSignal) {
  return (await read(ManagedUserResponseSchema, unchecked, id ? `/users/${id}` : '/users/', body(id ? 'PATCH' : 'POST', input, signal))).data;
}
export async function saveUsers(input: UsersBulkUpdate) { return (await read(ManagedUsersResponseSchema, unchecked, '/users/', body('PATCH', input))).data; }

export async function getAccessPolicy(signal: AbortSignal) { return (await read(AccessPolicyResponseSchema, 'No pudimos comprobar los permisos de ingreso.', '/access-policy/', { signal })).data; }
export async function saveAccessDomain({ domain, ...input }: AccessDomain) { return (await read(AccessPolicyResponseSchema, unchecked, `/access-policy/domains/${domain}`, body('PUT', input))).data; }
export async function saveAccessEmail(email: string, allowed: boolean) { return (await read(AccessPolicyResponseSchema, unchecked, `/access-policy/emails${allowed ? '' : '/remove'}`, body('POST', { email }))).data; }

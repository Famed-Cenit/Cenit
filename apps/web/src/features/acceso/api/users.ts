import { Value } from '@sinclair/typebox/value';
import { ManagedUserResponseSchema, UsersResponseSchema, type UserCreate, type UserUpdate, type UsersQuery } from '@cenit/contracts/auth';
import { api, HttpError } from '../../../shared/lib/http.js';

export async function listUsers(query: UsersQuery, signal: AbortSignal) {
  const params = new URLSearchParams(Object.entries(query).filter(([,value])=>value !== undefined && value !== '').map(([key,value])=>[key,String(value)]));
  const value: unknown = await (await api(`/users/?${params}`,{signal})).json();
  if (!Value.Check(UsersResponseSchema,value)) throw new HttpError(0,'No pudimos comprobar el listado de usuarios.');
  return value;
}
export async function saveUser(input: UserCreate | UserUpdate, id?: string, signal?: AbortSignal) {
  const response = await api(id ? `/users/${id}` : '/users/',{method:id?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal});
  const value: unknown = await response.json();
  if (!Value.Check(ManagedUserResponseSchema,value)) throw new HttpError(0,'No pudimos comprobar el usuario guardado. Recarga antes de reintentar.');
  return value.data;
}

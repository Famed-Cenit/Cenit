import { useQuery } from '@tanstack/react-query';
import { getUsersSummary } from '../api/users.js';
import { useAuth } from './session.js';

/** Totales de cuentas; se actualiza junto con el listado al guardar cualquier cambio. */
export function useUsersSummary() {
  const account = useAuth().session!.account;
  return useQuery({ queryKey: ['users', account.id, 'summary'], queryFn: ({ signal }) => getUsersSummary(signal), retry: false, refetchOnMount: 'always' });
}
const zone = 'America/Santiago';
const day = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(value);
/** «Hoy, 23:40», «Ayer, 09:15» o «27 dic, 18:02», en hora de Santiago. */
export function signInTime(at: string, now = new Date()) {
  const value = new Date(at), time = new Intl.DateTimeFormat('es-CL', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value);
  const label = day(value) === day(now) ? 'Hoy' : day(value) === day(new Date(now.getTime() - 86_400_000)) ? 'Ayer'
    : new Intl.DateTimeFormat('es-CL', { timeZone: zone, day: 'numeric', month: 'short' }).format(value).replace('-', ' ').replace('.', '');
  return `${label}, ${time}`;
}

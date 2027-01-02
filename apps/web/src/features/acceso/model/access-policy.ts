import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AccessDomain, AccessPolicy } from '@cenit/contracts/auth';
import { getAccessPolicy, saveAccessDomain, saveAccessEmail } from '../api/users.js';
import { useAuth } from './session.js';

/** Permisos de ingreso compartidos por Cuentas e Ingreso UCN. El interruptor cambia sólo cuando el servidor confirma. */
export function useAccessPolicy() {
  const account = useAuth().session!.account, client = useQueryClient();
  const queryKey = ['access-policy', account.id];
  const policy = useQuery({ queryKey, queryFn: ({ signal }) => getAccessPolicy(signal), retry: false });
  const change = useMutation({
    mutationFn: ({ run }: { run: () => Promise<AccessPolicy>; done: string }) => run(),
    onSuccess: (data, { done }) => { client.setQueryData(queryKey, data); toast.success(done); },
    onError: error => { toast.error(error.message); },
  });
  return { policy, saving: change.isPending,
    setDomain: (domain: AccessDomain, done: string) => change.mutate({ run: () => saveAccessDomain(domain), done }),
    setEmail: (email: string, allowed: boolean, onDone?: () => void) => change.mutate({ run: () => saveAccessEmail(email, allowed), done: allowed ? 'Correo autorizado' : 'Correo retirado' }, { onSuccess: onDone }) };
}

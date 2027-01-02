import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { Icon } from '@phosphor-icons/react';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users';
import type { AccountRole, ManagedUser, UsersQuery } from '@cenit/contracts/auth';
import { listUsers } from '../api/users.js';
import { roleGroups, roleIcons, roleNames, roleOrder } from '../model/modules.js';
import { useAuth } from '../model/session.js';
import { useUsersSummary } from '../model/summary.js';
import { AccountEditor } from '../components/AccountEditor.js';
import { AccountsSelection } from '../components/AccountsSelection.js';
import { FolderBody } from '../../../shared/components/Folder.js';
import { FolderDialog } from '../../../shared/components/FolderDialog.js';
import { Select } from '../../../shared/components/Select.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { initials } from '../../../shared/lib/initials.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { personName } from '../../../shared/lib/text-case.js';

const statuses = { active: 'Habilitadas', inactive: 'Deshabilitadas', pending: 'Sin ingresar', withoutHistory: 'Sin historial' };
type Status = keyof typeof statuses;
const pageSize = 24;

/** Un solo dato de estado por persona, con su punto: lleno si entra sin problemas y hueco si le falta algo. */
function status(user: ManagedUser): { tone: 'ok' | 'wait' | 'off'; label: string } {
  if (!user.active) return { tone: 'off', label: 'Deshabilitada' };
  if (!user.googleEnabled) return { tone: 'wait', label: 'Sin Google' };
  return user.googleLinked ? { tone: 'ok', label: 'Habilitada' } : { tone: 'wait', label: 'Sin ingresar' };
}

export function Users() {
  const auth = useAuth(), account = auth.session!.account, client = useQueryClient(), guard = useUnsavedChanges();
  const summary = useUsersSummary();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? ''), [editing, setEditing] = useState<ManagedUser | null | undefined>();
  const [checked, setChecked] = useState<ManagedUser[]>([]);
  const role = roleOrder.find(value => value === params.get('role'));
  const state = (Object.keys(statuses) as Status[]).find(value => value === params.get('status'));
  const page = /^[1-9][0-9]*$/.test(params.get('page') ?? '') ? Math.min(Number(params.get('page')), 100000) : 1;
  const q = params.get('q')?.slice(0, 200) ?? '';
  const query: UsersQuery = { q, role, status: state, page };
  const users = useQuery({ queryKey: ['users', account.id, query], queryFn: ({ signal }) => listUsers(query, signal), retry: false, placeholderData: keepPreviousData });
  const refresh = () => client.invalidateQueries({ queryKey: ['users', account.id] });
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    const timer = setTimeout(() => { if (search.trim() !== q) filter('q', search.trim()); }, 250);
    return () => clearTimeout(timer);
  });
  // «Nueva cuenta» llega como estado del enlace, desde este marco o desde Inicio; se consume para que recargar no la repita.
  const location = useLocation(), navigate = useNavigate(), create = Boolean(location.state?.create);
  useEffect(() => {
    if (!create) return;
    navigate({ search: location.search }, { replace: true });
    setChecked([]); setEditing(null);
  // Sólo al llegar un pedido nuevo.
  }, [create, location.key]);
  function filter(key: string, value: string) {
    setChecked([]);
    setParams(previous => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); if (key !== 'page') next.delete('page'); return next; }, { replace: true });
  }
  async function saved(user: ManagedUser) {
    toast.success(editing ? 'Cuenta guardada' : 'Cuenta creada');
    await refresh();
    if (user.id === account.id) await auth.refresh();
  }
  async function reload() {
    if (!editing) return;
    const latest = await listUsers({ q: editing.email }, new AbortController().signal);
    const user = latest.data.find(row => row.id === editing.id);
    if (user) setEditing(user);
    await refresh();
  }
  const rows = users.data?.data ?? [], total = users.data?.total ?? 0;
  // La cuenta propia no se marca: nadie cambia su propio rol ni se deshabilita.
  const mark = (user: ManagedUser) => setChecked(checked.some(item => item.id === user.id) ? checked.filter(item => item.id !== user.id) : [...checked, user].slice(0, 100));
  const shown = rows.map(user => user.id).join();
  const folders: { role?: AccountRole; label: string; icon: Icon; count?: number }[] = [{ label: 'Todas', icon: UsersIcon, count: summary.data?.total }, ...roleOrder.map(key => ({ role: key, label: roleGroups[key], icon: roleIcons[key], count: summary.data?.roles[key] }))];
  return <>
    <div className="role-folders" role="group" aria-label="Filtrar por rol">{folders.map(({ role: key, label, icon: FolderRoleIcon, count }) => <button key={label} type="button" className="folder" aria-pressed={role === key} data-tone={role === key ? 'selected' : undefined}
      onClick={() => filter('role', key ?? '')}><FolderBody><span className="role-folder"><FolderRoleIcon size={30} weight="fill" aria-hidden="true" /><span className="data-two"><strong>{label}</strong><span>{count ?? ' '}</span></span></span></FolderBody></button>)}</div>
    {checked.length > 0 ? <AccountsSelection users={checked} onClear={() => setChecked([])} onSaved={async () => { toast.success(checked.length === 1 ? 'Cuenta actualizada' : `${checked.length} cuentas actualizadas`); await refresh(); setChecked([]); }} />
      : <div className="accounts-tools">
        <label className="accounts-search"><MagnifyingGlassIcon size={18} aria-hidden="true" /><input {...noAutofill('users')} className="cenit-input" type="search" aria-label="Buscar cuentas" placeholder="Nombre o correo" maxLength={200} value={search} onChange={event => setSearch(event.target.value)} /></label>
        <Select label="Filtrar por estado" value={state ?? ''} options={[{ value: '', label: 'Todos los estados' }, ...Object.entries(statuses).map(([value, label]) => ({ value, label }))]} onValueChange={value => filter('status', value)} />
        {total > pageSize && <div className="accounts-pager"><span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total}</span>
          <button type="button" className="data-action" aria-label="Página anterior" disabled={page <= 1 || users.isFetching} onClick={() => filter('page', String(page - 1))}><CaretLeftIcon size={15} aria-hidden="true" /></button>
          <button type="button" className="data-action" aria-label="Página siguiente" disabled={page * pageSize >= total || users.isFetching} onClick={() => filter('page', String(page + 1))}><CaretRightIcon size={15} aria-hidden="true" /></button></div>}
      </div>}
    <section className="accounts-directory" aria-label="Listado de cuentas" aria-busy={users.isFetching} data-marking={checked.length > 0 || undefined}>
      <p role="status" className="data-list__sr">{users.data ? `${total} ${total === 1 ? 'cuenta' : 'cuentas'}` : ''}</p>
      {users.isPending && <><LoadingLabel>Consultando cuentas…</LoadingLabel><div className="person-grid" aria-hidden="true">{Array.from({ length: 12 }, (_, item) => <Skeleton key={item} height="74px" />)}</div></>}
      {users.isError && <div className="admin-error"><p role="alert">{users.error.message}</p><button className="cenit-button" onClick={() => { void users.refetch(); }}>Reintentar</button></div>}
      {rows.length > 0 && <ul key={shown} className="person-grid cenit-page-enter">{rows.map(user => { const name = personName(user.name), on = checked.some(item => item.id === user.id), { tone, label } = status(user);
        return <li key={user.id} className="person" data-current={on || undefined}>
          <button type="button" aria-label={`Abrir la cuenta de ${name}`} onClick={() => setEditing(user)}>
            <span className={`data-avatar${user.active ? '' : ' data-avatar--off'}`} aria-hidden="true">{initials(name)}</span>
            <span className="data-two"><span className="data-two__main">{name}</span><span className="data-two__sub">{roleNames[user.role]}</span></span>
            <span className="person__state" data-tone={tone}>{label}</span></button>
          {user.id !== account.id && <label className="person__mark"><input type="checkbox" checked={on} aria-label={`Seleccionar a ${name}`} onChange={() => mark(user)} /></label>}</li>; })}</ul>}
      {users.data && !rows.length && <div className="cenit-empty"><h2>No hay cuentas con estos filtros</h2><button type="button" className="cenit-button" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Ver todas</button></div>}
    </section>
    {editing !== undefined && <FolderDialog titleId="account-title" leave={guard.request} onClose={() => setEditing(undefined)}>
      {closeFolder => <AccountEditor key={`${editing?.id}:${editing?.version}`} user={editing} close={closeFolder} onSaved={saved} onReload={reload} />}</FolderDialog>}
  </>;
}

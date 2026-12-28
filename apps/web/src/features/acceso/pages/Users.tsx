import { useCallback, useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { UserCircleGearIcon } from '@phosphor-icons/react/dist/csr/UserCircleGear';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import type { AccountRole, ManagedUser, UsersQuery } from '@cenit/contracts/auth';
import { listUsers } from '../api/users.js';
import { useAccessPolicy } from '../model/access-policy.js';
import { roleNames, roleOrder } from '../model/modules.js';
import { useAuth } from '../model/session.js';
import { AccountEditor } from '../components/AccountEditor.js';
import { AccountsSelection } from '../components/AccountsSelection.js';
import { AdminHeading } from '../components/AdminHeading.js';
import { StatePill } from '../../../shared/components/DataList.js';
import { Select } from '../../../shared/components/Select.js';
import { LoadingLabel, TableSkeleton } from '../../../shared/components/Skeleton.js';
import { Switch } from '../../../shared/components/Switch.js';
import { useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { initials } from '../../../shared/lib/initials.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { personName } from '../../../shared/lib/text-case.js';

const statuses = { active: 'Habilitadas', inactive: 'Deshabilitadas', pending: 'Sin ingresar', withoutHistory: 'Sin historial' };
type Status = keyof typeof statuses;
const pageSize = 20;

function AccountPill({ user }: { user: ManagedUser }) {
  if (!user.active) return <StatePill tone="muted" label="Deshabilitada" />;
  if (!user.googleEnabled) return <StatePill tone="warn" label="Sin Google" />;
  return user.googleLinked ? <StatePill tone="ok" label="Habilitada" /> : <StatePill tone="info" label="Sin ingresar" />;
}

export function Users() {
  const auth = useAuth(), account = auth.session!.account, client = useQueryClient(), guard = useUnsavedChanges();
  const { policy, saving, setDomain } = useAccessPolicy();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? ''), [editing, setEditing] = useState<ManagedUser | null | undefined>();
  const [checked, setChecked] = useState<ManagedUser[]>([]);
  const role = roleOrder.find(value => value === params.get('role'));
  const status = (Object.keys(statuses) as Status[]).find(value => value === params.get('status'));
  const page = /^[1-9][0-9]*$/.test(params.get('page') ?? '') ? Math.min(Number(params.get('page')), 100000) : 1;
  const q = params.get('q')?.slice(0, 200) ?? '';
  const query: UsersQuery = { q, role, status, page };
  const users = useQuery({ queryKey: ['users', account.id, query], queryFn: ({ signal }) => listUsers(query, signal), retry: false, placeholderData: keepPreviousData });
  const close = useCallback(() => setEditing(undefined), []);
  const refresh = () => client.invalidateQueries({ queryKey: ['users', account.id] });
  useEffect(() => { setSearch(q); }, [q]);
  useEffect(() => {
    const timer = setTimeout(() => { if (search.trim() !== q) filter('q', search.trim()); }, 250);
    return () => clearTimeout(timer);
  });
  function filter(key: string, value: string) {
    setChecked([]);
    setParams(previous => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); if (key !== 'page') next.delete('page'); return next; }, { replace: true });
  }
  async function saved(user: ManagedUser) {
    toast.success(editing ? 'Cuenta guardada' : 'Cuenta creada');
    await refresh();
    setEditing(user);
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
  const selectable = rows.filter(user => user.id !== account.id), all = selectable.length > 0 && selectable.every(user => checked.some(item => item.id === user.id));
  // Marcar cierra la ficha y abrir una ficha quita las marcas: a la derecha hay siempre una sola cosa.
  const mark = (next: ManagedUser[], origin: HTMLElement) => guard.request(() => { setEditing(undefined); setChecked(next.slice(0, 100)); }, origin);
  const open = (user: ManagedUser | null, origin: HTMLElement) => guard.request(() => { setChecked([]); setEditing(user); }, origin);
  const students = policy.data?.domains.find(domain => domain.domain === 'alumnos.ucn.cl');
  return <div className="admin-page admin-fill">
    <AdminHeading title="Cuentas" action={<button className="cenit-button cenit-button--primary" onClick={event => open(null, event.currentTarget)}><UserPlusIcon size={18} aria-hidden="true" />Nueva cuenta</button>} />
    {students && <div className="admin-auto"><GraduationCapIcon size={22} aria-hidden="true" /><div><strong>Estudiantes con correo @alumnos.ucn.cl</strong><p>{students.autoCreate ? 'Al entrar por primera vez se crea su cuenta de estudiante' : 'Sólo entran quienes ya tienen cuenta'}</p></div>
      <Switch label="Crear la cuenta de estudiante al entrar" checked={students.autoCreate} disabled={saving || !students.allowed}
        onChange={autoCreate => setDomain({ ...students, autoCreate }, autoCreate ? 'Los estudiantes nuevos tendrán su cuenta al entrar' : 'Ya no se crearán cuentas automáticamente')} /></div>}
    <div className="accounts-body">
      <section className="accounts-list" aria-label="Listado de cuentas" aria-busy={users.isFetching}>
        <label className="accounts-search"><MagnifyingGlassIcon size={18} aria-hidden="true" /><input {...noAutofill('users')} className="cenit-input" type="search" aria-label="Buscar cuentas" placeholder="Buscar por nombre o correo" maxLength={200} value={search} onChange={event => setSearch(event.target.value)} /></label>
        <div className="accounts-filters"><Select label="Filtrar por rol" value={role ?? ''} options={[{ value: '', label: 'Todos los roles' }, ...roleOrder.map(value => ({ value, label: roleNames[value as AccountRole] }))]} onValueChange={value => filter('role', value)} />
          <Select label="Filtrar por estado" value={status ?? ''} options={[{ value: '', label: 'Todos los estados' }, ...Object.entries(statuses).map(([value, label]) => ({ value, label }))]} onValueChange={value => filter('status', value)} /></div>
        <div className="accounts-table">
          <div className="accounts-table__head"><label><input type="checkbox" checked={all} disabled={!selectable.length} aria-label="Seleccionar todas las cuentas de esta página"
            onChange={event => mark(all ? [] : [...checked.filter(item => !selectable.some(user => user.id === item.id)), ...selectable], event.currentTarget)} /></label><strong role="status">{users.data ? `${total} ${total === 1 ? 'cuenta' : 'cuentas'}` : 'Cuentas'}</strong>
            {total > pageSize && <div className="accounts-pager"><span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}</span>
              <button type="button" className="data-action" aria-label="Página anterior" disabled={page <= 1 || users.isFetching} onClick={() => filter('page', String(page - 1))}><CaretLeftIcon size={15} aria-hidden="true" /></button>
              <button type="button" className="data-action" aria-label="Página siguiente" disabled={page * pageSize >= total || users.isFetching} onClick={() => filter('page', String(page + 1))}><CaretRightIcon size={15} aria-hidden="true" /></button></div>}</div>
          <div className="accounts-table__scroll" tabIndex={-1}>
            {users.isPending && <><LoadingLabel>Consultando cuentas…</LoadingLabel><TableSkeleton className="" columns={[3, 1]} /></>}
            {users.isError && <div className="admin-error"><p role="alert">{users.error.message}</p><button className="cenit-button" onClick={() => { void users.refetch(); }}>Reintentar</button></div>}
            {rows.length > 0 && <ul>{rows.map(user => { const name = personName(user.name), on = checked.some(item => item.id === user.id);
              return <li key={user.id} data-current={on || editing?.id === user.id}>
                <label><input type="checkbox" checked={on} disabled={user.id === account.id} aria-label={`Seleccionar a ${name}`} onChange={event => mark(on ? checked.filter(item => item.id !== user.id) : [...checked, user], event.currentTarget)} /></label>
                <button type="button" aria-label={`Abrir la cuenta de ${name}`} aria-current={editing?.id === user.id || undefined} onClick={event => open(user, event.currentTarget)}>
                  <span className={`data-avatar${user.active ? '' : ' data-avatar--off'}`} aria-hidden="true">{initials(name)}</span>
                  <span className="data-two"><span className="data-two__main">{name}</span><span className="data-two__sub">{roleNames[user.role]}{user.role === 'estudiante' && !user.hasHistory ? ' · sin historial' : ''}</span></span>
                  <AccountPill user={user} /></button></li>; })}</ul>}
            {users.data && !rows.length && <div className="cenit-empty"><h2>No hay cuentas con estos filtros</h2><button type="button" className="cenit-button" onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Ver todas</button></div>}
          </div>
        </div>
      </section>
      {checked.length > 0 ? <AccountsSelection users={checked} onRemove={id => setChecked(checked.filter(user => user.id !== id))} onClear={() => setChecked([])} onSaved={async () => { toast.success(checked.length === 1 ? 'Cuenta actualizada' : `${checked.length} cuentas actualizadas`); await refresh(); setChecked([]); }} />
        : editing !== undefined ? <AccountEditor key={editing ? `${editing.id}:${editing.version}` : 'new'} user={editing} onClose={close} onSaved={saved} onReload={reload} />
        : <section className="account-editor account-editor--empty" aria-label="Ficha de la cuenta"><div className="cenit-empty"><span className="cenit-empty__icon"><UserCircleGearIcon size={28} aria-hidden="true" /></span><h2>Elige una cuenta</h2><p>Aquí cambias su rol y su acceso. Marca varias para cambiarlas juntas.</p></div></section>}
    </div>
  </div>;
}

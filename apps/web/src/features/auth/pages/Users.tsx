import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { accountRoleLabels, type AccountRole, type ManagedUser, type UserCreate, type UsersQuery } from '@cenit/contracts/auth';
import { listUsers, saveUser } from '../api/users.js';
import { useAuth } from '../model/session.js';
import { Select } from '../../../shared/components/Select.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { HttpError } from '../../../shared/lib/http.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import '../users.css';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { DataList, StatePill, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { groupName, groupRows, initialLetter } from '../../../shared/lib/list-groups.js';
import { initials } from '../../../shared/lib/initials.js';
import { personName } from '../../../shared/lib/text-case.js';
import { LoadingLabel, TableSkeleton } from '../../../shared/components/Skeleton.js';
import { useArrival } from '../../../shared/lib/use-enter-on-change.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const roles = Object.entries(accountRoleLabels).map(([value,label])=>({value,label}));
const manualRoles = roles.filter(role=>role.value !== 'estudiante');

function UserEditor({ user, onClose, onSaved, onReload }: { user: ManagedUser | null; onClose: () => void; onSaved: (user: ManagedUser) => Promise<void>; onReload: () => Promise<void> }) {
  const self = useAuth().session!.account.id === user?.id;
  const [name,setName] = useState(user?.name ?? ''), [email,setEmail] = useState(user?.googleEmail ?? '');
  const [role,setRole] = useState<AccountRole>(user?.role ?? 'docente');
  const [active,setActive] = useState(user?.active ?? true), [googleEnabled,setGoogleEnabled] = useState(user?.googleEnabled ?? true);
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [conflict,setConflict] = useState(false), [confirm,setConfirm] = useState(false);
  const submit = useRef<HTMLButtonElement>(null), title = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true), saving = useRef<AbortController | null>(null);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;saving.current?.abort();};},[]);
  const guard = useUnsavedChanges();
  const dirty = user ? name !== user.name || role !== user.role || active !== user.active || googleEnabled !== user.googleEnabled : Boolean(name || email || role !== 'docente');
  useProtectUnsavedChanges(dirty,busy,onClose);
  useEffect(()=>{title.current?.focus();},[]);
  const changesAccess = Boolean(user && (role !== user.role || active !== user.active || googleEnabled !== user.googleEnabled));
  async function save() {
    setBusy(true); setError(''); setConflict(false);
    const controller=new AbortController(); saving.current=controller;
    try {
      const saved = await saveUser(user ? {name,role,active,googleEnabled,expectedVersion:user.version} : {name,email,role:role as UserCreate['role']}, user?.id, controller.signal);
      if (!alive.current) return;
      setConfirm(false);
      await onSaved(saved);
    } catch (cause) {
      if (!alive.current) return;
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar la cuenta.');
      setConflict(cause instanceof HttpError && cause.status === 409);
      setConfirm(false);
    } finally { if (alive.current) setBusy(false); }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    if (changesAccess) setConfirm(true); else void save();
  }
  return <section className="users-editor" aria-labelledby="user-editor-title">
    <h2 ref={title} id="user-editor-title" tabIndex={-1}>{user ? 'Editar usuario' : 'Nuevo usuario'}</h2>
    <p>{user ? 'Los cambios de acceso cerrarán las sesiones de esta cuenta.' : 'Autoriza un correo exacto. La persona ingresará con Google, sin contraseña de Cenit.'}</p>
    <form onSubmit={send}>
      <fieldset disabled={busy}>
        <label>Nombre completo<input {...noAutofill('user-name')} className="cenit-input" required maxLength={200} value={name} onChange={event=>setName(event.target.value)} /></label>
        {user ? <div className="users-email"><span>Correo Google autorizado</span><strong>{user.googleEmail}</strong><small>El correo no se modifica desde este panel.</small>{user.email !== user.googleEmail && <small>Correo local: {user.email}</small>}</div>
          : <div><label htmlFor="user-google-email">Correo Google</label><input {...noAutofill('user-email')} id="user-google-email" aria-describedby="user-email-domains" className="cenit-input" required type="email" maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} /><small id="user-email-domains">ucn.cl · ce.ucn.cl · alumnos.ucn.cl</small></div>}
        <div><span className="users-field-label">Rol</span><Select label="Rol del usuario" value={role} options={user?.role === 'estudiante' ? roles : manualRoles} disabled={self || user?.role === 'estudiante'} onValueChange={value=>setRole(value as AccountRole)} /></div>
        {user?.role === 'estudiante' && <p className="users-hint">La asociación con su historial académico se conserva. Las altas desde el dump se incorporarán por separado.</p>}
        {user && <div className="users-checks"><label><input type="checkbox" checked={active} disabled={self} onChange={event=>setActive(event.target.checked)} />Cuenta activa</label><label><input type="checkbox" checked={googleEnabled} onChange={event=>setGoogleEnabled(event.target.checked)} />Permitir ingreso con Google</label></div>}
        {self && <p className="users-hint">Tu propio rol y estado no se pueden cambiar aquí.</p>}
      </fieldset>
      {error && <div className="users-error"><p role="alert">{error}</p>{conflict && <button className="cenit-button" type="button" onClick={()=>guard.request(()=>{void onReload();},null,{description:'Se descartarán tus cambios y se consultará la versión actual.'})}>Recargar cuenta</button>}</div>}
      <div className="users-actions"><button ref={submit} className="cenit-button cenit-button--primary" disabled={busy || !dirty} type="submit">{busy ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear usuario'}</button><button className="cenit-button" type="button" disabled={busy} onClick={event=>guard.request(onClose,event.currentTarget)}>Cancelar</button></div>
    </form>
    <ContextualConfirm open={confirm} origin={submit.current} title="¿Actualizar el acceso de esta cuenta?" description="Se aplicarán los cambios indicados. Si cambia el rol, se desactiva la cuenta o se retira Google, sus sesiones se cerrarán y deberá volver a ingresar." confirmLabel="Actualizar acceso" busy={busy} onCancel={()=>setConfirm(false)} onConfirm={()=>{void save();}} />
  </section>;
}

export function Users() {
  const auth=useAuth(), account=auth.session!.account, client=useQueryClient(), guard=useUnsavedChanges();
  const [params,setParams]=useSearchParams();
  const [search,setSearch]=useState(params.get('q') ?? ''), [editing,setEditing]=useState<ManagedUser | null | undefined>();
  const role=roles.some(r=>r.value===params.get('role')) ? params.get('role') as AccountRole : undefined;
  const status=['active','inactive'].includes(params.get('status') ?? '') ? params.get('status') as 'active'|'inactive' : undefined;
  const page=/^[1-9][0-9]*$/.test(params.get('page') ?? '') ? Math.min(Number(params.get('page')),100000) : 1;
  const q=params.get('q')?.slice(0,200) ?? '';
  const query: UsersQuery={q,role,status,page};
  const users=useQuery({queryKey:['users',account.id,query],queryFn:({signal})=>listUsers(query,signal),retry:false});
  const arrived=useArrival(users.isPending);
  const close=useCallback(()=>setEditing(undefined),[]);
  useEffect(()=>{setSearch(q);},[q]);
  useEffect(()=>{
    const timer=setTimeout(()=>{if(search.trim()!==q)setParams(previous=>{const next=new URLSearchParams(previous);if(search.trim())next.set('q',search.trim());else next.delete('q');next.delete('page');return next;},{replace:true});},250);
    return ()=>clearTimeout(timer);
  },[search,q,setParams]);
  function filter(key:string,value:string) { setParams(previous=>{const next=new URLSearchParams(previous);if(value)next.set(key,value);else next.delete(key);next.delete('page');return next;},{replace:true}); }
  async function saved(user:ManagedUser) {
    setEditing(undefined);
    toast.success('Usuario guardado');
    await client.invalidateQueries({queryKey:['users',account.id]});
    if(user.id===account.id)await auth.refresh();
  }
  async function reload() {
    if(!editing)return;
    const latest=await listUsers({q:editing.email},new AbortController().signal);
    const user=latest.data.find(row=>row.id===editing.id);
    if(user)setEditing(user);
    await client.invalidateQueries({queryKey:['users',account.id]});
  }
  const columns: DataColumn<ManagedUser>[] = [
    { key: 'user', header: 'Usuario', lead: true, track: 'minmax(0, 1.4fr)', rowHeader: true, cell: user => <span className="data-person"><span className={`data-avatar${user.active ? '' : ' data-avatar--off'}`} aria-hidden="true">{initials(personName(user.name))}</span>
      <TwoLines main={personName(user.name)} sub={user.googleEmail} /></span> },
    { key: 'role', header: 'Rol', track: '150px', cell: user => accountRoleLabels[user.role] },
    // Sólo se marcan las excepciones: una cuenta activa y vinculada no necesita etiqueta.
    { key: 'state', header: 'Situación', track: 'var(--data-pill)', align: 'center', cell: user => !user.active ? <StatePill tone="muted" label="Inactivo" />
      : !user.googleEnabled ? <StatePill tone="warn" label="Sin acceso" /> : !user.googleLinked ? <StatePill tone="info" label="Sin ingresar" /> : <span className="data-list__sr">Activo</span> },
    { key: 'edit', header: 'Acciones', headerHidden: true, track: 'var(--data-action)', align: 'center', cell: user => <button type="button" className="data-action" aria-label={`Editar a ${personName(user.name)}`} data-hint="Editar"
      onClick={event => guard.request(() => setEditing(user), event.currentTarget)}><PencilSimpleIcon size={15} aria-hidden="true" /></button> },
  ];
  // El servidor ordena por nombre: el riel muestra la inicial.
  const sections = (list: ManagedUser[]) => groupRows(list, () => 'all', user => initialLetter(personName(user.name))).map(section => ({ ...section, groups: section.groups.map(group => ({ ...group, label: groupName(group.key) })) }));
  return <div className="users-page">
    <header className="users-heading"><div><h1>Usuarios</h1><p>Administra las cuentas y los correos autorizados para ingresar a Cenit.</p></div><button className="cenit-button cenit-button--primary" onClick={event=>guard.request(()=>setEditing(null),event.currentTarget)}><UserPlusIcon size={18} aria-hidden="true" />Nuevo usuario</button></header>
    <div className="users-toolbar"><label className="users-search"><MagnifyingGlassIcon size={18} aria-hidden="true" /><input {...noAutofill('users')} className="cenit-input" type="search" aria-label="Buscar usuarios" placeholder="Buscar por nombre o correo" maxLength={200} value={search} onChange={event=>setSearch(event.target.value)} /></label><Select label="Filtrar rol" value={role ?? ''} options={[{value:'',label:'Todos los roles'},...roles]} onValueChange={value=>filter('role',value)} /><Select label="Filtrar estado" value={status ?? ''} options={[{value:'',label:'Todos los estados'},{value:'active',label:'Activos'},{value:'inactive',label:'Inactivos'}]} onValueChange={value=>filter('status',value)} /></div>
    <div className={`users-body${editing !== undefined ? ' users-body--editing' : ''}`}>
      <section className="users-results" aria-label="Listado de usuarios" aria-busy={users.isFetching}>
        {users.isPending && <><LoadingLabel>Consultando usuarios…</LoadingLabel><TableSkeleton className="users-table-frame" columns={[3, 1.5, 1, 1.5, .8]} /></>}
        {users.isError && <div className="users-error"><p role="alert">{users.error.message}</p><button className="cenit-button" onClick={()=>{void users.refetch();}}>Reintentar</button></div>}
        {users.data && <><div className={`users-list${arrived}`}><DataList label="Usuarios" rail caption={`${users.data.total} usuarios encontrados`} columns={columns} sections={sections(users.data.data)} rowKey={user => user.id} selectedKey={editing?.id ?? null} /></div>{!users.data.data.length && <p className="users-empty">No hay usuarios que coincidan con estos filtros.</p>}<footer className="users-pagination"><span>Página {page}</span><button className="cenit-button" disabled={page<=1 || users.isFetching} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('page',String(page-1));return next;})}>Anterior</button><button className="cenit-button" disabled={page*20>=users.data.total || users.isFetching} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('page',String(page+1));return next;})}>Siguiente</button></footer></>}
      </section>
      {editing !== undefined && <UserEditor key={editing ? `${editing.id}:${editing.version}` : 'new'} user={editing} onClose={close} onSaved={saved} onReload={reload} />}
    </div>
  </div>;
}

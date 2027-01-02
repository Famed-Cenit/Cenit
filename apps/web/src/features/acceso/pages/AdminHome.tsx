import { Link } from 'react-router';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { accountsLink, modulesFor, roleGroups, roleIcons, roleOrder } from '../model/modules.js';
import { signInTime, useUsersSummary } from '../model/summary.js';
import { FolderBody, FolderIcon } from '../../../shared/components/Folder.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { initials } from '../../../shared/lib/initials.js';
import { personName } from '../../../shared/lib/text-case.js';
import '../admin.css';

/** Inicio del administrador: una carpeta por rol, con su gente y lo que abre, y quién entró último. */
export function AdminHome() {
  const summary = useUsersSummary(), data = summary.data;
  return <div className="admin-page admin-fill">
    <header className="admin-heading"><h1>Inicio</h1><Link className="cenit-button cenit-button--primary" to="/administracion/usuarios" state={{ create: true }}><UserPlusIcon size={18} aria-hidden="true" />Nueva cuenta</Link></header>
    {summary.isPending && <><LoadingLabel>Consultando cuentas…</LoadingLabel><div className="admin-overview" aria-hidden="true"><Skeleton height="100%" /><Skeleton height="100%" /></div></>}
    {summary.isError && <div className="admin-error"><p role="alert">{summary.error.message}</p><button className="cenit-button" onClick={() => { void summary.refetch(); }}>Reintentar</button></div>}
    {data && <div className="admin-overview">
      <nav className="folder-grid" aria-label="Cuentas por rol">{roleOrder.map(role => { const Icon = roleIcons[role], people = data.people.filter(person => person.role === role), total = data.roles[role], opens = modulesFor(role);
        return <Link key={role} className="folder" to={accountsLink(role)}><FolderBody>
          <div className="folder-row folder-row--top"><FolderIcon><Icon weight="fill" /></FolderIcon>
            <span className="faces" aria-hidden="true">{people.map(person => <span key={person.id} className={`data-avatar${person.active ? '' : ' data-avatar--off'}`}>{initials(personName(person.name))}</span>)}{total > people.length && <span>+{total - people.length}</span>}</span></div>
          <div className="folder-row folder-row--end"><span className="folder-title"><strong>{roleGroups[role]}</strong><span>{total} {total === 1 ? 'persona' : 'personas'}</span></span>
            <span className="folder-opens" role="img" aria-label={`Abren ${opens.map(module => module.name).join(', ')}`}>{opens.map(({ key, icon: ModuleIcon }) => <ModuleIcon key={key} size={22} weight="fill" />)}</span></div>
        </FolderBody></Link>; })}</nav>
      <section className="admin-recent" aria-labelledby="sign-in-recent"><h2 id="sign-in-recent">Últimos ingresos</h2>
        {data.recent.length ? <ul>{data.recent.map(person => <li key={person.id}><Link to={`/administracion/usuarios?q=${encodeURIComponent(person.email)}`}>
          <span className="data-avatar" aria-hidden="true">{initials(personName(person.name))}</span>
          <span className="data-two"><span className="data-two__main">{personName(person.name)}</span><span className="data-two__sub">{signInTime(person.at)}</span></span></Link></li>)}</ul> : <p>Aún no hay ingresos</p>}</section>
    </div>}
  </div>;
}

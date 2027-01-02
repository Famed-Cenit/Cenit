import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { adminTabs } from '../model/modules.js';
import '../admin.css';

/** Marco de Administrar: título y pestañas se montan una vez; al cambiar de pestaña sólo cambia el contenido de abajo. */
export function MarcoAdministrar() {
  const { pathname, search } = useLocation();
  const index = Math.max(0, adminTabs.findIndex(tab => tab.to === pathname)), { label, create } = adminTabs[index]!, CreateIcon = create?.icon;
  return <div className="admin-page admin-fill">
    <header className="admin-heading"><h1 key={label} className="cenit-swap">{label}</h1>
      <div className="admin-heading__end"><nav className="admin-tabs" aria-label="Administrar"><span aria-hidden="true" style={{ translate: `calc(${index} * (100% + 2px))` }} />{adminTabs.map(tab => <NavLink key={tab.to} to={tab.to} end>{tab.label}</NavLink>)}</nav>
        {create && CreateIcon && <Link key={create.label} className="cenit-button cenit-button--primary cenit-swap" to={{ pathname, search }} state={{ create: true }}><CreateIcon size={18} aria-hidden="true" />{create.label}</Link>}</div>
    </header>
    <div key={pathname} className="admin-body cenit-page-enter"><Outlet /></div>
  </div>;
}

import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import '../admin.css';

export const adminTabs = [
  { to: '/administracion/usuarios', label: 'Cuentas' },
  { to: '/administracion/usuarios/ingreso', label: 'Ingreso UCN' },
  { to: '/administracion/usuarios/modulos', label: 'Módulos' },
];
/** Título y pestañas de Administrar. */
export function AdminHeading({ title, action }: { title: string; action?: ReactNode }) {
  return <header className="admin-heading"><h1>{title}</h1>
    <div className="admin-heading__end"><nav className="admin-tabs" aria-label="Administrar">{adminTabs.map(tab => <NavLink key={tab.to} to={tab.to} end>{tab.label}</NavLink>)}</nav>{action}</div>
  </header>;
}

import { accountRoleLabels } from '@cenit/contracts/auth';
import { useEffect, useRef, type ReactNode, type MouseEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House';
import { ChartBarIcon } from '@phosphor-icons/react/dist/csr/ChartBar';
import { GearSixIcon } from '@phosphor-icons/react/dist/csr/GearSix';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import type { Account } from '@cenit/contracts/auth';
import { SessionWarning } from '../features/acceso/components/SessionWarning.js';
import { AccountProfileLink } from '../features/acceso/components/AccountProfileLink.js';
import { usePurchaseReturnTo } from '../features/compras/model/location.js';
import { useUnsavedChanges } from '../shared/components/UnsavedChanges.js';
import { adminTabs, modulesFor } from '../features/acceso/model/modules.js';
import { rutaBaseBienes, rutaListadoBienes, tituloDeBienes } from '../features/bienes/model/routes.js';
import { useSidebar } from '../shared/lib/use-sidebar.js';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.js';
import { WorkspaceShell } from '../shared/components/WorkspaceShell.js';
import '../shared/components/administrative-records.css';
import './administration.css';
const accountsPath = '/administracion/usuarios', catalogsPath = `${accountsPath}/mallas/`;
/** El administrador tiene su propio Inicio; el de compras queda en su menú como Resumen de compras. */
const homeFor = (role: Account['role']) => role === 'administrador' ? '/administracion/inicio' : '/administracion';
/** El menú sale de la lista de módulos: el administrador ve todos y, además, Administrar. */
const linksFor = (role: Account['role']) => [
  { to: homeFor(role), label: 'Inicio', end: true, icon: HouseIcon },
  ...(role === 'administrador' ? [{ to: '/administracion', label: 'Resumen de compras', end: true, icon: ChartBarIcon }] : []),
  ...modulesFor(role).map(module => ({ to: module.to, label: module.menu, end: false, icon: module.icon })),
  ...(role === 'administrador' ? [{ to: accountsPath, label: 'Administrar', end: false, icon: GearSixIcon }] : []),
];
/** Sigue un enlace del marco avisando antes si hay cambios sin guardar. */
function useFollow() {
  const guard = useUnsavedChanges(), navigate = useNavigate();
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.focus({ preventScroll: true });
    guard.request(() => { navigate(target.pathname + target.search); }, target);
  };
}
export function AdministrativeBrand({ role }: { role: Account['role'] }) {
  return <NavLink to={homeFor(role)} onClick={useFollow()} className="workspace-brand" aria-label="Cenit, inicio administrativo">Cenit<span>Espacio administrativo</span></NavLink>;
}
export function AdministrativeNavigation({ role }: { role: Account['role'] }) {
  const follow = useFollow();
  return <nav className="workspace-nav" aria-label="Sistemas administrativos">
    <p className="workspace-eyebrow">Administración</p>
    {linksFor(role).map(({ icon: Icon, ...link }) => <NavLink key={link.to} to={link.to} end={link.end} onClick={follow} className={({ isActive }) => `workspace-nav-item${isActive ? ' workspace-nav-item--active' : ''}`}>
      {({ isActive }) => <><Icon size={18} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" /><span>{link.label}</span></>}
    </NavLink>)}
  </nav>;
}
// Documentos de Personal: su ruta superior sale de Personal.
const personnelDocuments: Record<string, string> = {
  '/administracion/personal/comision': 'Comisión de servicios', '/administracion/personal/permiso': 'Solicitud de permiso',
};

export function AdministrativeLayout({ account, expiresAt, logout, children }: {
  account: Account; expiresAt: string; logout: (origin?: HTMLElement) => Promise<void>; children: ReactNode;
}) {
  const location = useLocation(), main = useRef<HTMLElement>(null);
  const focusedPath = useRef('');
  const returnTo = usePurchaseReturnTo();
  const follow = useFollow();
  function revealFocus(target: HTMLElement) {
    if (!target.matches('input, textarea, select, button, summary, a')) return;
    requestAnimationFrame(() => {
      if (!target.isConnected || document.activeElement !== target || !main.current?.contains(target)) return;
      const content = main.current.getBoundingClientRect(), field = target.getBoundingClientRect();
      const top = Math.max(content.top, main.current.previousElementSibling?.getBoundingClientRect().bottom ?? 0, 0);
      const bottom = Math.min(content.bottom, window.innerHeight);
      if (field.top < top + 16 || field.bottom > bottom - 16) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  const sidebarState = useSidebar();
  const links = linksFor(account.role);
  const current = links.find(link => link.end ? location.pathname === link.to : location.pathname.startsWith(link.to));
  // Inicio filtrado por proyecto se ve como otra pantalla: las migas vuelven al resumen general del mismo año.
  const search = new URLSearchParams(location.search);
  const project = location.pathname === '/administracion' ? search.get('project')?.trim() ?? '' : '';
  search.delete('project');
  const page = project ? `Proyecto ${project}` : location.pathname === '/administracion/perfil' ? 'Mi perfil' : location.pathname === '/administracion/compras/nueva' ? 'Registrar compra'
    : location.pathname === '/administracion/compras/captura' ? 'Registrar capturas'
    : location.pathname === '/administracion/compras/laboratorio' ? 'Revisar datos'
    : /\/administracion\/compras\/[^/]+\/editar$/.test(location.pathname) ? 'Editar compra'
    : location.pathname.startsWith('/administracion/compras/') ? 'Detalle del registro'
    : location.pathname.startsWith(catalogsPath) ? 'Editar malla'
    : adminTabs.find(tab => tab.to === location.pathname)?.label ?? tituloDeBienes(location.pathname) ?? personnelDocuments[location.pathname] ?? current?.label ?? 'Inicio';
  const parent = project ? { label: current?.label ?? 'Inicio', to: `/administracion${search.size ? `?${search}` : ''}` } : location.pathname === '/administracion/perfil' || page === current?.label ? null : current?.to === '/administracion/personal' ? { label: 'Personal', to: current.to }
    : page === 'Editar malla' ? { label: 'Mallas', to: catalogsPath } : current?.to === accountsPath ? { label: 'Administrar', to: accountsPath } : current?.to === rutaBaseBienes ? { label: 'Bienes', to: current.to } : { label: 'Compras', to: returnTo };
  const purchaseRegister = location.pathname === '/administracion/compras' || page === 'Detalle del registro';
  // Los listados de Bienes comparten encabezado, y su ficha abierta es un panel sobre el listado: ni el cambio de pestaña ni abrir una ficha repiten la animación de entrada.
  const assetsList = rutaListadoBienes(location.pathname);
  const administers = location.pathname.startsWith(accountsPath);
  const contentPath = administers ? accountsPath : purchaseRegister ? '/administracion/compras' : assetsList ?? location.pathname;
  useEffect(() => { document.title = `Cenit · ${page}`; return () => { document.title = 'Cenit'; }; }, [page]);
  useEffect(() => {
    if (focusedPath.current === contentPath) return;
    focusedPath.current = contentPath;
    main.current?.scrollTo(0, 0); window.scrollTo(0, 0); main.current?.focus({ preventScroll: true });
  }, [contentPath]);
  return <WorkspaceShell sidebarState={sidebarState} className="admin-workspace" skip={{ href: '#admin-content', label: 'Ir al contenido' }}
    navigationId="admin-navigation" navigationLabel="Navegación administrativa" account={{ name: account.name, role: accountRoleLabels[account.role] }} accountActions={<AccountProfileLink to="/administracion/perfil" onClick={follow} />} logout={logout}
    brand={<AdministrativeBrand role={account.role} />} navigation={<AdministrativeNavigation role={account.role} />}
    toolbarStart={<nav className="admin-breadcrumb" aria-label="Ubicación"><NavLink to={homeFor(account.role)} onClick={follow}>Administración</NavLink><CaretRightIcon size={12} aria-hidden="true" />{page === 'Editar malla' && <><Link to={accountsPath} onClick={follow}>Administrar</Link><CaretRightIcon size={12} aria-hidden="true" /></>}{parent && <><Link to={parent.to} onClick={follow}>{parent.label}</Link><CaretRightIcon size={12} aria-hidden="true" /></>}<span aria-current="page" data-confirm-fallback tabIndex={-1}>{page}</span></nav>}>
    <main className={`admin-content${location.pathname === '/administracion/personal' ? ' admin-content--fill' : ''}`} id="admin-content" ref={main} tabIndex={-1} onFocusCapture={event => revealFocus(event.target)}>
      <SessionWarning expiresAt={expiresAt} logout={logout} />
      <div key={assetsList ? 'bienes' : contentPath} className="cenit-page-enter"><ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary></div>
    </main>
  </WorkspaceShell>;
}

import { Navigate, Route, Routes, matchPath, useLocation } from 'react-router';
import { destination, useAuth } from '../features/acceso/model/session.js';
import { Login } from '../features/acceso/pages/Login.js';
import { Users } from '../features/acceso/pages/Users.js';
import { Profile, AcademicProfile } from '../features/acceso/pages/Profile.js';
import { PurchaseCapture } from '../features/compras/pages/PurchaseCapture.js';
import { PurchaseImport } from '../features/compras/pages/PurchaseImport.js';
import { Purchases } from '../features/compras/pages/Purchases.js';
import { PurchaseCreate } from '../features/compras/pages/PurchaseCreate.js';
import { PurchaseEdit } from '../features/compras/pages/PurchaseEdit.js';
import { AccessPolicy } from '../features/acceso/pages/AccessPolicy.js';
import { AdminHome } from '../features/acceso/pages/AdminHome.js';
import { MarcoAdministrar } from '../features/acceso/pages/MarcoAdministrar.js';
import { Modules } from '../features/acceso/pages/Modules.js';
import { AdministrativeBrand, AdministrativeLayout, AdministrativeNavigation } from './AdministrativeLayout.js';
import { Home } from '../features/administracion/pages/Home.js';
import { ServiceCommission } from '../features/personal/pages/ServiceCommission.js';
import { LeaveRequest } from '../features/personal/pages/LeaveRequest.js';
import { Personnel } from '../features/personal/pages/Personnel.js';
import { rutasDeBienes } from '../features/bienes/RutasBienes.js';
import { AccessLayout } from '../features/acceso/components/AccessLayout.js';
import { StudentHome, CareerWithoutPlan } from '../features/academico/pages/StudentHome.js';
import { CatalogEditor } from '../features/academico/pages/CatalogEditor.js';
import { CatalogList } from '../features/academico/pages/CatalogList.js';
import { Academic } from '../features/academico/pages/Academic.js';
import { UnsavedChangesProvider, useUnsavedChanges } from '../shared/components/UnsavedChanges.js';
import { StatusNotice } from '../shared/components/StatusNotice.js';
import { LoadingLabel, Skeleton, TableSkeleton } from '../shared/components/Skeleton.js';

function WorkspaceSessionLoading() {
  return <div className="workspace">
    <LoadingLabel>Comprobando sesión…</LoadingLabel>
    <div className="workspace-shell" aria-hidden="true">
      <div className="workspace-sidebar"><div className="workspace-sidebar-content">
        <Skeleton width="4rem" height="24px" /><div className="workspace-nav">{[0, 1, 2].map(index => <div className="workspace-nav-item" key={index}><Skeleton width="1rem" /><Skeleton width="68%" /></div>)}</div>
      </div></div>
      <div className="workspace-main"><div className="workspace-toolbar"><Skeleton width="11rem" /></div>
        <div className="admin-content"><Skeleton width="13rem" height="30px" /><div className="purchase-list"><TableSkeleton className="purchase-table-scroll" columns={[1, 2, 1]} /></div></div>
      </div>
    </div>
  </div>;
}

function AdministrativeArea() {
  const auth = useAuth(), guard = useUnsavedChanges();
  const session = auth.session!;
  const { pathname } = useLocation();
  const administrator = session.account.role === 'administrador';
  // La consulta académica conserva su propio marco; al administrador le muestra el menú administrativo.
  if (administrator && pathname === '/academico') return <Academic administration={{ brand: <AdministrativeBrand role={session.account.role} />, navigation: <AdministrativeNavigation role={session.account.role} /> }} />;
  const logout = async (origin?: HTMLElement) => { guard.request(() => { void auth.logout(); }, origin ?? null); };
  return <AdministrativeLayout account={session.account} expiresAt={session.expiresAt} logout={logout}>
    <Routes>
      <Route path="/administracion" element={<Home title={administrator ? 'Resumen de compras' : 'Inicio'} />} />
      {administrator && <Route path="/administracion/inicio" element={<AdminHome />} />}
      {administrator && <Route path="/administracion/usuarios" element={<MarcoAdministrar />}><Route index element={<Users />} /><Route path="ingreso" element={<AccessPolicy />} /><Route path="modulos" element={<Modules />} /><Route path="mallas" element={<CatalogList />} /></Route>}
      {administrator && <Route path="/administracion/usuarios/mallas/:planId/:version" element={<CatalogEditor />} />}
      <Route path="/administracion/perfil" element={<Profile key={session.account.id} />} />
      <Route path="/administracion/compras" element={<Purchases key={session.account.id} />} />
      <Route path="/administracion/compras/nueva" element={<PurchaseCreate key={session.account.id} />} />
      <Route path="/administracion/compras/captura" element={<PurchaseCapture key={session.account.id} />} />
      <Route path="/administracion/compras/importar" element={<PurchaseImport key={session.account.id} />} />
      <Route path="/administracion/compras/:id/editar" element={<PurchaseEdit key={session.account.id} />} />
      <Route path="/administracion/compras/:id" element={<Purchases key={session.account.id} />} />
      <Route path="/administracion/personal" element={<Personnel />} />
      <Route path="/administracion/personal/comision" element={<ServiceCommission />} />
      <Route path="/administracion/personal/permiso" element={<LeaveRequest />} />
      {rutasDeBienes()}
      <Route path="*" element={<Navigate to={destination(session)} replace />} />
    </Routes>
  </AdministrativeLayout>;
}

export function App() {
  const auth = useAuth();
  const { pathname, search, state } = useLocation();
  const checking = auth.status === 'checking';
  if (checking && /^\/(administracion|academico)(\/|$)/.test(pathname)) return <WorkspaceSessionLoading />;
  // Quien abrió un enlace directo sin sesión vuelve a esa página después de ingresar; si su rol no la abre, va a su inicio.
  const from = pathname === '/login' ? (state as { from?: string } | null)?.from : undefined;
  if (auth.status === 'authenticated' && auth.session && from) return <Navigate to={from} replace />;
  if (auth.status === 'authenticated' && auth.session && !['administrativo', 'administrador'].includes(auth.session.account.role)) {
    const student = auth.session.account.role === 'estudiante';
    return <Routes>{student && <><Route path="/academico/inicio" element={<StudentHome key={auth.session.account.id} />} /><Route path="/academico/carrera/:career" element={<CareerWithoutPlan />} /></>}<Route path="/academico" element={<Academic key={auth.session.account.id} />} /><Route path="/academico/perfil" element={<AcademicProfile key={auth.session.account.id} />} /><Route path="*" element={<Navigate to={student ? '/academico/inicio' : '/academico'} replace />} /></Routes>;
  }
  let content;
  if (auth.status === 'closing') content = <>
    <h1 id="access-title">Cenit</h1>
    <p className="cenit-access__intro" role="status">Cerrando sesión…</p>
  </>;
  else if (auth.status === 'error' || auth.status === 'logout-error') content = <>
    <h1 id="access-title">No pudimos completar la operación</h1>
    <StatusNotice kind="error" title={auth.status === 'logout-error' ? 'Cierre sin confirmar' : 'Sesión sin comprobar'} message={auth.message} />
    <button className="cenit-button cenit-button--primary cenit-access__primary" onClick={() => { void (auth.status === 'logout-error' ? auth.logout() : auth.refresh()); }}>Reintentar</button>
  </>;
  else if (checking || !auth.session) content = <>
    <Login checking={checking} />
    {!checking && !matchPath('/login', pathname) && <Navigate to="/login" replace state={auth.notice ? undefined : { from: pathname + search }} />}
  </>;
  if (auth.status === 'authenticated' && auth.session && ['administrativo', 'administrador'].includes(auth.session.account.role)) return <UnsavedChangesProvider key={auth.session.account.id}><AdministrativeArea /></UnsavedChangesProvider>;
  return <AccessLayout>{content}</AccessLayout>;
}

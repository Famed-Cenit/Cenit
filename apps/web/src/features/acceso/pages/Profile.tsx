import { accountRoleLabels } from '@cenit/contracts/auth';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/csr/EnvelopeSimple';
import { GoogleLogoIcon } from '@phosphor-icons/react/dist/csr/GoogleLogo';
import { modulesFor, roleIcons } from '../model/modules.js';
import { useProfile } from '../model/profile.js';
import { ProfileAvatar } from '../components/ProfileAvatar.js';
import { AccountProfileLink } from '../components/AccountProfileLink.js';
import { SessionWarning } from '../components/SessionWarning.js';
import { AcademicBrand, AcademicNavigation, useOwnProgress } from '../../academico/components/AcademicNavigation.js';
import { useAuth } from '../model/session.js';
import { GoogleAccess, useGoogleAvailability } from '../components/GoogleAccess.js';
import { WorkspaceShell } from '../../../shared/components/WorkspaceShell.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { useSidebar } from '../../../shared/lib/use-sidebar.js';
import '../admin.css';
import '../profile.css';

export function Profile() {
  const account = useAuth().session!.account;
  const availability = useGoogleAvailability();
  const profile = useProfile();
  const google = profile.data?.google;
  const opens = modulesFor(account.role), RoleIcon = roleIcons[account.role];
  return <div className="admin-page admin-fill profile-page">
    <h1>Mi perfil</h1>
    <section className="profile-hero" aria-labelledby="profile-account-title">
      <ProfileAvatar name={account.name} pictureUrl={google?.pictureUrl} className="profile-avatar" />
      <div><h2 id="profile-account-title">{account.name}</h2>
        <ul><li><RoleIcon size={20} weight="fill" aria-hidden="true" />{accountRoleLabels[account.role]}</li><li><EnvelopeSimpleIcon size={20} weight="fill" aria-hidden="true" /><span>{account.email}</span></li></ul></div>
    </section>
    <div className="profile-grid" data-cards={opens.length + 1}>
      <section className="profile-card" aria-labelledby="profile-google-title">
        <span className="profile-icon" aria-hidden="true"><GoogleLogoIcon size={28} weight="bold" /></span>
        <div className="profile-card__text"><h2 id="profile-google-title">Acceso con Google</h2>
          {profile.isPending && <><LoadingLabel>Consultando vinculación…</LoadingLabel><Skeleton width="13rem" /></>}
          {profile.isError && <div className="admin-error"><p role="alert">{profile.error.message}</p><button className="cenit-button" onClick={() => { void profile.refetch(); }}>Reintentar</button></div>}
          {google && <>
            <p role={google.linked ? 'status' : undefined}>{google.linked ? 'Cuenta Google vinculada.' : 'Tu cuenta todavía no está vinculada a Google.'}</p>
            {google.email && <p className="profile-mail">{google.email}</p>}
            {!google.enabled && <p>El acceso con Google está deshabilitado en este entorno.</p>}
            {google.enabled && !google.linked && <><p>Entra con tu correo Google autorizado desde la pantalla de acceso, o vincúlalo aquí.</p>
              {availability.data?.enabled && <GoogleAccess purpose="link" clientId={availability.data.clientId} onLinked={() => { void profile.refetch(); }} />}
              {availability.isError && <div className="admin-error"><p role="alert">No se pudo preparar Google.</p><button className="cenit-button" onClick={() => { void availability.refetch(); }}>Reintentar Google</button></div>}
            </>}
          </>}</div>
      </section>
      {opens.map(({ key, name, data, to, icon: ModuleIcon }) => <Link key={key} to={to} className="profile-card">
        <span className="profile-icon" aria-hidden="true"><ModuleIcon size={28} weight="fill" /></span><CaretRightIcon className="profile-card__go" size={20} aria-hidden="true" />
        <span className="profile-card__text"><strong>{name}</strong><span>{data}</span></span></Link>)}
    </div>
  </div>;
}

export function AcademicProfile() {
  const auth = useAuth(), account = auth.session!.account;
  const sidebar = useSidebar();
  const withoutHistory = useOwnProgress(account.role === 'estudiante').data === null;
  const main = useRef<HTMLElement>(null);
  useEffect(() => { document.title = 'Cenit · Mi perfil'; main.current?.focus(); return () => { document.title = 'Cenit'; }; }, []);
  return <WorkspaceShell sidebarState={sidebar} className="academic-workspace" skip={{ href: '#profile-content', label: 'Ir al perfil' }}
    navigationId="academic-navigation" navigationLabel="Área académica" account={{ name: account.name, role: accountRoleLabels[account.role] }} logout={auth.logout}
    accountActions={<AccountProfileLink to="/academico/perfil" />}
    brand={<AcademicBrand />} navigation={<AcademicNavigation withHome={withoutHistory} />}
    toolbarStart={<span>Mi perfil</span>}>
    <main ref={main} id="profile-content" className="profile-content cenit-page-enter" tabIndex={-1}><SessionWarning readOnly expiresAt={auth.session!.expiresAt} logout={auth.logout} /><Profile /></main>
  </WorkspaceShell>;
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams } from 'react-router';
import type { Icon } from '@phosphor-icons/react';
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise';
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen';
import { BowlFoodIcon } from '@phosphor-icons/react/dist/csr/BowlFood';
import { ChartBarIcon } from '@phosphor-icons/react/dist/csr/ChartBar';
import { FirstAidKitIcon } from '@phosphor-icons/react/dist/csr/FirstAidKit';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { HourglassMediumIcon } from '@phosphor-icons/react/dist/csr/HourglassMedium';
import { PersonSimpleRunIcon } from '@phosphor-icons/react/dist/csr/PersonSimpleRun';
import { StethoscopeIcon } from '@phosphor-icons/react/dist/csr/Stethoscope';
import { UserCheckIcon } from '@phosphor-icons/react/dist/csr/UserCheck';
import { accountRoleLabels } from '@cenit/contracts/auth';
import { AccountProfileLink } from '../../acceso/components/AccountProfileLink.js';
import { SessionWarning } from '../../acceso/components/SessionWarning.js';
import { useAuth } from '../../acceso/model/session.js';
import { StatePill } from '../../../shared/components/DataList.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { WorkspaceShell } from '../../../shared/components/WorkspaceShell.js';
import { HttpError } from '../../../shared/lib/http.js';
import { personName } from '../../../shared/lib/text-case.js';
import { useArrival } from '../../../shared/lib/use-enter-on-change.js';
import { useSidebar } from '../../../shared/lib/use-sidebar.js';
import { AcademicBrand, AcademicNavigation } from '../components/AcademicNavigation.js';
import { getPlans, getProgress, retryAcademicRead } from '../api/academic.js';
import { NUTRITION, offeredCatalogs } from '../model/catalog-versions.js';
import '../student-home.css';

// Las carreras sin malla publicada se anuncian sin adelantar contenido. `slug` es el identificador de su plan.
const careers: { slug: string; name: string; icon: Icon }[] = [
  { slug: NUTRITION, name: 'Nutrición y Dietética', icon: BowlFoodIcon }, { slug: 'medicina', name: 'Medicina', icon: StethoscopeIcon },
  { slug: 'enfermeria', name: 'Enfermería', icon: FirstAidKitIcon }, { slug: 'kinesiologia', name: 'Kinesiología', icon: PersonSimpleRunIcon },
];

function StudentShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const auth = useAuth(), account = auth.session!.account, sidebarState = useSidebar();
  const main = useRef<HTMLElement>(null);
  useEffect(() => { document.title = `Cenit · ${title}`; main.current?.focus({ preventScroll: true }); return () => { document.title = 'Cenit'; }; }, [title]);
  return <WorkspaceShell sidebarState={sidebarState} className="academic-workspace" skip={{ href: '#student-content', label: 'Ir al contenido' }} navigationId="academic-navigation" navigationLabel="Área académica"
    account={{ name: account.name, role: accountRoleLabels[account.role] }} accountActions={<AccountProfileLink to="/academico/perfil" />} logout={auth.logout}
    brand={<AcademicBrand />} navigation={<AcademicNavigation withHome />} toolbarStart={<p className="student-toolbar">{title}{subtitle && <span>{subtitle}</span>}</p>}>
    <main id="student-content" ref={main} className="student-content cenit-page-enter" tabIndex={-1}><SessionWarning expiresAt={auth.session!.expiresAt} logout={auth.logout} />{children}</main>
  </WorkspaceShell>;
}

/** Llegada de un estudiante. Con historial pasa directo a su malla; sin él, explica qué falta. */
export function StudentHome() {
  const account = useAuth().session!.account;
  const [checked, setChecked] = useState(false);
  const progress = useQuery({ queryKey: ['academic', account.id, 'progress', 'me'], queryFn: ({ signal }) => getProgress(null, signal), retry: retryAcademicRead });
  const plans = useQuery({ queryKey: ['academic', account.id, 'plans'], queryFn: ({ signal }) => getPlans(signal), retry: retryAcademicRead });
  const arrival = useArrival(progress.isPending), offered = offeredCatalogs(plans.data ?? []).offered;
  // Además de las carreras de la Facultad, las que la administración haya creado y publicado.
  const others = offered.filter((item, index) => !careers.some(career => career.slug === item.planId) && offered.findIndex(other => other.planId === item.planId) === index).map(item => ({ slug: item.planId, name: item.planName, icon: GraduationCapIcon }));
  if (progress.isPending) return <StudentShell title="Inicio"><LoadingLabel>Consultando tu historial…</LoadingLabel><div className="student-cards" aria-hidden="true"><Skeleton height="100%" /><Skeleton height="100%" /></div></StudentShell>;
  // Un error distinto de «sin perfil» lo explica la malla, con su propio reintento.
  if (progress.data || !(progress.error instanceof HttpError && progress.error.status === 404)) return <Navigate to="/academico" replace />;
  return <StudentShell title="Inicio">
    <header className="student-heading"><h1>Hola, {personName(account.name).split(' ')[0]}</h1><p>Tu cuenta está lista. Falta cargar tu historial para mostrarte tu avance.</p></header>
    <div className={`student-cards${arrival}`}>
      <section className="student-card"><h2>Tu avance</h2>
        <ol>
          <li><span className="student-step student-step--ok"><UserCheckIcon size={24} aria-hidden="true" /></span><div><strong>Cuenta creada</strong><p>Entras con tu correo institucional</p></div><StatePill tone="ok" label="Lista" /></li>
          <li><span className="student-step student-step--wait"><HourglassMediumIcon size={24} aria-hidden="true" /></span><div><strong>Historial académico</strong><p>Lo carga la Facultad, tú no tienes que hacer nada</p></div><StatePill tone="warn" label="Pendiente" /></li>
          <li><span className="student-step"><ChartBarIcon size={24} aria-hidden="true" /></span><div><strong>Avance en la malla</strong><p>Tus ramos aprobados, en curso y por cursar</p></div><StatePill tone="muted" label="Después" /></li>
        </ol>
        <button type="button" className="cenit-button cenit-button--primary" disabled={progress.isFetching} onClick={() => { setChecked(false); void progress.refetch().then(() => setChecked(true)); }}><ArrowClockwiseIcon size={18} aria-hidden="true" />{progress.isFetching ? 'Revisando…' : 'Revisar si ya está cargado'}</button>
        <p role="status" className="student-status">{checked ? 'Todavía no está cargado. Vuelve a intentarlo más adelante.' : ''}</p>
      </section>
      <section className="student-card"><h2>Mientras tanto, mira la malla de tu carrera</h2>
        <div className="student-careers">{[...careers, ...others].map(({ slug, name, icon: Icon }) => { const version = offered.findLast(item => item.planId === slug)?.version, ready = slug === NUTRITION || version; return <Link key={slug} to={slug === NUTRITION ? '/academico' : version ? `/academico?malla=${version}` : `/academico/carrera/${slug}`} data-ready={Boolean(ready)}><Icon size={34} aria-hidden="true" /><strong>{name}</strong><span>{ready ? 'Ver malla' : 'Aún no disponible'}</span></Link>; })}</div>
      </section>
    </div>
  </StudentShell>;
}

export function CareerWithoutPlan() {
  const { career: slug } = useParams(), career = careers.find(item => item.slug === slug && slug !== NUTRITION);
  if (!career) return <Navigate to="/academico" replace />;
  return <StudentShell title="Malla curricular" subtitle={career.name}>
    <div className="student-empty"><div className="student-empty__board" aria-hidden="true">{[6, 5, 6, 6, 5, 6, 5, 5, 4].map((count, index) => <div key={index}>{Array.from({ length: count }, (_, row) => <span key={row} />)}</div>)}</div>
      <section><span className="student-empty__icon"><BookOpenIcon size={30} aria-hidden="true" /></span><h1>La malla de {career.name} aún no está en Cenit</h1><p>Tu cuenta funciona igual. Cuando la Facultad publique la malla, la verás aquí con tu avance.</p>
        <div><Link className="cenit-button" to="/academico/inicio">Volver a Inicio</Link><Link className="cenit-button" to="/academico">Ver Nutrición</Link></div></section></div>
  </StudentShell>;
}

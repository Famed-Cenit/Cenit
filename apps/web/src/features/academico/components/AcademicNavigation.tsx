import { useQuery } from '@tanstack/react-query';
import { NavLink, useSearchParams } from 'react-router';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House';
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour';
import { useAuth } from '../../acceso/model/session.js';
import { getPlans } from '../api/academic.js';
import { offeredCatalogs } from '../model/catalog-versions.js';

const item = ({ isActive }: { isActive: boolean }) => `workspace-nav-item${isActive ? ' workspace-nav-item--active' : ''}`;
export const AcademicBrand = () => <div className="workspace-brand">Cenit<span>Consulta académica</span></div>;
/** `withHome` agrega Inicio mientras el estudiante no tenga historial; con historial entra directo a su malla. */
export function AcademicNavigation({ withHome = false }: { withHome?: boolean }) {
  const account = useAuth().session!.account, version = useSearchParams()[0].get('malla');
  // Nombra la carrera de la malla elegida; sin elección es la de Nutrición.
  const plans = useQuery({ queryKey: ['academic', account.id, 'plans'], queryFn: ({ signal }) => getPlans(signal), enabled: version !== null, retry: false });
  const career = version && offeredCatalogs(plans.data ?? []).offered.find(item => item.version === version)?.planName;
  return <nav className="workspace-nav" aria-label="Navegación académica">
    <p className="workspace-eyebrow">Académico</p>
    {withHome && <NavLink to="/academico/inicio" className={item}>{({ isActive }) => <><HouseIcon size={18} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />Inicio</>}</NavLink>}
    <details className="academic-nav-group" open>
      <summary><CaretRightIcon className="academic-nav-group__caret" size={12} aria-hidden="true" /><GraduationCapIcon size={18} weight="regular" aria-hidden="true" /><span>{career || 'Nutrición y Dietética'}</span></summary>
      <div className="academic-nav-group__items"><NavLink to="/academico" end className={item}>
        {({ isActive }) => <><SquaresFourIcon size={18} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />Malla curricular</>}
      </NavLink></div>
    </details>
  </nav>;
}

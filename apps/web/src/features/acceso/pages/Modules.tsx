import { Link } from 'react-router';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye';
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple';
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple';
import { modules, roleGroups, roleIcons, roleOrder } from '../model/modules.js';
import { FolderBody, FolderIcon } from '../../../shared/components/Folder.js';

/** Una carpeta por módulo, con lo que puede hacer cada rol. Sale de la lista única de módulos. */
export function Modules() {
  return <div className="folder-grid">{modules.map(({ icon: Icon, ...module }) => <section className="folder" key={module.key} aria-label={module.name}><FolderBody>
    <div className="folder-row folder-row--top"><FolderIcon><Icon weight="fill" /></FolderIcon><div className="folder-title"><h2>{module.name}</h2><p>{module.data}</p></div>
      <Link className="cenit-button" to={module.to} aria-label={`Abrir ${module.name}`}>Abrir<ArrowRightIcon size={16} aria-hidden="true" /></Link></div>
    <ul className="chip-grid">{roleOrder.map(role => { const access = module.access[role], RoleIcon = roleIcons[role], Sign = !access ? LockSimpleIcon : access === 'Ve y edita' ? PencilSimpleIcon : EyeIcon;
      return <li key={role} className="chip" data-off={!access || undefined}><RoleIcon size={22} weight="fill" aria-hidden="true" /><span><strong>{roleGroups[role]}</strong><span>{access ?? 'Sin acceso'}</span></span><Sign size={18} aria-hidden="true" /></li>; })}</ul>
  </FolderBody></section>)}</div>;
}

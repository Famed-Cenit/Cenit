import { Link } from 'react-router';
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour';
import { AdminHeading } from '../components/AdminHeading.js';
import { modules, roleNames, roleOrder } from '../model/modules.js';

export function Modules() {
  return <div className="admin-page admin-fill"><AdminHeading title="Módulos" />
    <div className="admin-grid admin-modules">{modules.map(({ icon: Icon, ...module }) => <section className="admin-card" key={module.key} aria-label={module.name}>
      <header><span className="admin-chip"><Icon size={22} aria-hidden="true" /></span><div><h2>{module.name}</h2><p>{module.data}</p></div></header>
      <dl>{[...roleOrder].reverse().map(role => <div className="account-line" key={role}><dt>{roleNames[role]}</dt><dd className={module.access[role] ? undefined : 'data-muted'}>{module.access[role] ?? 'Sin acceso'}</dd></div>)}</dl>
      <Link className="cenit-button" to={module.to}>Abrir {module.name}</Link></section>)}</div>
    <section className="admin-next"><span className="admin-chip"><SquaresFourIcon size={22} aria-hidden="true" /></span><h2>Próximo módulo</h2><p>Cuando se sume uno, aparecerá aquí y tendrás acceso desde el primer día.</p></section>
  </div>;
}

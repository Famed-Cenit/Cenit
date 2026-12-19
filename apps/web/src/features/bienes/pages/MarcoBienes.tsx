import type { ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import { AssetsHeader } from '../components/AssetsUi.js';
import { AddPerson } from './People.js';
import { InventorySearch } from './Inventario.js';
import { rutaListadoBienes } from '../model/routes.js';
import { useEnterOnChange } from '../../../shared/lib/use-enter-on-change.js';
import '../assets.css';
import '../../compras/records.css';

const actions: Record<string, ReactNode> = {
  '/administracion/bienes/entregas': <Link className="cenit-button cenit-button--primary" to="/administracion/bienes/entregas/nueva"><HandArrowDownIcon size={16} aria-hidden="true" />Nueva entrega</Link>,
  '/administracion/bienes/prestamos': <Link className="cenit-button cenit-button--primary" to="/administracion/bienes/prestamos/nuevo"><PlusIcon size={16} aria-hidden="true" />Nuevo préstamo</Link>,
  '/administracion/bienes/responsables': <AddPerson />,
};

/** Marco de los cuatro listados: el encabezado se monta una vez; al cambiar de pestaña sólo cambia el contenido de abajo. */
export function MarcoBienes() {
  const pathname = useLocation().pathname, path = rutaListadoBienes(pathname) ?? pathname;
  const enter = useEnterOnChange(path);
  const inventory = path === '/administracion/bienes';
  // El inventario ocupa el alto de la ventana: sólo su cuadrícula (o tabla) se desplaza.
  return <section className={`assets-page${path.endsWith('/responsables') ? '' : ' purchase-records'}${inventory ? ' assets-page--fill admin-fill' : ''}`}>
    <AssetsHeader actions={actions[path]} tools={inventory ? <InventorySearch /> : undefined} />
    <div key={path} className={`assets-outlet${enter}`}><Outlet /></div>
  </section>;
}

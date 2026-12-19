import { Route } from 'react-router';
import { Inventario } from './pages/Inventario.js';
import { AssetForm } from './pages/AssetForm.js';
import { Deliveries } from './pages/Deliveries.js';
import { DeliveryCreate } from './pages/DeliveryCreate.js';
import { Loans } from './pages/Loans.js';
import { LoanCreate } from './pages/LoanCreate.js';
import { People } from './pages/People.js';
import { MarcoBienes } from './pages/MarcoBienes.js';
import { rutaBaseBienes } from './model/routes.js';

export function rutasDeBienes() {
  return <>
    <Route element={<MarcoBienes />}>
      <Route path={rutaBaseBienes} element={<Inventario />} />
      <Route path={`${rutaBaseBienes}/entregas`} element={<Deliveries />} />
      <Route path={`${rutaBaseBienes}/entregas/:id`} element={<Deliveries />} />
      <Route path={`${rutaBaseBienes}/prestamos`} element={<Loans />} />
      <Route path={`${rutaBaseBienes}/prestamos/:id`} element={<Loans />} />
      <Route path={`${rutaBaseBienes}/responsables`} element={<People />} />
      <Route path={`${rutaBaseBienes}/:id`} element={<Inventario />} />
    </Route>
    <Route path={`${rutaBaseBienes}/nuevo`} element={<AssetForm key="new" />} />
    <Route path={`${rutaBaseBienes}/entregas/nueva`} element={<DeliveryCreate />} />
    <Route path={`${rutaBaseBienes}/prestamos/nuevo`} element={<LoanCreate />} />
    <Route path={`${rutaBaseBienes}/:id/editar`} element={<AssetForm key="edit" />} />
  </>;
}

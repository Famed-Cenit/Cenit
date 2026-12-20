import { Route } from 'react-router';
import { Inventario } from './pages/Inventario.js';
import { AssetForm } from './pages/AssetForm.js';
import { Deliveries } from './pages/Deliveries.js';
import { DeliveryCreate } from './pages/DeliveryCreate.js';
import { Loans } from './pages/Loans.js';
import { LoanCreate } from './pages/LoanCreate.js';
import { People } from './pages/People.js';
import { MarcoBienes } from './pages/MarcoBienes.js';
import { rutasBienes } from './model/routes.js';

export function rutasDeBienes() {
  return <>
    <Route element={<MarcoBienes />}>
      <Route path={rutasBienes.inventario.path} element={<Inventario />} />
      <Route path={rutasBienes.entregas.path} element={<Deliveries />} />
      <Route path={rutasBienes.fichaEntrega.path} element={<Deliveries />} />
      <Route path={rutasBienes.prestamos.path} element={<Loans />} />
      <Route path={rutasBienes.fichaPrestamo.path} element={<Loans />} />
      <Route path={rutasBienes.responsables.path} element={<People />} />
      <Route path={rutasBienes.fichaBien.path} element={<Inventario />} />
    </Route>
    <Route path={rutasBienes.nuevoBien.path} element={<AssetForm key="new" />} />
    <Route path={rutasBienes.nuevaEntrega.path} element={<DeliveryCreate />} />
    <Route path={rutasBienes.nuevoPrestamo.path} element={<LoanCreate />} />
    <Route path={rutasBienes.editarBien.path} element={<AssetForm key="edit" />} />
  </>;
}

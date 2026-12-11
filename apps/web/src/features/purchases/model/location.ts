import { useLocation } from 'react-router';

export function usePurchaseReturnTo() {
  const { state } = useLocation();
  const target: unknown = state?.purchasesReturnTo;
  return typeof target === 'string' && ['/administracion', '/administracion/compras'].some(base => target === base || target.startsWith(`${base}?`)) ? target : '/administracion/compras';
}

/** Dónde volver a ver una compra: su ficha sobre el registro o, si se llegó desde Inicio, sobre Inicio. */
export function purchaseDetailPath(id: string, returnTo: string) {
  const [path, query = ''] = returnTo.split('?');
  if (path !== '/administracion') return `/administracion/compras/${id}${query && `?${query}`}`;
  const params = new URLSearchParams(query);
  params.set('compra', id);
  return `/administracion?${params}`;
}

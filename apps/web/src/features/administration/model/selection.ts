import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { listPurchases } from '../../purchases/api/purchases.js';
import { periodRange } from '../../purchases/model/list.js';

/** Lo abierto en Inicio vive en la URL (`?compra=`, `?cuenta=`), junto al año y el proyecto: «atrás» cierra la ficha. */
function useHomeSheet(key: 'compra' | 'cuenta') {
  const [params] = useSearchParams(), location = useLocation(), navigate = useNavigate();
  const selected = params.get(key) ?? undefined;
  const path = (id?: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set(key, id); else next.delete(key);
    return `/administracion${next.size ? `?${next}` : ''}`;
  };
  // Si la ficha se abrió desde una lista, cerrarla deshace esa entrada del historial; con un enlace directo se reemplaza.
  const opened = (location.state as { homeSheet?: boolean } | null)?.homeSheet === true;
  return {
    selected, path,
    open: (id: string) => { void navigate(path(id), { state: { homeSheet: true } }); },
    show: (id: string) => { void navigate(path(id), { replace: true, state: location.state }); },
    close: () => { if (opened) void navigate(-1); else void navigate(path(), { replace: true }); },
  };
}
export const useHomePurchase = () => useHomeSheet('compra');
export const useHomeAccount = () => useHomeSheet('cuenta');

/** Mes elegido en el gráfico (`?mes=1…12`): Inicio completo pasa a ese mes hasta que se quita. */
export function useHomeMonth() {
  const [params, setParams] = useSearchParams();
  const value = Number(params.get('mes'));
  return {
    month: Number.isInteger(value) && value >= 1 && value <= 12 ? value : null,
    select: (month: number | null) => setParams(previous => {
      const next = new URLSearchParams(previous);
      if (month) next.set('mes', String(month)); else next.delete('mes');
      return next;
    }, { replace: true }),
  };
}

export const monthRange = (year: string, month: number | null) => periodRange(year, month ? String(month).padStart(2, '0') : '');

/** Las compras más recientes del mes elegido: la lista junto al gráfico y las que recorre su ficha. */
export function useMonthPurchases(year: string, month: number | null) {
  return useQuery({ queryKey: ['purchases', 'home-month', year, month], enabled: !!month, refetchOnMount: 'always',
    queryFn: ({ signal }) => listPurchases(1, signal, monthRange(year, month), { pageSize: 8 }) });
}

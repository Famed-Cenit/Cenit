import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { PurchaseSheet } from '../../purchases/components/PurchaseSheet.js';
import { PurchaseCapabilitiesProvider } from '../../purchases/model/capabilities.js';
import '../../purchases/records.css';

export const homePurchaseLinkId = (id: string) => `home-purchase-${id}`;

/** La compra abierta en Inicio vive en la URL (`?compra=`), junto al año y el proyecto: «atrás» cierra la ficha. */
export function useHomePurchase() {
  const [params] = useSearchParams(), location = useLocation(), navigate = useNavigate();
  const selected = params.get('compra') ?? undefined;
  const path = (id?: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set('compra', id); else next.delete('compra');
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

/** Ficha de compra sobre Inicio. `neighbours` son las compras de la lista que se está viendo, para recorrerlas. */
export function HomePurchaseSheet({ neighbours, side, headingId }: { neighbours: string[]; side: 'left' | 'right'; headingId: string }) {
  const { selected, path, show, close } = useHomePurchase();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (selected) {
      last.current = selected;
      document.getElementById(homePurchaseLinkId(selected))?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (last.current === null) return;
    const target = document.getElementById(homePurchaseLinkId(last.current)) ?? document.getElementById(headingId);
    last.current = null;
    target?.focus();
  }, [selected, headingId]);
  if (!selected) return null;
  return <div className="purchase-records home-sheet">
    <PurchaseCapabilitiesProvider fallback={null}>
      {() => <PurchaseSheet id={selected} side={side} neighbours={neighbours} returnTo={path()} onNavigate={show}
        onClose={deleted => { if (deleted) last.current = ''; close(); }} />}
    </PurchaseCapabilitiesProvider>
  </div>;
}

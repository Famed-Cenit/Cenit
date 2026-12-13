import { useEffect, useRef } from 'react';
import { PurchaseSheet } from '../../purchases/components/PurchaseSheet.js';
import { PurchaseCapabilitiesProvider } from '../../purchases/model/capabilities.js';
import { useHomePurchase } from '../model/selection.js';
import '../../purchases/records.css';

export const homePurchaseLinkId = (id: string) => `home-purchase-${id}`;

/** Ficha de compra sobre Inicio. `neighbours` son las compras de la lista que se está viendo, para recorrerlas. */
export function HomePurchaseSheet({ neighbours, side, headingId }: { neighbours: string[]; side: 'left' | 'right'; headingId: string }) {
  const { selected, path, show, close } = useHomePurchase();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (selected) {
      last.current = selected;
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

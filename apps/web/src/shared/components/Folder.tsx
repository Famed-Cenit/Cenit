import type { ReactNode } from 'react';
import './folder.css';

/**
 * Interior de una carpeta: pestaña, dos hojas que asoman y la tapa con el contenido. Va dentro de cualquier elemento con
 * la clase `folder` (enlace, botón, sección o ficha), que decide si se puede pulsar.
 * `data-tone="selected"` la pinta como elegida y `data-tone="closed"` guarda las hojas.
 */
export function FolderBody({ children }: { children: ReactNode }) {
  return <>
    <div className="folder__tab" aria-hidden="true" />
    <div className="folder__back"><div className="folder__paper" aria-hidden="true" /><div className="folder__paper folder__paper--near" aria-hidden="true" /><div className="folder__front">{children}</div></div>
  </>;
}

/** Ícono de la carpeta sobre su ficha blanca. */
export function FolderIcon({ children }: { children: ReactNode }) {
  return <span className="folder__icon" aria-hidden="true">{children}</span>;
}

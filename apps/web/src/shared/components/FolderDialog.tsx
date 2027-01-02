import type { ReactNode } from 'react';
import { useSheetDialog } from '../lib/use-sheet-dialog.js';
import { FolderBody } from './Folder.js';

/**
 * Ficha modal con forma de carpeta.
 * `leave` permite avisar de cambios sin guardar antes de cerrar con Escape o el fondo.
 */
export function FolderDialog({ titleId, leave = close => close(), onClose, children }: {
  titleId: string; leave?: (close: () => void, origin: HTMLElement | null) => void; onClose: () => void; children: (close: () => void) => ReactNode;
}) {
  const { dialog, closing, close } = useSheetDialog();
  // El aviso de cambios sin guardar se ancla al botón de cerrar: fuera del diálogo quedaría tapado.
  const dismiss = () => leave(close, dialog.current!.querySelector<HTMLElement>('[data-close]'));
  return <dialog ref={dialog} className={`folder-dialog${closing ? ' folder-dialog--closing' : ''}`} aria-labelledby={titleId} onClose={onClose}
    onCancel={event => { event.preventDefault(); dismiss(); }} onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className="folder" inert={closing}><FolderBody>{children(close)}</FolderBody></div>
  </dialog>;
}

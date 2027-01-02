import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { EmptyPanel } from '../../../shared/components/EmptyPanel.js';
import '../capture.css';

/** Archivos elegidos con el selector del sistema o soltados sobre una zona de la pantalla. */
export function useFileDrop({ label, accept, multiple, onFiles }: { label: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null), [dragging, setDragging] = useState(false);
  return {
    dragging, open: () => input.current?.click(),
    picker: <input hidden ref={input} type="file" multiple={multiple} accept={accept} aria-label={label}
      onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; onFiles(files); }} />,
    dropProps: {
      onDragOver: (event: DragEvent) => { event.preventDefault(); setDragging(true); },
      onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); },
      onDrop: (event: DragEvent) => { event.preventDefault(); setDragging(false); onFiles(Array.from(event.dataTransfer.files)); },
    },
  };
}

/** Primera pantalla para subir archivos. Toda la zona abre el selector; el teclado usa el botón, cuyo clic llega hasta aquí. */
export function DropPanel({ drop, busy, steps, ...panel }: {
  drop: ReturnType<typeof useFileDrop>; busy: boolean; icon: ReactNode; title: string; text: ReactNode; actions: ReactNode; steps: { title: string; text: string }[];
}) {
  return <EmptyPanel {...panel} {...drop.dropProps} className={`capture-panel-drop${drop.dragging ? ' is-over' : ''}`} aria-busy={busy}
    onClick={event => { if (!busy && !(event.target as Element).closest('a, li')) drop.open(); }}
    footer={<ol className="cenit-panel__cards capture-tips">{steps.map((step, index) => <li key={step.title}><b>{index + 1}</b><span><strong>{step.title}</strong>{step.text}</span></li>)}</ol>} />;
}

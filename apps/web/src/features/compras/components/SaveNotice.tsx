import { useEffect, useRef, type ReactNode } from 'react';
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info';
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle';

/** Aviso sobre el formulario tras intentar guardar. Recibe el foco al aparecer: el botón que se pulsó quedó deshabilitado mientras se enviaba. */
export function SaveNotice({ tone = 'error', children }: { tone?: 'error' | 'info'; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return <div ref={box} tabIndex={-1} role={tone === 'error' ? 'alert' : 'status'} className={`cenit-notice${tone === 'error' ? ' cenit-notice--error' : ''} purchase-save-notice`}>
    {tone === 'error' ? <WarningCircleIcon size={18} aria-hidden="true" /> : <InfoIcon size={18} aria-hidden="true" />}<div>{children}</div>
  </div>;
}

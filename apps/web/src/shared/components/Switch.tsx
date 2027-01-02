import './switch.css';

/** Interruptor de un solo tamaño para toda la app. El texto visible va fuera; `label` lo nombra para lectores de pantalla. */
export function Switch({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (checked: boolean, origin: HTMLButtonElement) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="cenit-switch" disabled={disabled}
    onClick={event => onChange(!checked, event.currentTarget)}><span aria-hidden="true" /></button>;
}

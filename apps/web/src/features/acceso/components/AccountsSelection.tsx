import { useRef, useState } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AccountRole, ManagedUser, UsersBulkUpdate } from '@cenit/contracts/auth';
import { saveUsers } from '../api/users.js';
import { roleNames, roleOrder } from '../model/modules.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { Select } from '../../../shared/components/Select.js';

type Change = Pick<UsersBulkUpdate, 'role' | 'active'>;
/** Barra que reemplaza al buscador mientras hay cuentas marcadas. El servidor aplica el cambio a todas o a ninguna. */
export function AccountsSelection({ users, onClear, onSaved }: { users: ManagedUser[]; onClear: () => void; onSaved: () => Promise<void> }) {
  const [change, setChange] = useState<Change | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const origin = useRef<HTMLElement | null>(null), bar = useRef<HTMLElement>(null);
  const count = `${users.length} ${users.length === 1 ? 'cuenta' : 'cuentas'}`;
  const ask = (next: Change, target: HTMLElement | null) => { origin.current = target; setError(''); setChange(next); };
  async function save() {
    if (!change) return;
    setBusy(true);
    try { await saveUsers({ users: users.map(user => ({ id: user.id, expectedVersion: user.version })), ...change }); await onSaved(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar los cambios.'); setChange(null); }
    finally { setBusy(false); }
  }
  return <section ref={bar} className="accounts-tools accounts-tools--selection cenit-swap" aria-label="Cuentas marcadas">
    <button type="button" className="data-action" aria-label="Quitar la selección" disabled={busy} onClick={onClear}><XIcon size={15} aria-hidden="true" /></button>
    <strong role="status">{count}</strong>{error && <p role="alert">{error}</p>}
    <Select label="Rol para la selección" value="" placeholder="Cambiar rol" disabled={busy} options={roleOrder.map(value => ({ value, label: roleNames[value] }))}
      onValueChange={value => ask({ role: value as AccountRole }, bar.current!.querySelector<HTMLElement>('.cenit-select-trigger'))} />
    <button type="button" className="cenit-button" disabled={busy} onClick={event => ask({ active: false }, event.currentTarget)}>Deshabilitar</button>
    <button type="button" className="cenit-button" disabled={busy} onClick={event => ask({ active: true }, event.currentTarget)}>Habilitar</button>
    <ContextualConfirm open={change !== null} origin={origin.current} busy={busy} cancelLabel="Volver" onCancel={() => setChange(null)} onConfirm={() => { void save(); }}
      title={change?.role ? `¿Cambiar ${count} a ${roleNames[change.role].toLocaleLowerCase('es')}?` : change?.active ? `¿Habilitar ${count}?` : `¿Deshabilitar ${count}?`}
      description={change?.active ? 'Podrán volver a entrar a Cenit.' : 'Se cerrarán sus sesiones abiertas.'} confirmLabel={change?.role ? 'Cambiar rol' : change?.active ? 'Habilitar' : 'Deshabilitar'} />
  </section>;
}

import { useRef, useState } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AccountRole, ManagedUser, UsersBulkUpdate } from '@cenit/contracts/auth';
import { saveUsers } from '../api/users.js';
import { roleNames, roleOrder } from '../model/modules.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { Select } from '../../../shared/components/Select.js';
import { initials } from '../../../shared/lib/initials.js';
import { personName } from '../../../shared/lib/text-case.js';

type Change = Pick<UsersBulkUpdate, 'role' | 'active'>;
/** Un cambio para todas las cuentas marcadas: el servidor lo aplica a todas o a ninguna. */
export function AccountsSelection({ users, onRemove, onClear, onSaved }: { users: ManagedUser[]; onRemove: (id: string) => void; onClear: () => void; onSaved: () => Promise<void> }) {
  const [role, setRole] = useState<AccountRole | ''>(''), [change, setChange] = useState<Change | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const origin = useRef<HTMLButtonElement | null>(null);
  const count = `${users.length} ${users.length === 1 ? 'cuenta' : 'cuentas'}`;
  const ask = (next: Change) => (event: React.MouseEvent<HTMLButtonElement>) => { origin.current = event.currentTarget; setError(''); setChange(next); };
  async function save() {
    if (!change) return;
    setBusy(true);
    try { await saveUsers({ users: users.map(user => ({ id: user.id, expectedVersion: user.version })), ...change }); await onSaved(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No pudimos guardar los cambios.'); setChange(null); }
    finally { setBusy(false); }
  }
  return <section className="account-editor" aria-labelledby="accounts-selection-title">
    <header><span className="data-avatar" aria-hidden="true">{users.length}</span><div><h2 id="accounts-selection-title">{count}</h2><p>El cambio se aplica a todas a la vez</p></div>
      <button type="button" className="data-action" aria-label="Quitar la selección" disabled={busy} onClick={onClear}><XIcon size={15} aria-hidden="true" /></button></header>
    <div className="account-selection">
      <ul>{users.map(user => <li key={user.id}><span className="data-avatar" aria-hidden="true">{initials(personName(user.name))}</span><span className="data-two"><span className="data-two__main">{personName(user.name)}</span><span className="data-two__sub">{roleNames[user.role]}</span></span>
        <button type="button" className="data-action" aria-label={`Quitar a ${personName(user.name)}`} disabled={busy} onClick={() => onRemove(user.id)}><XIcon size={15} aria-hidden="true" /></button></li>)}</ul>
      {error && <div className="admin-error"><p role="alert">{error}</p></div>}
      <div className="account-actions"><Select label="Rol para la selección" value={role} placeholder="Elegir rol" options={roleOrder.map(value => ({ value, label: roleNames[value] }))} onValueChange={value => setRole(value as AccountRole)} />
        <button type="button" className="cenit-button" disabled={!role || busy} onClick={ask({ role: role || undefined })}>Cambiar rol</button></div>
      <div className="account-actions"><button type="button" className="cenit-button" disabled={busy} onClick={ask({ active: false })}>Deshabilitar</button><button type="button" className="cenit-button cenit-button--primary" disabled={busy} onClick={ask({ active: true })}>Habilitar</button></div>
    </div>
    <ContextualConfirm open={change !== null} origin={origin.current} busy={busy} cancelLabel="Volver" onCancel={() => setChange(null)} onConfirm={() => { void save(); }}
      title={change?.role ? `¿Cambiar ${count} a ${roleNames[change.role].toLocaleLowerCase('es')}?` : change?.active ? `¿Habilitar ${count}?` : `¿Deshabilitar ${count}?`}
      description={change?.active ? 'Podrán volver a entrar a Cenit.' : 'Se cerrarán sus sesiones abiertas.'} confirmLabel={change?.role ? 'Cambiar rol' : change?.active ? 'Habilitar' : 'Deshabilitar'} />
  </section>;
}

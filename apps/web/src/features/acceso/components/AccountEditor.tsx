import { useEffect, useRef, useState, type FormEvent } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AccountRole, ManagedUser } from '@cenit/contracts/auth';
import { saveUser } from '../api/users.js';
import { useAuth } from '../model/session.js';
import { modules, roleNames, roleOrder, roleSummary } from '../model/modules.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { Switch } from '../../../shared/components/Switch.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { HttpError } from '../../../shared/lib/http.js';
import { initials } from '../../../shared/lib/initials.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { personName } from '../../../shared/lib/text-case.js';

export function AccountEditor({ user, onClose, onSaved, onReload }: { user: ManagedUser | null; onClose: () => void; onSaved: (user: ManagedUser) => Promise<void>; onReload: () => Promise<void> }) {
  const self = useAuth().session!.account.id === user?.id;
  const [name, setName] = useState(user?.name ?? ''), [email, setEmail] = useState('');
  const [role, setRole] = useState<AccountRole>(user?.role ?? 'estudiante');
  const [active, setActive] = useState(user?.active ?? true), [googleEnabled, setGoogleEnabled] = useState(user?.googleEnabled ?? true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [conflict, setConflict] = useState(false), [confirm, setConfirm] = useState(false);
  const submit = useRef<HTMLButtonElement>(null), title = useRef<HTMLHeadingElement>(null);
  const alive = useRef(true), saving = useRef<AbortController | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; saving.current?.abort(); }; }, []);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const guard = useUnsavedChanges();
  const changesAccess = Boolean(user && (role !== user.role || active !== user.active || googleEnabled !== user.googleEnabled));
  const dirty = user ? changesAccess || name !== user.name : Boolean(name || email);
  useProtectUnsavedChanges(dirty, busy, onClose);
  const fixedRole = self || Boolean(user?.hasHistory);
  async function save() {
    setBusy(true); setError(''); setConflict(false);
    const controller = new AbortController(); saving.current = controller;
    try {
      const saved = await saveUser(user ? { name, role, active, googleEnabled, expectedVersion: user.version } : { name, email: email.trim(), role }, user?.id, controller.signal);
      if (alive.current) await onSaved(saved);
    } catch (cause) {
      if (!alive.current) return;
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar la cuenta.');
      setConflict(cause instanceof HttpError && cause.status === 409);
    } finally { if (alive.current) { setConfirm(false); setBusy(false); } }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    if (changesAccess) setConfirm(true); else void save();
  }
  return <section className="account-editor" aria-labelledby="account-editor-title">
    <header><span className="data-avatar" aria-hidden="true">{initials(personName(user?.name ?? name)) || '+'}</span>
      <div><h2 ref={title} id="account-editor-title" tabIndex={-1}>{user ? personName(user.name) : 'Nueva cuenta'}</h2><p>{user?.googleEmail ?? 'Entrará con Google, sin otra contraseña'}</p></div>
      <button type="button" className="data-action" aria-label="Cerrar ficha" disabled={busy} onClick={event => guard.request(onClose, event.currentTarget)}><XIcon size={15} aria-hidden="true" /></button></header>
    <form onSubmit={send}>
      <fieldset disabled={busy}>
        <div className={user ? undefined : 'account-editor__pair'}>
          <label>Nombre completo<input {...noAutofill('user-name')} className="cenit-input" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
          {!user && <label>Correo Google<input {...noAutofill('user-email')} className="cenit-input" required type="email" maxLength={254} placeholder="nombre@ucn.cl" value={email} onChange={event => setEmail(event.target.value)} /></label>}
        </div>
        <div role="radiogroup" aria-labelledby="account-role"><h3 id="account-role">Rol</h3><div className="account-roles">
          {roleOrder.map(key => <label key={key} className="account-role"><input type="radio" name="account-role" checked={role === key} disabled={fixedRole} onChange={() => setRole(key)} /><strong>{roleNames[key]}</strong><span>{roleSummary[key]}</span></label>)}
        </div></div>
        <div><h3>Módulos que podrá abrir</h3><ul className="account-modules">{modules.map(module => { const open = Boolean(module.access[role]), Icon = module.icon;
          return <li key={module.key} data-open={open}><Icon size={18} aria-hidden="true" /><span>{module.name}</span><span className="data-list__sr">{open ? module.access[role] : 'Sin acceso'}</span></li>; })}</ul></div>
        {user && <div><h3>Acceso</h3>
          <div className="account-line"><span>Cuenta habilitada</span><Switch label="Cuenta habilitada" checked={active} disabled={self} onChange={setActive} /></div>
          <div className="account-line"><span>Ingreso con Google</span><Switch label="Ingreso con Google" checked={googleEnabled} onChange={setGoogleEnabled} /></div>
          {user.role === 'estudiante' && <div className="account-line"><span>Historial académico</span><strong className={user.hasHistory ? 'account-ok' : 'account-warn'}>{user.hasHistory ? 'Cargado' : 'Sin cargar'}</strong></div>}
          {user.email !== user.googleEmail && <div className="account-line"><span>Correo local</span><span>{user.email}</span></div>}
        </div>}
      </fieldset>
      <p className="account-hint">{self ? 'Es tu cuenta: no puedes cambiar tu rol ni deshabilitarte.' : user?.hasHistory ? 'Tiene un historial asociado, por eso conserva su rol de estudiante.' : user ? 'Si cambias el rol o el acceso, se cerrarán sus sesiones.' : 'Podrá entrar apenas la crees.'}</p>
      {error && <div className="admin-error"><p role="alert">{error}</p>{conflict && user && <button className="cenit-button" type="button" onClick={() => guard.request(() => { void onReload(); }, null, { description: 'Se descartarán tus cambios y se consultará la versión actual.' })}>Recargar cuenta</button>}</div>}
      <div className="account-actions"><button className="cenit-button" type="button" disabled={busy} onClick={event => guard.request(onClose, event.currentTarget)}>Cancelar</button><button ref={submit} className="cenit-button cenit-button--primary" disabled={busy || !dirty} type="submit">{busy ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear cuenta'}</button></div>
    </form>
    <ContextualConfirm open={confirm} origin={submit.current} title="¿Actualizar el acceso de esta cuenta?" description="Si cambia el rol, se deshabilita la cuenta o se retira Google, sus sesiones se cerrarán y deberá volver a ingresar." confirmLabel="Actualizar acceso" busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => { void save(); }} />
  </section>;
}

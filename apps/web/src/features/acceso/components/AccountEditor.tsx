import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle';
import { GoogleLogoIcon } from '@phosphor-icons/react/dist/csr/GoogleLogo';
import { HourglassMediumIcon } from '@phosphor-icons/react/dist/csr/HourglassMedium';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { useNavigate } from 'react-router';
import type { AccountRole, ManagedUser } from '@cenit/contracts/auth';
import { saveUser } from '../api/users.js';
import { useAuth } from '../model/session.js';
import { modules, roleIcons, roleNames, roleOrder } from '../model/modules.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { Switch } from '../../../shared/components/Switch.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { HttpError } from '../../../shared/lib/http.js';
import { initials } from '../../../shared/lib/initials.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { personName } from '../../../shared/lib/text-case.js';

const nothing = () => {};
function Line({ icon: LineIcon, title, detail, children }: { icon: Icon; title: string; detail: string; children?: ReactNode }) {
  return <div className="ficha-line"><LineIcon size={24} weight="fill" aria-hidden="true" /><span className="data-two"><strong>{title}</strong><span className="data-two__sub">{detail}</span></span>{children}</div>;
}

/** Contenido de la ficha de una cuenta; sin `user`, el alta. Vive dentro de una carpeta que `close` guarda. */
export function AccountEditor({ user, close, onSaved, onReload }: { user: ManagedUser | null; close: () => void; onSaved: (user: ManagedUser) => Promise<void>; onReload: () => Promise<void> }) {
  const self = useAuth().session!.account.id === user?.id;
  // Los nombres importados vienen en mayúsculas: se editan con escritura normal y sólo se guardan si alguien los cambia.
  const shownName = personName(user?.name ?? '');
  const [name, setName] = useState(shownName), [email, setEmail] = useState('');
  const [role, setRole] = useState<AccountRole>(user?.role ?? 'estudiante');
  const [active, setActive] = useState(user?.active ?? true), [googleEnabled, setGoogleEnabled] = useState(user?.googleEnabled ?? true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [conflict, setConflict] = useState(false), [blockedEmail, setBlockedEmail] = useState(false), [confirm, setConfirm] = useState(false);
  const submit = useRef<HTMLButtonElement>(null);
  const alive = useRef(true), saving = useRef<AbortController | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; saving.current?.abort(); }; }, []);
  const guard = useUnsavedChanges(), navigate = useNavigate();
  const changesAccess = Boolean(user && (role !== user.role || active !== user.active || googleEnabled !== user.googleEnabled));
  const dirty = user ? changesAccess || name !== shownName : Boolean(name || email);
  useProtectUnsavedChanges(dirty, busy, nothing);
  const fixedRole = self || Boolean(user?.hasHistory);
  async function save() {
    setBusy(true); setError(''); setConflict(false); setBlockedEmail(false);
    const controller = new AbortController(); saving.current = controller;
    try {
      const saved = await saveUser(user ? { name: name === shownName ? user.name : name, role, active, googleEnabled, expectedVersion: user.version } : { name, email: email.trim(), role }, user?.id, controller.signal);
      if (alive.current) { await onSaved(saved); if (alive.current) close(); }
    } catch (cause) {
      if (!alive.current) return;
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar la cuenta.');
      setConflict(cause instanceof HttpError && cause.status === 409);
      setBlockedEmail(cause instanceof HttpError && (cause.body as { error?: { code?: string } } | null)?.error?.code === 'GOOGLE_EMAIL_NOT_ALLOWED');
    } finally { if (alive.current) { setConfirm(false); setBusy(false); } }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    if (changesAccess) setConfirm(true); else void save();
  }
  return <form className="ficha" onSubmit={send}>
    <header><span className="data-avatar" aria-hidden="true">{initials(personName(user?.name ?? name)) || '+'}</span>
      <div><h2 id="account-title">{user ? personName(user.name) : 'Nueva cuenta'}</h2><p>{user?.googleEmail ?? 'Entrará con Google, sin otra contraseña'}</p></div>
      <button type="button" className="data-action" data-close aria-label="Cerrar ficha" autoFocus disabled={busy} onClick={event => guard.request(close, event.currentTarget)}><XIcon size={15} aria-hidden="true" /></button></header>
    <fieldset disabled={busy}>
      <div className={user ? undefined : 'ficha-pair'}>
        <label className="ficha-field">Nombre completo<input {...noAutofill('user-name')} className="cenit-input" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
        {!user && <label className="ficha-field">Correo Google<input {...noAutofill('user-email')} className="cenit-input" required type="email" maxLength={254} placeholder="nombre@ucn.cl" value={email} onChange={event => setEmail(event.target.value)} /></label>}
      </div>
      {user && <div className="ficha-lines">
        <Line icon={CheckCircleIcon} title="Cuenta habilitada" detail={active ? 'Puede entrar a Cenit' : 'No puede entrar'}><Switch label="Cuenta habilitada" checked={active} disabled={self} onChange={setActive} /></Line>
        <Line icon={GoogleLogoIcon} title="Ingreso con Google" detail={user.email === user.googleEmail ? user.googleLinked ? 'Ya entró con este correo' : 'Todavía no entra' : `Correo local: ${user.email}`}><Switch label="Ingreso con Google" checked={googleEnabled} onChange={setGoogleEnabled} /></Line>
      </div>}
      <div role="radiogroup" aria-labelledby="account-role"><h3 id="account-role">Rol</h3><div className="ficha-choices">
        {roleOrder.map(key => { const RoleIcon = roleIcons[key]; return <label key={key} className="ficha-choice"><input type="radio" name="account-role" checked={role === key} disabled={fixedRole} onChange={() => setRole(key)} /><RoleIcon size={24} weight="fill" aria-hidden="true" /><strong>{roleNames[key]}</strong></label>; })}
      </div></div>
      <div><h3>Podrá abrir</h3><ul className="ficha-opens">{modules.map(module => { const access = module.access[role], ModuleIcon = module.icon;
        return <li key={module.key} data-off={!access || undefined}><ModuleIcon size={24} weight="fill" aria-hidden="true" /><strong>{module.name}</strong><span className="data-list__sr">{access ?? 'Sin acceso'}</span></li>; })}</ul></div>
      {user?.role === 'estudiante' && !user.hasHistory && <p className="ficha-notice"><HourglassMediumIcon size={20} weight="fill" aria-hidden="true" />Falta cargar su historial</p>}
      {(self || user?.hasHistory) && <p>{self ? 'Es tu cuenta: no puedes cambiar tu rol ni deshabilitarte.' : 'Tiene un historial asociado, por eso conserva su rol de estudiante.'}</p>}
    </fieldset>
    {error && <div className="admin-error"><p role="alert">{error}</p>{conflict && user && <button className="cenit-button" type="button" onClick={event => guard.request(() => { void onReload(); }, event.currentTarget, { description: 'Se descartarán tus cambios y se consultará la versión actual.', confirmLabel: 'Recargar' })}>Recargar cuenta</button>}{blockedEmail && <button className="cenit-button" type="button" onClick={event => guard.request(() => { void navigate('/administracion/usuarios/ingreso'); }, event.currentTarget)}>Ir a Ingreso UCN</button>}</div>}
    <footer><button className="cenit-button" type="button" disabled={busy} onClick={event => guard.request(close, event.currentTarget)}>Cancelar</button><button ref={submit} className="cenit-button cenit-button--primary" disabled={busy || !dirty} type="submit">{busy ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear cuenta'}</button></footer>
    <ContextualConfirm open={confirm} origin={submit.current} title="¿Actualizar el acceso de esta cuenta?" description="Si cambia el rol, se deshabilita la cuenta o se retira Google, sus sesiones se cerrarán y deberá volver a ingresar." confirmLabel="Actualizar acceso" busy={busy} onCancel={() => setConfirm(false)} onConfirm={() => { void save(); }} />
  </form>;
}

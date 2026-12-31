import { useRef, useState, type FormEvent } from 'react';
import type { Icon } from '@phosphor-icons/react';
import { BuildingsIcon } from '@phosphor-icons/react/dist/csr/Buildings';
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle';
import { EnvelopeSimpleIcon } from '@phosphor-icons/react/dist/csr/EnvelopeSimple';
import { GoogleLogoIcon } from '@phosphor-icons/react/dist/csr/GoogleLogo';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { IdentificationCardIcon } from '@phosphor-icons/react/dist/csr/IdentificationCard';
import { KeyIcon } from '@phosphor-icons/react/dist/csr/Key';
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple';
import { StudentIcon } from '@phosphor-icons/react/dist/csr/Student';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { studentDomain, type AccessDomain } from '@cenit/contracts/auth';
import { useAccessPolicy } from '../model/access-policy.js';
import { useUsersSummary } from '../model/summary.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { FolderBody, FolderIcon } from '../../../shared/components/Folder.js';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';
import { Switch } from '../../../shared/components/Switch.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

type Removal = { title: string; description: string; label: string; run: () => void };
type Step = [Icon, string];
const domainIcons: Record<AccessDomain['domain'], Icon> = { 'alumnos.ucn.cl': StudentIcon, 'ucn.cl': BuildingsIcon, 'ce.ucn.cl': IdentificationCardIcon };
/** Cómo llega alguien a Cenit con ese correo, según lo que está permitido ahora. */
function stepsFor({ domain, allowed, autoCreate }: AccessDomain): Step[] {
  if (!allowed) return [[LockSimpleIcon, 'Ingreso cerrado'], [UsersIcon, 'Las cuentas se conservan'], [KeyIcon, 'Lo reabres cuando quieras']];
  if (domain === studentDomain && autoCreate) return [[GoogleLogoIcon, 'Entra con Google'], [UserPlusIcon, 'Cenit crea su cuenta'], [GraduationCapIcon, 'Ve su avance']];
  return [[UserPlusIcon, 'Creas su cuenta'], [KeyIcon, 'Eliges su rol'], [GoogleLogoIcon, 'Entra con Google']];
}

export function AccessPolicy() {
  const { policy, saving, setDomain, setEmail } = useAccessPolicy();
  const summary = useUsersSummary();
  const [mail, setMail] = useState(''), [removal, setRemoval] = useState<Removal | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const ask = (target: HTMLButtonElement, next: Removal) => { origin.current = target; setRemoval(next); };
  function allow(domain: AccessDomain, allowed: boolean, target: HTMLButtonElement) {
    const run = () => setDomain({ ...domain, allowed, autoCreate: allowed && domain.autoCreate }, allowed ? `Ingreso permitido con @${domain.domain}` : `Ingreso cerrado con @${domain.domain}`);
    if (allowed) run(); else ask(target, { title: `¿Cerrar el ingreso con @${domain.domain}?`, description: 'Se cerrarán las sesiones de Google de esas cuentas y no podrán volver a entrar hasta que lo permitas.', label: 'Cerrar ingreso', run });
  }
  function authorize(event: FormEvent) { event.preventDefault(); setEmail(mail.trim(), true, () => setMail('')); }
  function usage(matches: (domain: string) => boolean) {
    if (!summary.data) return ' ';
    const found = summary.data.domains.filter(item => matches(item.domain)), sum = (key: 'accounts' | 'entered') => found.reduce((total, item) => total + item[key], 0);
    return sum('accounts') ? `${sum('entered')} de ${sum('accounts')} ya entraron` : 'Sin cuentas todavía';
  }
  if (policy.isPending) return <><LoadingLabel>Consultando permisos de ingreso…</LoadingLabel><div className="folder-grid" aria-hidden="true">{[0, 1, 2, 3].map(item => <Skeleton key={item} height="100%" />)}</div></>;
  if (policy.isError) return <div className="admin-error"><p role="alert">{policy.error.message}</p><button className="cenit-button" onClick={() => { void policy.refetch(); }}>Reintentar</button></div>;
  return <>
    <div className="folder-grid">
      {policy.data.domains.map(domain => { const DomainIcon = domainIcons[domain.domain];
        return <section className="folder" key={domain.domain} data-tone={domain.allowed ? undefined : 'closed'} aria-label={`Correos @${domain.domain}`}><FolderBody>
          <div className="folder-row folder-row--top"><FolderIcon><DomainIcon weight="fill" /></FolderIcon><div className="folder-title"><h2>@{domain.domain}</h2><p>{usage(item => item === domain.domain)}</p></div>
            <Switch label={`Permitir ingreso con @${domain.domain}`} checked={domain.allowed} disabled={saving} onChange={(allowed, target) => allow(domain, allowed, target)} /></div>
          <div className="folder-stack">
            <ol className="step-grid" key={`${domain.allowed}${domain.autoCreate}`}>{stepsFor(domain).map(([StepIcon, title]) => <li key={title} className="chip chip--step cenit-swap"><StepIcon size={24} weight="fill" aria-hidden="true" />{title}</li>)}</ol>
            {domain.domain === studentDomain && <div className="chip chip--line"><span>Crear la cuenta al entrar</span><Switch label={`Crear cuentas de @${domain.domain} al entrar`} checked={domain.autoCreate} disabled={saving || !domain.allowed}
              onChange={autoCreate => setDomain({ ...domain, autoCreate }, autoCreate ? 'Los estudiantes nuevos tendrán su cuenta al entrar' : 'Ya no se crearán cuentas automáticamente')} /></div>}
          </div>
        </FolderBody></section>; })}
      <section className="folder" aria-label="Otros correos"><FolderBody>
        <div className="folder-row folder-row--top"><FolderIcon><EnvelopeSimpleIcon weight="fill" /></FolderIcon><div className="folder-title"><h2>Otros correos</h2><p>Uno por uno, los que autorices</p></div></div>
        <div className="folder-stack">
          {policy.data.emails.length > 0 && <ul className="mail-chips">{policy.data.emails.map(item => <li className="cenit-swap" key={item.email} title={item.hasAccount ? undefined : 'Falta crear su cuenta'}>{item.hasAccount && <CheckCircleIcon size={18} weight="fill" aria-hidden="true" />}<span>{item.email}</span>{!item.hasAccount && <small>Falta crear su cuenta</small>}
            {!item.own && <button type="button" aria-label={`Quitar ${item.email}`} disabled={saving} onClick={event => ask(event.currentTarget, { title: '¿Quitar este correo?', description: `${item.email} no podrá entrar con Google. Su cuenta y sus datos se conservan.`, label: 'Quitar correo', run: () => setEmail(item.email, false) })}><XIcon size={14} aria-hidden="true" /></button>}</li>)}</ul>}
          <form className="mail-form" onSubmit={authorize}><input {...noAutofill('access-email')} className="cenit-input" type="email" required maxLength={254} aria-label="Correo por autorizar" placeholder="correo@ejemplo.com" value={mail} onChange={event => setMail(event.target.value)} /><button className="cenit-button" type="submit" disabled={saving || !mail.trim()}>Autorizar</button></form>
        </div>
      </FolderBody></section>
    </div>
    <ContextualConfirm open={removal !== null} origin={origin.current} title={removal?.title ?? ''} description={removal?.description ?? ''} confirmLabel={removal?.label} cancelLabel="Volver" onCancel={() => setRemoval(null)} onConfirm={() => { removal?.run(); setRemoval(null); }} />
  </>;
}

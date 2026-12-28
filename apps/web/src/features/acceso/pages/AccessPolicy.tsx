import { useRef, useState, type FormEvent } from 'react';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import type { AccessDomain } from '@cenit/contracts/auth';
import { AdminHeading } from '../components/AdminHeading.js';
import { useAccessPolicy } from '../model/access-policy.js';
import { ContextualConfirm } from '../../../shared/components/ContextualConfirm.js';
import { LoadingLabel, TableSkeleton } from '../../../shared/components/Skeleton.js';
import { Switch } from '../../../shared/components/Switch.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const steps = [['Elige su cuenta Google', 'Con su correo @alumnos.ucn.cl, sin otra contraseña'], ['Cenit crea su cuenta', 'Queda como estudiante y aparece en Cuentas'], ['Ve su avance', 'Si su historial aún no está cargado, se le avisa']];
type Removal = { title: string; description: string; label: string; run: () => void };

export function AccessPolicy() {
  const { policy, saving, setDomain, setEmail } = useAccessPolicy();
  const [mail, setMail] = useState(''), [removal, setRemoval] = useState<Removal | null>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const ask = (target: HTMLButtonElement, next: Removal) => { origin.current = target; setRemoval(next); };
  function allow(domain: AccessDomain, allowed: boolean, target: HTMLButtonElement) {
    const run = () => setDomain({ ...domain, allowed, autoCreate: allowed && domain.autoCreate }, allowed ? `Ingreso permitido con @${domain.domain}` : `Ingreso cerrado con @${domain.domain}`);
    if (allowed) run(); else ask(target, { title: `¿Cerrar el ingreso con @${domain.domain}?`, description: 'Se cerrarán las sesiones de Google de esas cuentas y no podrán volver a entrar hasta que lo permitas.', label: 'Cerrar ingreso', run });
  }
  function authorize(event: FormEvent) { event.preventDefault(); setEmail(mail.trim(), true, () => setMail('')); }
  return <div className="admin-page admin-fill"><AdminHeading title="Ingreso UCN" />
    {policy.isPending && <><LoadingLabel>Consultando permisos de ingreso…</LoadingLabel><TableSkeleton className="" columns={[1, 1, 1]} /></>}
    {policy.isError && <div className="admin-error"><p role="alert">{policy.error.message}</p><button className="cenit-button" onClick={() => { void policy.refetch(); }}>Reintentar</button></div>}
    {policy.data && <>
      <div className="admin-grid admin-grid--3">{policy.data.domains.map(domain => { const student = domain.domain === 'alumnos.ucn.cl';
        return <section className="admin-card" key={domain.domain} aria-label={domain.domain}><h2>@{domain.domain}</h2>
          <div className="account-line"><span>Permitir ingreso</span><Switch label={`Permitir ingreso con @${domain.domain}`} checked={domain.allowed} disabled={saving} onChange={(allowed, target) => allow(domain, allowed, target)} /></div>
          <div className="account-line"><span>Crear cuenta al entrar</span>{student ? <Switch label={`Crear cuentas de @${domain.domain} al entrar`} checked={domain.autoCreate} disabled={saving || !domain.allowed}
            onChange={autoCreate => setDomain({ ...domain, autoCreate }, autoCreate ? 'Los estudiantes nuevos tendrán su cuenta al entrar' : 'Ya no se crearán cuentas automáticamente')} /> : <strong>No</strong>}</div>
          <div className="account-line"><span>Rol inicial</span><strong>{student ? 'Estudiante' : 'Lo eliges tú'}</strong></div></section>; })}</div>
      <div className="admin-grid admin-grid--2">
        <section className="admin-card"><h2>Correos fuera de la UCN</h2><p>Sólo entran los que autorices aquí, uno por uno</p>
          <ul className="admin-mails">{policy.data.emails.map(item => <li className="account-line" key={item.email}><span className="data-two"><span className="data-two__main">{item.email}</span><span className="data-two__sub">{item.own ? 'Tu cuenta' : item.hasAccount ? 'Con cuenta' : 'Falta crear su cuenta'}</span></span>
            <button type="button" className="data-action" aria-label={`Quitar ${item.email}`} disabled={item.own || saving} onClick={event => ask(event.currentTarget, { title: '¿Quitar este correo?', description: `${item.email} no podrá entrar con Google. Su cuenta y sus datos se conservan.`, label: 'Quitar correo', run: () => setEmail(item.email, false) })}><XIcon size={15} aria-hidden="true" /></button></li>)}
            {!policy.data.emails.length && <li className="admin-mails__none">No hay correos externos autorizados</li>}</ul>
          <form className="admin-mail-form" onSubmit={authorize}><input {...noAutofill('access-email')} className="cenit-input" type="email" required maxLength={254} aria-label="Correo por autorizar" placeholder="correo@ejemplo.com" value={mail} onChange={event => setMail(event.target.value)} /><button className="cenit-button cenit-button--primary" type="submit" disabled={saving || !mail.trim()}>Autorizar</button></form></section>
        <section className="admin-card"><h2>Cuando entra un estudiante nuevo</h2><ol className="admin-steps">{steps.map(([title, text], index) => <li key={title}><span aria-hidden="true">{index + 1}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol></section>
      </div>
    </>}
    <ContextualConfirm open={removal !== null} origin={origin.current} title={removal?.title ?? ''} description={removal?.description ?? ''} confirmLabel={removal?.label} cancelLabel="Volver" onCancel={() => setRemoval(null)} onConfirm={() => { removal?.run(); setRemoval(null); }} />
  </div>;
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { GooglePurpose } from '@cenit/contracts/auth';
import { createGoogleChallenge, getGoogleAvailability, linkGoogle } from '../api/google.js';
import { loadGoogleClient, type GoogleClient } from '../model/google-client.js';
import { useAuth } from '../model/session.js';
import { HttpError } from '../../../shared/lib/http.js';
import './google.css';

// El desafío de vinculación sirve cinco minutos en la misma sesión: volver a Mi perfil no pide otro. Se descarta al usarlo o al fallar.
let linkChallenge: { session: string; challenge: Awaited<ReturnType<typeof createGoogleChallenge>> } | null = null;

function googleMessage(error: unknown, purpose: GooglePurpose) {
  // El límite es por red, no por persona: quien lo ve puede no haber intentado nada.
  if (error instanceof HttpError && error.status === 429) return `Google está ocupado. Espera un minuto ${purpose === 'login' ? 'o entra con tu contraseña' : 'y vuelve a intentarlo'}.`;
  return error instanceof Error ? error.message : 'No se pudo completar el acceso con Google.';
}

export function useGoogleAvailability(enabled = true) {
  return useQuery({ queryKey: ['auth', 'google'], queryFn: ({ signal }) => getGoogleAvailability(signal), enabled, retry: false, staleTime: Infinity });
}

export function GoogleLoginLayout({ controls, children, busy = false }: { controls: ReactNode; children?: ReactNode; busy?: boolean }) {
  return <section className="google-access" data-purpose="login" aria-label="Acceso con Google" aria-busy={busy}>
    <div className="google-access__separator" aria-hidden="true">o</div>
    <div className="google-access__action">{controls}</div>
    {children}
  </section>;
}

export function GoogleAccess({ clientId, purpose, disabled = false, onBusy, onLinked }: {
  clientId: string; purpose: GooglePurpose; disabled?: boolean; onBusy?: (busy: boolean) => void; onLinked?: () => void;
}) {
  const auth = useAuth();
  const [stage, setStage] = useState<'idle' | 'loading' | 'choosing' | 'verifying' | 'linked'>('idle');
  const [message, setMessage] = useState('');
  const button = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const attempt = useRef<AbortController | null>(null);
  const client = useRef<GoogleClient | null>(null);
  const expiry = useRef<number | undefined>(undefined);
  // Sólo se mueve el foco si la persona inició el intento; al preparar o renovar podría estar escribiendo.
  const asked = useRef(false);
  const busyCallback = useRef(onBusy);
  busyCallback.current = onBusy;
  useEffect(() => { void prepare(); }, [clientId, purpose]);
  useEffect(() => {
    if (stage !== 'idle' || !message || !asked.current) return;
    if (!document.activeElement?.matches('input, textarea, select')) retry.current?.focus();
  }, [stage, message]);

  function cancel() {
    attempt.current?.abort(); attempt.current = null;
    clearTimeout(expiry.current);
    client.current?.cancel(); client.current?.disableAutoSelect();
    button.current?.replaceChildren();
    busyCallback.current?.(false);
  }
  useEffect(() => () => {
    attempt.current?.abort(); clearTimeout(expiry.current);
    client.current?.cancel(); client.current?.disableAutoSelect();
    busyCallback.current?.(false);
  }, []);

  // La ventana de Google le quita el foco a Cenit: renovar en ese momento descartaría su respuesta.
  function renew() {
    if (document.hidden || !document.hasFocus()) expiry.current = window.setTimeout(renew, 1000);
    else void prepare(true);
  }

  async function prepare(renewing = false) {
    if (disabled || stage === 'loading' || stage === 'verifying') return;
    // Al renovar, el botón anterior sigue en pantalla hasta que llega el desafío nuevo.
    if (renewing) attempt.current?.abort(); else cancel();
    const controller = new AbortController(); attempt.current = controller;
    if (!renewing) { setMessage(''); setStage('loading'); }
    try {
      const sdk = await loadGoogleClient();
      if (controller.signal.aborted) return;
      client.current = sdk;
      const session = purpose === 'link' && auth.session ? `${auth.session.account.id} ${auth.session.expiresAt}` : undefined;
      const saved = !renewing && linkChallenge && linkChallenge.session === session && Date.parse(linkChallenge.challenge.expiresAt) - Date.now() > 60_000 ? linkChallenge.challenge : null;
      const challenge = saved ?? await createGoogleChallenge(purpose, controller.signal);
      if (controller.signal.aborted) return;
      linkChallenge = session ? { session, challenge } : null;
      let submitted = false;
      sdk.initialize({ client_id: clientId, nonce: challenge.nonce, auto_select: false, ux_mode: 'popup', callback: response => {
        if (controller.signal.aborted || submitted) return;
        submitted = true; asked.current = true; linkChallenge = null;
        clearTimeout(expiry.current);
        button.current?.replaceChildren();
        setStage('verifying'); busyCallback.current?.(true);
        void complete(response.credential, controller);
      } });
      // Con size 'large' Google muestra el nombre y el correo de la sesión abierta; 'medium' deja el botón genérico.
      button.current!.replaceChildren();
      sdk.renderButton(button.current!, {
        type: 'standard', theme: 'outline', size: 'medium', shape: 'rectangular', locale: 'es',
        text: purpose === 'login' ? 'signin_with' : 'continue_with',
        logo_alignment: purpose === 'login' ? 'center' : 'left',
        width: Math.min(400, button.current!.parentElement!.clientWidth),
      });
      setStage('choosing');
      // Se renueva poco antes de vencer, sin avisos. Los límites cubren un reloj del equipo desajustado.
      expiry.current = window.setTimeout(renew, Math.min(285_000, Math.max(30_000, Date.parse(challenge.expiresAt) - Date.now() - 15_000)));
    } catch (error) { await failure(error, controller); }
  }
  async function failure(error: unknown, controller: AbortController) {
    if (controller.signal.aborted) return;
    linkChallenge = null;
    cancel(); setStage('idle');
    setMessage(googleMessage(error, purpose));
    // A rejected Google credential can coexist with a valid local session.
    if (purpose === 'link' && error instanceof HttpError && error.status === 401) await auth.refresh();
  }
  async function complete(credential: string, controller: AbortController) {
    try {
      if (purpose === 'login') await auth.loginGoogle(credential, controller.signal);
      else {
        const result = await linkGoogle(credential, controller.signal);
        if (!controller.signal.aborted && result.linked) {
          setStage('linked'); setMessage('Cuenta Google vinculada. Puedes usarla en tu próximo inicio de sesión.');
          onLinked?.();
        }
      }
      if (!controller.signal.aborted) { clearTimeout(expiry.current); busyCallback.current?.(false); }
    } catch (error) { await failure(error, controller); }
  }
  const controls = <>
    {stage === 'idle' && <button ref={retry} type="button" className="cenit-button google-access__retry" disabled={disabled} onClick={() => { asked.current = true; void prepare(); }}>Reintentar Google</button>}
    <div ref={button} className="google-access__button" inert={disabled || stage !== 'choosing'} />
    {(stage === 'loading' || stage === 'verifying') && <p role="status">{stage === 'loading' ? 'Preparando Google…' : 'Verificando con Cenit…'}</p>}
    {stage === 'loading' && <button type="button" className="cenit-button" onClick={() => { asked.current = true; cancel(); setStage('idle'); setMessage('Intento cancelado. Puedes volver a intentarlo.'); }}>Cancelar intento</button>}
  </>;
  const working = stage === 'loading' || stage === 'verifying';
  const feedback = message && <p role={stage === 'linked' ? 'status' : 'alert'}>{message}</p>;
  if (purpose === 'login') return <GoogleLoginLayout controls={controls} busy={working}>{feedback}</GoogleLoginLayout>;
  return <section className="google-access" data-purpose={purpose} aria-label="Vincular Google" aria-busy={working}>
    {controls}
    {feedback}
  </section>;
}

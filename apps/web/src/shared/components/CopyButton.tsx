import { useEffect, useState } from 'react';

/** Copia un texto al portapapeles y lo confirma en el propio botón durante un momento. */
export function CopyButton({ text, label, compact = false }: { text: string; label: string; compact?: boolean }) {
  const [result, setResult] = useState<'copied' | 'failed'>();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 2000);
    return () => clearTimeout(timer);
  }, [result]);
  return <button type="button" className={`cenit-button cenit-button--outline${compact ? ' cenit-button--copy' : ''}`}
    aria-live="polite" onClick={() => { void navigator.clipboard.writeText(text).then(() => setResult('copied'), () => setResult('failed')); }}>
    {result === 'copied' ? 'Copiado' : result === 'failed' ? 'No se pudo copiar' : label}
  </button>;
}

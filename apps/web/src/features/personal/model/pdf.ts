// Hoja completa: sin márgenes del navegador, el documento ya trae los suyos. Un pelo menos de alto evita otra hoja.
const sheet = `<!doctype html><meta charset="utf-8"><style>
@page { size: letter; margin: 0; }
html, body { margin: 0; }
img { display: block; width: 8.5in; height: 10.99in; }
</style>`;
// Margen para que el visor del navegador termine de abrir el PDF después de avisar que cargó.
const viewerDelay = 500;

/**
 * Imprime el PDF recibido (una hoja carta), sin reconstruir ni modificar el documento.
 * Safari dibuja un PDF como imagen: así sale a hoja completa. Su visor, en cambio, imprime antes de abrirlo y agrega una
 * hoja en blanco. Los demás navegadores no lo admiten como imagen y usan su visor.
 */
export function printPdf(blob: Blob, title: string, onError: () => void, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob), frame = document.createElement('iframe');
  frame.title = title;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:816px;height:1056px;border:0;pointer-events:none';
  let closed = false, view: Window | null = null, ready: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout); clearTimeout(ready);
    signal.removeEventListener('abort', cleanup);
    window.removeEventListener('afterprint', cleanup);
    try { view?.removeEventListener('afterprint', cleanup); } catch { /* El visor puede cambiar de origen. */ }
    frame.remove(); URL.revokeObjectURL(url);
  };
  const fail = () => { if (closed) return; cleanup(); if (!signal.aborted) onError(); };
  const print = () => {
    if (closed) return;
    clearTimeout(timeout);
    try {
      view = frame.contentWindow;
      if (!view) throw new Error('Impresión no disponible.');
      view.addEventListener('afterprint', cleanup, { once: true });
      view.focus(); view.print();
    } catch { fail(); }
  };
  const timeout = setTimeout(fail, 10_000);
  signal.addEventListener('abort', cleanup, { once: true });
  window.addEventListener('afterprint', cleanup, { once: true });
  frame.onerror = fail;

  frame.onload = () => {
    if (closed) return;
    const image = frame.contentDocument!.createElement('img');
    image.onload = () => { if (!closed) ready = setTimeout(print, 50); };
    image.onerror = () => {
      if (closed) return;
      frame.onload = () => { clearTimeout(ready); ready = setTimeout(print, viewerDelay); };
      frame.removeAttribute('srcdoc'); frame.src = url;
    };
    image.src = url;
    frame.contentDocument!.body.append(image);
  };
  frame.srcdoc = sheet;
  document.body.append(frame);
}

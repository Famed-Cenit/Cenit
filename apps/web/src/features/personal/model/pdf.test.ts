import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { printPdf } from './pdf.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('impresión del PDF recibido', () => {
  function setup() {
    const view = Object.assign(new EventTarget(), { focus: vi.fn(), print: vi.fn() });
    const image = { src: '', onload: () => {}, onerror: () => {} };
    const frame = { title: '', style: { cssText: '' }, src: '', srcdoc: '', onload: () => {}, onerror: () => {},
      setAttribute: vi.fn(), removeAttribute: vi.fn(), remove: vi.fn(), contentWindow: view, contentDocument: { createElement: () => image, body: { append: vi.fn() } } };
    const browser = new EventTarget();
    const revoke = vi.fn();
    vi.stubGlobal('window', browser);
    vi.stubGlobal('document', { createElement: () => frame, body: { append: vi.fn() } });
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:commission', revokeObjectURL: revoke });
    const controller = new AbortController(), onError = vi.fn();
    printPdf(new Blob(['%PDF-test']), 'Imprimir documento', onError, controller.signal);
    return { frame, image, view, browser, revoke, controller, onError };
  }
  it('en Safari imprime el PDF como imagen, a hoja carta completa, y lo libera después del diálogo', () => {
    const { frame, image, view, browser, revoke, onError } = setup();
    expect(frame.srcdoc).toContain('size: letter; margin: 0');
    frame.onload();
    expect(image.src).toBe('blob:commission');
    expect(view.print).not.toHaveBeenCalled();
    image.onload(); vi.advanceTimersByTime(50);
    expect(view.print).toHaveBeenCalledOnce();
    expect(frame.src).toBe('');
    browser.dispatchEvent(new Event('afterprint'));
    expect(frame.remove).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:commission');
    expect(onError).not.toHaveBeenCalled();
  });
  it('si el navegador no dibuja PDF como imagen usa su visor y espera a que lo abra', () => {
    const { frame, image, view } = setup();
    frame.onload(); image.onerror();
    expect(frame.src).toBe('blob:commission');
    frame.onload();
    expect(view.print).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(view.print).toHaveBeenCalledOnce();
  });
  it('informa el fallo y libera el documento si el visor no carga', () => {
    const { frame, view, revoke, onError } = setup();
    vi.advanceTimersByTime(10_000);
    expect(onError).toHaveBeenCalledOnce();
    expect(frame.remove).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledOnce();
    frame.onload();
    expect(view.print).not.toHaveBeenCalled();
  });
  it('cancela la impresión pendiente al abandonar la sesión', () => {
    const { frame, image, view, revoke, controller, onError } = setup();
    frame.onload(); image.onload(); controller.abort(); vi.advanceTimersByTime(50);
    expect(view.print).not.toHaveBeenCalled();
    expect(frame.remove).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });
});

// El anillo de foco orienta a quien navega con teclado. Tras usar el mouse el foco vuelve igual al control (por
// ejemplo, al cerrar una ficha), pero no se dibuja hasta que se vuelva a navegar con teclado; Escape no cuenta.
const NAVIGATION = new Set(['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

export function trackPointerFocus() {
  const root = document.documentElement;
  window.addEventListener('pointerdown', () => { root.dataset.pointer = ''; }, true);
  window.addEventListener('keydown', event => { if (NAVIGATION.has(event.key)) delete root.dataset.pointer; }, true);
}

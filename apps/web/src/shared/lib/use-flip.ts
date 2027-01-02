import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Al reordenar, cada elemento con `data-flip` se desliza desde donde estaba hasta su nuevo lugar. */
export function useFlip(container: RefObject<HTMLElement | null>) {
  const places = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, next = new Map<string, { x: number; y: number }>();
    for (const element of root.querySelectorAll<HTMLElement>('[data-flip]')) {
      // `offset` no cuenta el desplazamiento del tablero ni las animaciones en curso.
      const place = { x: element.offsetLeft, y: element.offsetTop }, before = places.current.get(element.dataset.flip!);
      next.set(element.dataset.flip!, place);
      if (!still && before && (before.x !== place.x || before.y !== place.y)) element.animate([{ translate: `${before.x - place.x}px ${before.y - place.y}px` }, { translate: '0 0' }], { duration: 200, easing: 'ease-out' });
    }
    places.current = next;
  });
}

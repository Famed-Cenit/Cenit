import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Cuando cambia lo que muestra un bloque, su alto se desliza en vez de saltar. */
export function useSmoothHeight(block: RefObject<HTMLElement | null>, contentKey: string, enabled = true) {
  const height = useRef(0), shownKey = useRef(contentKey);
  useLayoutEffect(() => {
    const element = block.current!, previous = height.current;
    height.current = element.offsetHeight;
    if (shownKey.current === contentKey) return;
    shownKey.current = contentKey;
    if (enabled && previous && previous !== height.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.animate([{ height: `${previous}px` }, { height: `${height.current}px` }], { duration: 220, easing: 'ease-out' });
    }
  });
}

import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent } from 'react';

/**
 * Tira horizontal que se recorre arrastrando con el mouse (la malla y los proyectos de Inicio). Un arrastre no cuenta
 * como clic. `content` es lo que, al cambiar, obliga a medir de nuevo si hay más hacia los lados. Con `item` (selector
 * de elementos del mismo ancho) las flechas avanzan de a uno y al soltar queda encajado, nunca a la mitad de uno. Sin
 * `item`, cada flecha avanza la parte `reach` del ancho visible.
 */
export function useDragScroll<T extends HTMLElement>(content: unknown, onStart?: () => void, item?: string, reach = .8) {
  const ref = useRef<T>(null);
  const drag = useRef<{ pointerId: number; startX: number; scrollLeft: number; dragged: boolean } | null>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const [dragging, setDragging] = useState(false);
  const restoreSnap = useRef<number>(undefined);
  const scrollable = edges.previous || edges.next;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const previous = element.scrollLeft > 1;
      const next = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      setEdges(current => current.previous === previous && current.next === next ? current : { previous, next });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener('scroll', update, { passive: true });
    return () => { observer.disconnect(); element.removeEventListener('scroll', update); };
  }, [content]);
  const cancel = () => { drag.current = null; setDragging(false); };
  const behavior = (): ScrollBehavior => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  // Distancia entre el comienzo de un elemento y el del siguiente (ancho más separación).
  const stepOf = (element: T) => {
    const [first, second] = item ? element.querySelectorAll(item) : [];
    return first && second ? second.getBoundingClientRect().left - first.getBoundingClientRect().left : 0;
  };
  const settle = (element: T) => {
    const step = stepOf(element);
    if (step) element.scrollTo({ left: Math.round(element.scrollLeft / step) * step, behavior: behavior() });
    // El encaje de CSS vuelve cuando termina el movimiento; antes lo cortaría con un salto.
    restoreSnap.current = window.setTimeout(() => { element.style.scrollSnapType = ''; }, 600);
  };
  const page = (direction: -1 | 1) => {
    const element = ref.current;
    if (!element) return;
    const step = stepOf(element);
    element.scrollTo({ behavior: behavior(),
      left: step ? (Math.round(element.scrollLeft / step) + direction) * step : element.scrollLeft + direction * element.clientWidth * reach });
  };
  return {
    ref, ...edges, scrollable, dragging, cancel, page,
    wasDragged: () => !!drag.current?.dragged,
    handlers: {
      onPointerDown: (event: PointerEvent<T>) => {
        drag.current = null;
        if (event.pointerType !== 'mouse' || event.button !== 0 || !scrollable) return;
        drag.current = { pointerId: event.pointerId, startX: event.clientX, scrollLeft: event.currentTarget.scrollLeft, dragged: false };
      },
      onPointerMove: (event: PointerEvent<T>) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId || event.buttons !== 1) return;
        const distance = event.clientX - current.startX;
        if (!current.dragged && Math.abs(distance) < 5) return;
        if (!current.dragged) {
          current.dragged = true;
          window.clearTimeout(restoreSnap.current);
          event.currentTarget.style.scrollSnapType = 'none';
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true); onStart?.();
        }
        event.preventDefault();
        event.currentTarget.scrollTo({ left: current.scrollLeft - distance, behavior: 'instant' });
      },
      onPointerUp: (event: PointerEvent<T>) => { setDragging(false); if (drag.current?.dragged) settle(event.currentTarget); else drag.current = null; },
      onPointerCancel: (event: PointerEvent<T>) => { if (drag.current?.dragged) settle(event.currentTarget); cancel(); },
      onPointerLeave: () => { if (!drag.current?.dragged) drag.current = null; },
      onLostPointerCapture: () => setDragging(false),
      onDragStart: (event: DragEvent<T>) => event.preventDefault(),
      onClickCapture: (event: MouseEvent<T>) => { if (drag.current?.dragged) { event.preventDefault(); event.stopPropagation(); drag.current = null; } },
    },
  };
}

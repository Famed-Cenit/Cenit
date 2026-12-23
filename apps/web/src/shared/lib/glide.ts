type Point = { left: number; top: number };
type Motion = { at: Point; speed: Point; to: Point; time?: number; frame: number; stop: () => void; finished: (() => void)[] };

const motions = new WeakMap<Element, Motion>();
/** Rigidez del resorte amortiguado (rad/s): con 11 llega en algo más de medio segundo. */
const PULL = 11;

/** Dónde va a quedar el contenedor cuando termine el movimiento en curso. */
export const glideTarget = (element: Element): Point => motions.get(element)?.to ?? { left: element.scrollLeft, top: element.scrollTop };

/**
 * Desplaza un contenedor como un resorte amortiguado: arranca de a poco, frena solo y, si llega un destino nuevo a
 * medio camino, sigue desde la velocidad que traía. La rueda o el mouse de la persona lo detienen.
 */
export function glide(element: Element, to: Partial<Point>) {
  return new Promise<void>(resolve => {
    const running = motions.get(element);
    const clamp = (value: number, room: number) => Math.max(0, Math.min(value, room));
    const goal = {
      left: clamp(to.left ?? glideTarget(element).left, element.scrollWidth - element.clientWidth),
      top: clamp(to.top ?? glideTarget(element).top, element.scrollHeight - element.clientHeight),
    };
    if (running) { running.to = goal; running.finished.push(resolve); return; }
    // Con la pestaña oculta no llegan cuadros de animación; con «reducir movimiento» no se anima.
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { element.scrollTo({ ...goal, behavior: 'instant' }); resolve(); return; }
    const motion: Motion = {
      at: { left: element.scrollLeft, top: element.scrollTop }, speed: { left: 0, top: 0 }, to: goal, frame: 0, finished: [resolve],
      stop: () => {
        cancelAnimationFrame(motion.frame);
        motions.delete(element);
        element.removeEventListener('wheel', motion.stop);
        element.removeEventListener('pointerdown', motion.stop);
        motion.finished.forEach(done => done());
      },
    };
    const step = (now: number) => {
      // Se avanza el tiempo real: la fórmula es exacta, así que con cuadros lentos tampoco se queda atrás.
      const seconds = Math.min(.25, (now - (motion.time ?? now - 16)) / 1000), decay = Math.exp(-PULL * seconds);
      motion.time = now;
      let settled = true;
      for (const axis of ['left', 'top'] as const) {
        const away = motion.at[axis] - motion.to[axis], drift = motion.speed[axis] + PULL * away;
        const next = (away + drift * seconds) * decay;
        motion.speed[axis] = (drift - PULL * (away + drift * seconds)) * decay;
        motion.at[axis] = motion.to[axis] + next;
        if (Math.abs(next) > .5 || Math.abs(motion.speed[axis]) > 8) settled = false;
      }
      element.scrollTo({ ...(settled ? motion.to : motion.at), behavior: 'instant' });
      if (settled) motion.stop(); else motion.frame = requestAnimationFrame(step);
    };
    motions.set(element, motion);
    element.addEventListener('wheel', motion.stop, { passive: true });
    element.addEventListener('pointerdown', motion.stop);
    motion.frame = requestAnimationFrame(step);
  });
}

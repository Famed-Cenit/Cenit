import { describe, expect, it } from 'vitest';
import { boardLayout } from './board-layout.js';

const area = (rect: { w: number; h: number }) => rect.w * rect.h;

describe('reparto de las cuentas de Inicio', () => {
  it('con pocas cuentas llena el espacio como un treemap, sin desplazamiento', () => {
    const { rects, big, width } = boardLayout([40, 25, 20, 15], 1200, 400);
    expect(big).toBe(4); expect(width).toBe(1200);
    expect(rects.reduce((sum, rect) => sum + area(rect), 0)).toBeCloseTo(1200 * 400);
    expect(area(rects[0]!) / area(rects[3]!)).toBeCloseTo(40 / 15);
  });
  it('con 35 cuentas deja las menores en columnas completas que se recorren hacia el lado', () => {
    const amounts = [280, 210, 160, 120, 90, 70, ...Array.from({ length: 29 }, (_, index) => 30 * .85 ** index)];
    const { rects, big, width } = boardLayout(amounts, 1200, 400);
    expect(big).toBe(6); expect(rects).toHaveLength(35);
    expect(width).toBeGreaterThan(1200);
    const tail = rects.slice(big), columns = new Map<number, number>();
    for (const rect of tail) {
      expect(rect.w).toBeGreaterThanOrEqual(136); expect(rect.w).toBeLessThanOrEqual(260); expect(rect.h).toBeGreaterThanOrEqual(88);
      columns.set(rect.x, (columns.get(rect.x) ?? 0) + rect.h);
    }
    for (const height of columns.values()) expect(height).toBeCloseTo(400);
    // Se nota la diferencia de gasto: la primera de las menores es bastante más grande que la última, y ninguna supera a las mayores.
    expect(area(tail[0]!)).toBeGreaterThan(2 * area(tail.at(-1)!));
    expect(area(tail[0]!)).toBeLessThan(area(rects[big - 1]!));
  });
  it('una cuenta que quedaría como una astilla pasa a las columnas', () => {
    const { rects, big } = boardLayout([35, 31, 27, 23, 19, 15, ...Array.from({ length: 29 }, () => 2)], 880, 222);
    expect(big).toBeLessThan(6);
    for (const rect of rects) { expect(rect.w).toBeGreaterThanOrEqual(104); expect(rect.h).toBeGreaterThanOrEqual(72); }
  });
  it('si las menores caben, todo entra en el ancho', () => {
    const { rects, width } = boardLayout([400, 300, 100, 80, 60, 40, 5, 5, 5, 5], 1400, 400);
    expect(width).toBe(1400);
    expect(Math.max(...rects.map(rect => rect.x + rect.w))).toBeCloseTo(1400);
  });
});

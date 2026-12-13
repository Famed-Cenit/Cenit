import { describe, expect, it } from 'vitest';
import { boardLayout, boardZoom, type Rect } from './board-layout.js';

const area = (rect: Rect) => rect.w * rect.h;
/** 35 cuentas, como las de la Facultad: pocas grandes y muchas chicas. */
const many = [280, 210, 160, 140, 120, 105, ...Array.from({ length: 29 }, (_, index) => 90 * .87 ** index)];
const overlap = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > .5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > .5;
/** Cuántas cuentas se ven enteras sin desplazarse. */
const visible = (rects: Rect[], width: number) => rects.filter(rect => rect.x + rect.w <= width + .5).length;

describe('reparto de las cuentas de Inicio', () => {
  it('en cada pantalla llena el espacio sin pisarse ni dejar bloques ilegibles', () => {
    for (const [width, height] of [[760, 180], [1180, 220], [1600, 340], [2300, 720]] as const) {
      const layout = boardLayout(many, width, height);
      expect(layout.rects).toHaveLength(35);
      expect(layout.rects.reduce((sum, rect) => sum + area(rect), 0)).toBeCloseTo(layout.width * height, -4);
      for (const [index, rect] of layout.rects.entries()) {
        expect(rect.w).toBeGreaterThanOrEqual(100); expect(rect.h).toBeGreaterThanOrEqual(71.5);
        expect(rect.y + rect.h).toBeLessThanOrEqual(height + .5);
        for (const other of layout.rects.slice(index + 1)) expect(overlap(rect, other)).toBe(false);
      }
    }
  });
  it('arma un rompecabezas: una vertical, dos filas que no calzan y una echada sobre dos verticales', () => {
    const height = 230, [first, ...rest] = boardLayout(many, 1180, height).rects;
    expect(first!.h).toBeCloseTo(height); expect(first!.h).toBeGreaterThan(first!.w);
    const five = rest.slice(0, 5), upper = five.slice(0, 2), lower = five.slice(2);
    expect(upper.every(rect => rect.y === 0)).toBe(true); expect(lower.every(rect => rect.y > 0)).toBe(true);
    for (const a of upper.slice(1)) for (const b of lower.slice(1)) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(24);
    const [wide, left, right] = rest.slice(5, 8);
    expect(wide!.w).toBeGreaterThan(wide!.h); expect(wide!.w).toBeCloseTo(left!.w + right!.w);
    expect(left!.h).toBeGreaterThan(wide!.h);
  });
  it('una pantalla más grande muestra más cuentas en vez de agrandar los bloques', () => {
    const small = boardLayout(many, 900, 220), wide = boardLayout(many, 1500, 220), tall = boardLayout(many, 1500, 460);
    expect(visible(wide.rects, 1500)).toBeGreaterThan(visible(small.rects, 900));
    expect(visible(tall.rects, 1500)).toBeGreaterThan(visible(wide.rects, 1500));
    for (const layout of [small, wide, tall]) expect(Math.max(...layout.rects.map(area))).toBeLessThan(90_000);
  });
  it('en un monitor agranda un poco los bloques y en un portátil los deja igual', () => {
    expect([900, 1200, 1280].map(boardZoom)).toEqual([1, 1, 1]);
    expect(boardZoom(1600)).toBe(1.25);
    expect(boardZoom(2300)).toBe(1.25);
  });
  it('en pantallas altas mantiene la jerarquía: ninguna cuenta queda a la izquierda de otra que gasta bastante más', () => {
    for (const [width, height] of [[1900, 480], [1500, 460], [2300, 720]] as const) {
      const { rects } = boardLayout(many, width, height);
      expect(rects[0]!.h).toBeCloseTo(height);
      // Las cinco que siguen a la mayor comparten tramo, a su derecha, y antes que las demás.
      const start = Math.min(...rects.slice(1, 6).map(rect => rect.x));
      expect(start).toBeCloseTo(rects[0]!.w);
      for (const rect of rects.slice(9)) expect(rect.x).toBeGreaterThan(start + 1);
    }
  });
  it('mientras más gasta una cuenta, más grande es su bloque', () => {
    const { rects } = boardLayout(many, 1200, 230);
    expect(area(rects[0]!)).toBeGreaterThan(area(rects[5]!));
    expect(area(rects[0]!)).toBeGreaterThan(2 * area(rects.at(-1)!));
  });
  it('con pocas cuentas, o ninguna sobrante, llena el ancho sin desplazamiento', () => {
    for (const amounts of [[40], [40, 25], [40, 25, 20], [40, 25, 20, 15], [40, 25, 20, 15, 10, 8, 5]]) {
      const { rects, width } = boardLayout(amounts, 1400, 400);
      expect(width).toBe(1400);
      expect(rects).toHaveLength(amounts.length);
      expect(rects.reduce((sum, rect) => sum + area(rect), 0)).toBeCloseTo(1400 * 400, -3);
    }
  });
  it('con pocas cuentas el tamaño es la parte del gasto', () => {
    const { rects } = boardLayout([450, 200], 1100, 230);
    expect(area(rects[0]!) / area(rects[1]!)).toBeCloseTo(450 / 200, 1);
  });
});

export type Rect = { x: number; y: number; w: number; h: number };

/** Superficie de un bloque en píxeles: la menor y la de la cuenta que más gasta, sea cual sea la pantalla. */
const AREA = { min: 12_500, max: 42_000 };
/** Un bloque más angosto o bajo que esto no deja leer su cuenta. */
const MIN = { w: 128, h: 72 };
/** Alto habitual de una figura (dos filas de bloques); una pantalla más alta apila varias. */
const BAND = 230;
/** Alto mínimo de una figura apilada sobre otra: dos filas de bloques legibles. */
const STACKED = MIN.h * 2;
/** Hasta cuántas cuentas el tamaño es la parte exacta del gasto. */
const FEW = 8;

/** Ancho del gráfico en un portátil, hasta donde los bloques tienen su tamaño base, y cuánto crecen como máximo. */
const LAPTOP = 1280;
const MAX_ZOOM = 1.25;

/** Cuánto se agrandan los bloques en un monitor: allí entran menos que con el tamaño base. Su letra crece la mitad. */
export const boardZoom = (width: number) => Math.min(MAX_ZOOM, Math.max(1, width / LAPTOP));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Largos proporcionales a `values` que suman `size`, sin que ninguno baje de `min`. */
function split(values: number[], size: number, min: number): number[] {
  if (values.length * min > size) return values.map(() => size / values.length);
  const low = new Set<number>();
  for (;;) {
    const free = size - low.size * min, total = sum(values.filter((_, index) => !low.has(index)));
    const lengths = values.map((value, index) => low.has(index) ? min : total ? free * value / total : free / (values.length - low.size));
    const short = lengths.findIndex((length, index) => !low.has(index) && length < min - .001);
    if (short < 0) return lengths;
    low.add(short);
  }
}

/** Bloques uno al lado del otro. */
function across(values: number[], box: Rect): Rect[] {
  let x = box.x;
  return split(values, box.w, MIN.w).map(w => { const rect = { ...box, x, w }; x += w; return rect; });
}

/** Bloques uno sobre otro. */
function down(values: number[], box: Rect): Rect[] {
  let y = box.y;
  return split(values, box.h, MIN.h).map(h => { const rect = { ...box, y, h }; y += h; return rect; });
}

/** Una figura del rompecabezas: cuántas piezas de ancho tiene y cómo acomoda sus cuentas dentro de su caja. */
type Shape = { columns: (count: number) => number; place: (areas: number[], box: Rect) => Rect[] };

/** Una pieza vertical a todo el alto. */
const tower: Shape = { columns: () => 1.3, place: (_, box) => [box] };
/** Dos filas con distinta cantidad de piezas, para que las uniones no calcen. */
const rows: Shape = {
  columns: count => Math.ceil(count / 2),
  place: (areas, box) => {
    const top = areas.slice(0, Math.floor(areas.length / 2)), rest = areas.slice(top.length);
    const [upper, lower] = down([sum(top), sum(rest)], box);
    return [...across(top, upper!), ...across(rest, lower!)];
  },
};
/** Una echada arriba y dos verticales abajo. */
const cap: Shape = {
  columns: () => 2,
  place: ([first = 0, ...rest], box) => {
    const [upper, lower] = down([first, sum(rest)], box);
    return [upper!, ...across(rest, lower!)];
  },
};
/** Una vertical y, al lado, dos echadas. */
const side: Shape = {
  columns: () => 2,
  place: ([first = 0, ...rest], box) => {
    const [left, right] = across([first, sum(rest)], box);
    return [left!, ...down(rest, right!)];
  },
};
/** Dos verticales arriba y una echada abajo. */
const base: Shape = {
  columns: () => 2,
  place: (areas, box) => {
    const [upper, lower] = down([sum(areas.slice(0, 2)), sum(areas.slice(2))], box);
    return [...across(areas.slice(0, 2), upper!), lower!];
  },
};
/** Dos echadas, para lo que sobra al final. */
const pair: Shape = { columns: () => 1.3, place: down };

/** El orden en que se arman las figuras: primero la mayor y las que la siguen; después se turnan. */
const START = [{ shape: tower, count: 1 }, { shape: rows, count: 5 }];
const TURNS = [{ shape: cap, count: 3 }, { shape: side, count: 3 }, { shape: base, count: 3 }, { shape: rows, count: 5 }];

/** Qué figura toma cada tanda de cuentas, sin dejar una o dos sueltas al final. */
function shapes(total: number) {
  const out: { shape: Shape; start: number; count: number }[] = [];
  for (let start = 0; start < total;) {
    const next = START[out.length] ?? TURNS[(out.length - START.length) % TURNS.length]!, left = total - start;
    let { shape, count } = next;
    if (out.length && left < 3) { count = left; shape = left === 1 ? tower : pair; }
    else if (count > 1 && left < count + 3) { count = left; shape = left === 3 ? cap : rows; }
    out.push({ shape, start, count });
    start += count;
  }
  return out;
}

/**
 * Reparto de las cuentas, ordenadas de mayor a menor gasto, como un rompecabezas de piezas verticales y echadas que se
 * recorre hacia la derecha. El tamaño de cada bloque crece con su gasto pero no con la pantalla: una más grande muestra
 * más cuentas. Solo cuando todas caben a la vista se reparte el espacio que sobra, en partes iguales; con `FEW` o menos,
 * el tamaño es su parte del gasto. `width` es el ancho total: si supera el pedido, hay que desplazarse.
 */
export function boardLayout(amounts: number[], width: number, height: number) {
  const zoom = boardZoom(width);
  // Se arma con las medidas de un portátil y se agranda entero.
  const base = arrange(amounts, Math.floor(width / zoom + 1e-6), height / zoom);
  const rects = base.rects.map(rect => ({ x: rect.x * zoom, y: rect.y * zoom, w: rect.w * zoom, h: rect.h * zoom }));
  return { rects, width: Math.max(width, Math.round(base.width * zoom)) };
}

/** El reparto a tamaño base. */
function arrange(amounts: number[], width: number, height: number) {
  const top = amounts[0] ?? 0, low = amounts.at(-1) ?? 0;
  // En una franja más baja que lo habitual los bloques se achican parejo, para que no queden todos echados.
  const short = Math.min(1, height / BAND);
  const natural = amounts.map(amount => short * (AREA.min + (AREA.max - AREA.min) * (top > low ? (amount - low) / (top - low) : 0)));
  const grow = Math.max(1, width * height / (sum(natural) || 1));
  const spare = Math.max(0, width * height - sum(natural)) / amounts.length, total = sum(amounts);
  // Con pocas cuentas no hay más que mostrar: llenan el espacio en proporción a lo que gastó cada una.
  const areas = amounts.length <= FEW && total ? amounts.map(amount => width * height * amount / total) : natural.map(area => area + spare);
  const figures = shapes(areas.length).map(({ shape, start, count }) => {
    const own = areas.slice(start, start + count);
    return { shape, own, area: sum(own), min: shape.columns(count) * MIN.w };
  });
  // Cada tramo ocupa todo el alto. En una pantalla alta apila figuras consecutivas, así el gasto sigue bajando de
  // izquierda a derecha; la mayor va sola.
  const bands = Math.max(1, Math.min(Math.floor(height / STACKED), Math.round(height / (BAND * Math.sqrt(grow)))));
  const rest = figures.slice(1), columns = Math.ceil(rest.length / bands);
  const stretches = figures.slice(0, 1).map(figure => [figure]);
  for (let column = 0, taken = 0; column < columns; column++) {
    // Las de más a la derecha, que son las menores, apilan una más.
    const size = Math.floor(rest.length / columns) + (column >= columns - rest.length % columns ? 1 : 0);
    stretches.push(rest.slice(taken, taken += size));
  }
  // Apiladas, las piezas salen altas: se ensanchan un poco para que sus nombres se lean.
  const wider = bands > 1 ? 1.2 : 1;
  let left = 0;
  const placed = stretches.flatMap(stack => {
    const w = Math.max(...stack.map(figure => figure.min * (figure.shape === tower ? 1 : wider)), sum(stack.map(figure => figure.area)) / height);
    const x = left;
    let y = 0;
    left += w;
    const heights = split(stack.map(figure => figure.area), height, STACKED);
    return stack.flatMap((figure, index) => {
      const box = { x, y, w, h: heights[index]! };
      y += box.h;
      return figure.shape.place(figure.own, box);
    });
  });
  // Si todo cabe (o casi), termina justo en el borde.
  const end = left <= width * 1.08 ? width : left;
  const rects = placed.map(rect => ({ ...rect, x: rect.x * end / left, w: rect.w * end / left }));
  return { rects, width: Math.max(width, Math.round(end)) };
}

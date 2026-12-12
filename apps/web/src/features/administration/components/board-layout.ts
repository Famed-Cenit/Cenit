import { headCount } from '../model/accounts.js';

export type Rect = { x: number; y: number; w: number; h: number };

/** Columnas de cuentas menores: límites de ancho, alto mínimo de un bloque y proporción (ancho / alto) que se busca. */
const COLUMN = { min: 136, max: 260 }, ROW = 88, SHAPE = 1.6;
/** Un bloque del treemap más angosto o bajo que esto no deja leer su cuenta: esa pasa a las columnas. */
const LEGIBLE = { w: 104, h: 72 };

/** Peor proporción (lado largo / lado corto) de una franja con estas áreas apoyada sobre un lado de largo `side`. */
const worst = (row: number[], side: number) => {
  const sum = row.reduce((total, area) => total + area, 0), max = Math.max(...row), min = Math.min(...row);
  return Math.max(side * side * max / (sum * sum), sum * sum / (side * side * min));
};

/**
 * Treemap «squarified» (Bruls, Huizing y van Wijk): reparte el rectángulo en franjas y agrega áreas a la franja mientras
 * los bloques sigan acercándose a un cuadrado. Devuelve los bloques en el mismo orden que `values`, en las unidades de
 * `box`.
 */
export function squarify(values: number[], box: Rect): Rect[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total || box.w <= 0 || box.h <= 0) return values.map(() => ({ x: box.x, y: box.y, w: 0, h: 0 }));
  const areas = values.map(value => value * box.w * box.h / total), out: Rect[] = [];
  let free = { ...box }, row: number[] = [];
  const place = () => {
    const sum = row.reduce((total, area) => total + area, 0);
    if (free.w >= free.h) {
      const width = sum / free.h;
      let y = free.y;
      for (const area of row) { out.push({ x: free.x, y, w: width, h: area / width }); y += area / width; }
      free = { x: free.x + width, y: free.y, w: free.w - width, h: free.h };
    } else {
      const height = sum / free.w;
      let x = free.x;
      for (const area of row) { out.push({ x, y: free.y, w: area / height, h: height }); x += area / height; }
      free = { x: free.x, y: free.y + height, w: free.w, h: free.h - height };
    }
    row = [];
  };
  for (let index = 0; index < areas.length;) {
    const side = Math.min(free.w, free.h), area = areas[index]!;
    if (!row.length || worst([...row, area], side) <= worst(row, side)) { row.push(area); index++; } else place();
  }
  if (row.length) place();
  return out;
}

/**
 * Reparto de las cuentas, ordenadas de mayor a menor gasto. Las mayores (hasta seis con al menos 4 % del total, o todas
 * si son ocho o menos y ninguna es muy chica) se reparten la primera parte como treemap, proporcional a su gasto; las
 * demás siguen en columnas hacia la derecha, cada vez más chicas. `width` es el ancho total: si supera el pedido, hay
 * que desplazarse, y la primera parte deja asomar la columna siguiente para que se note.
 */
export function boardLayout(amounts: number[], width: number, height: number) {
  let big = headCount(amounts);
  let layout = place(amounts, width, height, big);
  while (big > 2 && layout.rects.slice(0, big).some(rect => rect.w < LEGIBLE.w || rect.h < LEGIBLE.h)) layout = place(amounts, width, height, --big);
  return layout;
}

/**
 * Columnas de las cuentas menores. Aquí la superficie no es proporcional al gasto (las más chicas quedarían ilegibles):
 * va del bloque mínimo al máximo según la raíz de cuánto supera cada cuenta a la menor, así cada una sigue viéndose más
 * grande cuanto más se gastó. `limit` es la superficie máxima. Las columnas se arman desde la menor, para que la que
 * quede incompleta sea la primera, la de las mayores.
 */
function tail(amounts: number[], height: number, limit: number) {
  const smallest = COLUMN.min * ROW, largest = Math.max(smallest, Math.min(limit, COLUMN.max * height / 2));
  const top = amounts[0] ?? 0, low = amounts.at(-1) ?? 0;
  const areas = amounts.map(amount => smallest + (top > low ? (largest - smallest) * Math.sqrt((amount - low) / (top - low)) : 0));
  // Comienzo de cada columna, de la última a la primera.
  const starts: number[] = [];
  for (let end = areas.length; end > 0; end = starts[0]!) {
    let start = end - 1, sum = areas[start]!;
    // Se suman bloques mientras sigan más altos que lo buscado y el menor de la columna aún se lea.
    while (start > 0 && (end - start) * sum < SHAPE * height * height && height * areas[end - 1]! / (sum + areas[start - 1]!) >= ROW) sum += areas[--start]!;
    starts.unshift(start);
  }
  // Una cuenta sola a todo el alto se vería más grande que las mayores: toma compañía de la columna siguiente.
  if (starts[1] === 1 && (starts[2] ?? areas.length) - 1 >= 3) starts[1] = 2;
  return starts.map((start, index) => {
    const own = areas.slice(start, starts[index + 1] ?? areas.length), sum = own.reduce((total, area) => total + area, 0);
    return { width: Math.round(Math.min(COLUMN.max, Math.max(COLUMN.min, sum / height))), heights: own.map(area => height * area / sum) };
  });
}

/** El reparto con las `big` primeras cuentas como treemap y el resto en columnas. */
function place(amounts: number[], width: number, height: number, big: number) {
  const head = amounts.slice(0, big), rest = amounts.slice(big);
  // Ningún bloque menor debe verse más grande que el último de los mayores: se estima con el treemap a lo ancho.
  const headTotal = head.reduce((sum, amount) => sum + amount, 0);
  const limit = headTotal ? width * .6 * height * head.at(-1)! / headTotal : 0;
  const columns = tail(rest, height, limit), side = columns.reduce((sum, column) => sum + column.width, 0);
  const fits = width - side >= width * .55;
  const main = !rest.length ? width : fits ? width - side : Math.max(width - 1.6 * columns[0]!.width, width * .55);
  const rects = squarify(head, { x: 0, y: 0, w: main, h: height });
  let left = main;
  for (const column of columns) {
    let y = 0;
    for (const h of column.heights) { rects.push({ x: left, y, w: column.width, h }); y += h; }
    left += column.width;
  }
  return { rects, big, width: rest.length ? Math.max(width, Math.round(left)) : width };
}

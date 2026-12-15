const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/**
 * «8 nov – 9 dic» para las filas de una página, a partir de las fechas de todo el listado en su orden.
 * El año sólo aparece cuando la página cruza de un año a otro o no es el año en curso.
 */
export function pageRange(dates: readonly (string | undefined)[], page: number, pageSize: number, total: number, currentYear: string) {
  const first = dates[(page - 1) * pageSize], last = dates[Math.min(page * pageSize, total) - 1];
  if (!first || !last) return undefined;
  const [from, to] = first < last ? [first, last] : [last, first];
  const otherYear = from.slice(0, 4) !== to.slice(0, 4) || from.slice(0, 4) !== currentYear;
  const label = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}${otherYear ? ` ${date.slice(2, 4)}` : ''}`;
  return from === to ? label(from) : `${label(from)} – ${label(to)}`;
}

import type { ReactNode } from 'react';
import { calendarDate } from './dates.js';

export type ListGroup<Row> = { key: string; label?: ReactNode; tone?: 'due' | 'late'; rows: Row[] };
export type ListSection<Row> = { key: string; title?: string; aside?: ReactNode; groups: ListGroup<Row>[] };

const weekdays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** «Mié 09» para el riel; una fecha que no se puede leer se muestra como «—». */
export function dayLabel(value: string) {
  const date = calendarDate(value);
  return date ? `${weekdays[date.getDay()]} ${value.slice(8)}` : '—';
}
/** «09 dic», para riels que cruzan meses. */
export function shortDay(value: string) {
  const date = calendarDate(value);
  return date ? `${value.slice(8)} ${months[date.getMonth()]!.slice(0, 3).toLocaleLowerCase('es-CL')}` : '—';
}
/** «Diciembre», con el año cuando no es el actual. */
export function monthTitle(month: string, currentYear: string) {
  const name = months[Number(month.slice(5, 7)) - 1];
  if (!name) return 'Sin fecha';
  return month.slice(0, 4) === currentYear ? name : `${name} ${month.slice(0, 4)}`;
}
/** Primera letra sin tilde, para agrupar listas alfabéticas. */
export function initialLetter(name: string) {
  return name.trim().normalize('NFD').charAt(0).toLocaleUpperCase('es-CL') || '—';
}

/** Arma secciones y grupos respetando el orden en que llegan las filas: sólo junta las que vienen seguidas. */
export function groupRows<Row>(rows: Row[], section: (row: Row) => string, group: (row: Row) => string) {
  const result: ListSection<Row>[] = [];
  for (const row of rows) {
    const sectionKey = section(row), groupKey = group(row);
    let current = result.at(-1);
    if (!current || current.key.split('#')[0] !== sectionKey) result.push(current = { key: `${sectionKey}#${result.length}`, groups: [] });
    const last = current.groups.at(-1);
    if (last && last.key.split('#')[0] === groupKey) last.rows.push(row);
    else current.groups.push({ key: `${groupKey}#${current.groups.length}`, rows: [row] });
  }
  return result;
}
/** La clave original de una sección o grupo armado con `groupRows`. */
export const groupName = (key: string) => key.split('#')[0]!;

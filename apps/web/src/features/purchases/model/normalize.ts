import type { PurchaseDraft } from '@cenit/contracts/purchases';
import { areaName, companyName, isAllCaps, personName, sentenceCase } from '../../../shared/lib/text-case.js';
import { suggestDescriptionFormat } from './description-format.js';

type Record = PurchaseDraft['record'];
const keep = <T extends string | null>(value: T, format: (text: string) => string) => (value ? format(value) as T : value);

/** Valores de lista cerrada (Documento, Tipo, Nombre de unidad, Ítem) en escritura normal; lo que llega de Oracle o de la planilla va en mayúsculas. */
export function normalizeListValues(record: Record): Record {
  return { ...record, document: keep(record.document, sentenceCase), documentType: keep(record.documentType, sentenceCase),
    area: keep(record.area, areaName), item: keep(record.item, sentenceCase) };
}

/**
 * La fila se pasa a escritura normal al llegar, antes de que se vea: el texto original de Oracle sigue en la lectura de la captura
 * («Ver texto original»). Las líneas de Oracle no se tocan; la tabla las muestra ya en escritura normal.
 */
export function normalizeDraft(draft: PurchaseDraft): PurchaseDraft {
  const providers = [...new Set([draft.record.provider, ...draft.lines.map(line => line.provider)])].filter((name): name is string => !!name);
  const record = normalizeListValues(draft.record);
  // Sólo lo que llega entero en mayúsculas: una descripción que alguien ya escribió con minúsculas se deja como está.
  record.description = keep(record.description, text => isAllCaps(text) ? suggestDescriptionFormat(text, providers) : text);
  record.provider = keep(record.provider, companyName);
  const { sender, recipient } = draft.oracle;
  return { ...draft, record, oracle: { ...draft.oracle, sender: keep(sender, personName), recipient: keep(recipient, personName) } };
}

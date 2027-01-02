import type { PurchaseDraft } from '@cenit/contracts/purchases';

type Section = Record<string, string | null>;
/**
 * Junta lo que la persona escribió con lo que otra guardó mientras tanto. Lo que no tocó toma el valor guardado; lo que ambas
 * cambiaron distinto conserva lo escrito y se informa, para que se decida antes de guardar.
 */
export function mergeDraft(opened: PurchaseDraft, mine: PurchaseDraft, saved: PurchaseDraft): { draft: PurchaseDraft; conflicts: string[] } {
  const conflicts: string[] = [];
  const merge = <T>(name: 'record' | 'oracle') => Object.fromEntries(Object.entries(saved[name] as Section).map(([key, value]) => {
    const before = (opened[name] as Section)[key] ?? null, written = (mine[name] as Section)[key] ?? null;
    if (written === before || written === value) return [key, value];
    if (value !== before) conflicts.push(`/${name}/${key}`);
    return [key, written];
  })) as T;
  return { draft: { record: merge<PurchaseDraft['record']>('record'), oracle: merge<PurchaseDraft['oracle']>('oracle'), lines: saved.lines }, conflicts };
}

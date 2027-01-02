import { describe, expect, it } from 'vitest';
import { emptyDraft, type PurchaseDraft } from '@cenit/contracts/purchases';
import { mergeDraft } from './merge.js';

const draft = (record: Partial<PurchaseDraft['record']>, oracle: Partial<PurchaseDraft['oracle']> = {}): PurchaseDraft => {
  const empty = emptyDraft();
  return { ...empty, record: { ...empty.record, ...record }, oracle: { ...empty.oracle, ...oracle } };
};

describe('mergeDraft', () => {
  it('trae lo guardado por otra persona en los campos sin tocar y conserva lo escrito', () => {
    const { draft: merged, conflicts } = mergeDraft(draft({ description: 'Original', totalAmount: '100' }), draft({ description: 'Mi corrección', totalAmount: '100' }), draft({ description: 'Original', totalAmount: '250' }));
    expect(merged.record).toMatchObject({ description: 'Mi corrección', totalAmount: '250' });
    expect(conflicts).toEqual([]);
  });
  it('señala los campos que ambas cambiaron distinto sin reemplazar lo escrito', () => {
    const { draft: merged, conflicts } = mergeDraft(draft({ totalAmount: '100' }, { sender: 'A' }), draft({ totalAmount: '200' }, { sender: null }), draft({ totalAmount: '300' }, { sender: 'B' }));
    expect(merged.record.totalAmount).toBe('200');
    expect(merged.oracle.sender).toBeNull();
    expect(conflicts).toEqual(['/record/totalAmount', '/oracle/sender']);
  });
  it('no señala un campo donde ambas escribieron lo mismo y queda igual a lo guardado', () => {
    const saved = draft({ bi: '31' });
    const { draft: merged, conflicts } = mergeDraft(draft({ bi: null }), draft({ bi: '31' }), saved);
    expect(conflicts).toEqual([]);
    expect(JSON.stringify(merged)).toBe(JSON.stringify(saved));
  });
});

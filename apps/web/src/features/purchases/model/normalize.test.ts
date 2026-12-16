import { describe, expect, it } from 'vitest';
import { emptyDraft } from '@cenit/contracts/purchases';
import { normalizeDraft, restoreListValues } from './normalize.js';

describe('fila normalizada al llegar', () => {
  it('pasa a escritura normal lo que llega en mayúsculas, sin tocar siglas ni el texto ya escrito', () => {
    const draft = emptyDraft();
    Object.assign(draft.record, { document: 'SISTEMA DE COMPRAS', documentType: 'HONORARIOS', area: 'CLINICA', item: 'VIÁTICOS', provider: 'JESSICA MARIA MENDEZ MENDEZ',
      description: 'SERVICIOS PROFESIONALES BOL/533 01H HORA CATEDRA, DEPTO CLINICAS, JESSICA MENDEZ_00000000' });
    draft.oracle.sender = 'BUGUENO MALUENDA, LESLIE';
    const { record, oracle } = normalizeDraft(draft);
    expect(record).toMatchObject({ document: 'Sistema de compras', documentType: 'Honorarios', area: 'Clínica', item: 'Viáticos', provider: 'Jessica Maria Mendez Mendez',
      description: 'Servicios profesionales BOL/533 01H hora catedra, depto clinicas, Jessica Mendez_00000000' });
    expect(oracle.sender).toBe('Leslie Bugueno Maluenda');
    expect(normalizeDraft({ ...draft, record: { ...record, area: 'FAMED', description: 'Ya escrita con Cuidado' } }).record).toMatchObject({ area: 'FAMED', description: 'Ya escrita con Cuidado' });
  });

  it('al guardar vuelve a las mayúsculas de la planilla, con las áreas sin tilde, y deja lo escrito a mano', () => {
    const draft = emptyDraft();
    Object.assign(draft.record, { document: 'SISTEMA DE COMPRAS', documentType: 'COTIZACIÓN', area: 'SALUD PUBLICA', item: 'ALIMENTACIÓN' });
    expect(restoreListValues(normalizeDraft(draft).record)).toMatchObject({ document: 'SISTEMA DE COMPRAS', documentType: 'COTIZACIÓN', area: 'SALUD PUBLICA', item: 'ALIMENTACIÓN' });
    expect(restoreListValues({ ...draft.record, area: 'FAMED', item: 'Texto con Cuidado' })).toMatchObject({ area: 'FAMED', item: 'Texto con Cuidado' });
  });
});

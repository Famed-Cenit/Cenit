import { describe, expect, it } from 'vitest';
import { highlightName, highlightRut, initials, pageWindow } from './student-search.js';

const marked = (parts: ReturnType<typeof highlightName>) => parts.map(part => part.hit ? `[${part.text}]` : part.text).join('');

describe('búsqueda de estudiantes', () => {
  it('resalta sin distinguir tildes ni orden y conserva el nombre original', () => {
    expect(marked(highlightName('Camila Andrea Muñoz González', 'gonzalez cami'))).toBe('[Cami]la Andrea Muñoz [González]');
    expect(marked(highlightName('Camila Muñoz', 'munoz'))).toBe('Camila [Muñoz]');
    expect(marked(highlightName('Camila Muñoz', 'zzz'))).toBe('Camila Muñoz');
  });
  it('resalta el comienzo del RUT con o sin puntos', () => {
    expect(marked(highlightRut('20.123.456-5', '2012'))).toBe('[20.12]3.456-5');
    expect(marked(highlightRut('20.123.456-5', '20.123.456-5'))).toBe('[20.123.456-5]');
  });
  it('limita los números de página a cinco alrededor de la actual', () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(1, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(7, 10)).toEqual([5, 6, 7, 8, 9]);
    expect(pageWindow(10, 10)).toEqual([6, 7, 8, 9, 10]);
  });
  it('arma las iniciales con las dos primeras palabras', () => {
    expect(initials('camila andrea muñoz')).toBe('CA');
  });
});

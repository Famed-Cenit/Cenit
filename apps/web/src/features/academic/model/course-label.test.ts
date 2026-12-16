import { describe, expect, it } from 'vitest';
import { courseLabel, courseTitle } from './course-label.js';

describe('nombres de las asignaturas', () => {
  it('escribe completo y en texto normal lo que llega abreviado del respaldo', () => {
    expect(courseTitle('GEST.LIDERAZGO Y TALENT.HUMANO')).toBe('Gestión, liderazgo y talento humano');
    expect(courseTitle('INTERNADO ELECTIVO')).toBe('Internado electivo');
    expect(courseTitle('INGLÉS II')).toBe('Inglés II');
  });
  it('respeta el nombre que ya viene escrito y mantiene el corto de la malla', () => {
    expect(courseTitle('Ciencia de los alimentos')).toBe('Ciencia de los alimentos');
    expect(courseLabel('GEST.LIDERAZGO Y TALENT.HUMANO')).toBe('Gestión y liderazgo');
  });
});

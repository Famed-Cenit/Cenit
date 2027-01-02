import { describe, expect, it } from 'vitest';
import { courseLabel, courseTitle } from './course-label.js';

describe('nombres de las asignaturas', () => {
  it('escribe completo y en texto normal lo que llega abreviado del respaldo', () => {
    expect(courseTitle('GEST.LIDERAZGO Y TALENT.HUMANO')).toBe('Gestión, liderazgo y talento humano');
    expect(courseTitle('INTERNADO ELECTIVO')).toBe('Internado electivo');
    expect(courseTitle('INGLÉS II')).toBe('Inglés II');
  });
  it('corrige la errata del catálogo antiguo en la tarjeta y en la ficha', () => {
    expect(courseTitle('INTERNADO PROFESONAL III')).toBe('Internado profesional III');
    expect(courseLabel('INTERNADO PROFESONAL III')).toBe('Internado profesional III');
    expect(courseLabel('GEST. DEL RUBRO ALIMENTARIO II')).toBe('Gestión del rubro alim. II');
    expect(courseTitle('GEST. DEL RUBRO ALIMENTARIO II')).toBe('Gestión del rubro alimentario II');
    expect(courseLabel('FORMACIÓN GRAL GLOBALIZACIÓN 1')).toBe('Form. gral. globalización 1');
    expect(courseTitle('AN. QUÍMICO Y SENS DE ALIM I')).toBe('Análisis químico y sensorial de alimentos I');
    expect(courseTitle('CIENCIAS SOCIALES DE LA SALUD')).toBe('Ciencias sociales de la salud');
    expect(courseLabel('INTERNADO PROFESIONAL IV')).toBe('Internado profesional IV');
  });
  it('respeta el nombre que ya viene escrito y mantiene el corto de la malla', () => {
    expect(courseTitle('Ciencia de los alimentos')).toBe('Ciencia de los alimentos');
    expect(courseLabel('GEST.LIDERAZGO Y TALENT.HUMANO')).toBe('Gestión y liderazgo');
  });
});

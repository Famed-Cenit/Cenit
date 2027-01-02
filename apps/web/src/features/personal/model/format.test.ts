import { describe, expect, it } from 'vitest';
import { caretAfter, formatAmount, formatRut } from './format.js';

describe('formato mientras se escribe', () => {
  it('agrega puntos y guion al RUT, incluido K', () => {
    expect(formatRut('154829032')).toBe('15.482.903-2');
    expect(formatRut('16051938k')).toBe('16.051.938-K');
    expect(formatRut('15.482.903-2')).toBe('15.482.903-2');
    expect(formatRut('1234')).toBe('123-4');
    expect(formatRut('1')).toBe('1');
    expect(formatRut('ab')).toBe('');
    expect(formatRut('15482903211111111111')).toBe('15.482.903-2');
  });
  it('separa miles del importe y conserva hasta dos decimales', () => {
    expect(formatAmount('186000')).toBe('186.000');
    expect(formatAmount('1.234.567,891')).toBe('1.234.567,89');
    expect(formatAmount('1234,')).toBe('1.234,');
    expect(formatAmount('007')).toBe('7');
    expect(formatAmount('abc')).toBe('');
  });
  it('no convierte un punto decimal en miles: lo pasa a coma al pegar y lo deja a la vista al escribir', () => {
    expect(formatAmount('1500.50')).toBe('1.500,50');
    expect(formatAmount('1,500.50')).toBe('1.500,50');
    const type = (text: string) => [...text].reduce((value, char) => formatAmount(value + char, value), '');
    expect(type('1500.50')).toBe('1.500.50');
    expect(type('186.000')).toBe('186.000');
    expect(formatAmount('186.00', '186.000')).toBe('18.600'); // al borrar
    expect(formatAmount('1.500.5', '1.500.50')).toBe('1.500.5');
  });
  it('deja el cursor tras los mismos caracteres al corregir en el medio', () => {
    expect(caretAfter('12.345.67', '12.345.678-5')).toBe(9);
    expect(caretAfter('155', '15.586.000')).toBe(4);
    expect(caretAfter('1234', '123-4', true)).toBe(5);
  });
});

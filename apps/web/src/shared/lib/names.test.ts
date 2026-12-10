import { describe, expect, it } from 'vitest';
import { displayName } from './names.js';

describe('displayName', () => {
  it('pasa a formato de nombre lo que llega en mayúsculas, con tildes, partículas y apellidos compuestos', () => {
    expect(displayName('CAMILA DE LOS ÁNGELES MUÑOZ O\'RYAN')).toBe('Camila de los Ángeles Muñoz O\'Ryan');
    expect(displayName('DE LA FUENTE PÉREZ-COTAPOS JUAN')).toBe('De la Fuente Pérez-Cotapos Juan');
    expect(displayName('JOSÉ'.normalize('NFD'))).toBe('José'.normalize('NFD'));
  });
  it('respeta un nombre que ya venía escrito con minúsculas', () => {
    expect(displayName('Ronald McKay')).toBe('Ronald McKay');
  });
});

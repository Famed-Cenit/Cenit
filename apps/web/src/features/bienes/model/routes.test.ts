import { describe, expect, it } from 'vitest';
import { rutaBaseBienes, rutaListadoBienes, tituloDeBienes } from './routes.js';

describe('navegación de Bienes', () => {
  it.each(['/administracion', '/administracion/perfil', '/administracion/personal', '/administracion/bienes-ajenos'])('ignora la ruta ajena %s', path => {
    expect(rutaListadoBienes(path)).toBeNull();
    expect(tituloDeBienes(path)).toBeUndefined();
  });

  it.each([
    ['/', '', 'Bienes'], ['/bien-1/', '', 'Ficha del bien'], ['/entregas/entrega-1', '/entregas', 'Entrega'],
    ['/prestamos/prestamo-1', '/prestamos', 'Préstamo'], ['/responsables', '/responsables', 'Responsables'],
    ['/nuevo', null, 'Registrar bien'], ['/bien-1/editar', null, 'Editar bien'],
    ['/entregas/nueva', null, 'Nueva entrega'], ['/prestamos/nuevo', null, 'Nuevo préstamo'],
  ])('ubica %s sin confundir las fichas con los formularios', (ruta, listado, titulo) => {
    expect(rutaListadoBienes(`${rutaBaseBienes}${ruta}`)).toBe(listado === null ? null : `${rutaBaseBienes}${listado}`);
    expect(tituloDeBienes(`${rutaBaseBienes}${ruta}`)).toBe(titulo);
  });
});

import { describe, expect, it } from 'vitest';
import { areaName, capitalizeFirst, catalogName, companyName, personName, sentenceCase } from './text-case.js';

describe('nombres de persona', () => {
  it('pasa a formato de nombre lo que llega en mayúsculas, con tildes, partículas y apellidos compuestos', () => {
    expect(personName('CAMILA DE LOS ÁNGELES MUÑOZ O\'RYAN')).toBe('Camila de los Ángeles Muñoz O\'Ryan');
    expect(personName('DE LA FUENTE PÉREZ-COTAPOS JUAN')).toBe('De la Fuente Pérez-Cotapos Juan');
    expect(personName('JOSÉ'.normalize('NFD'))).toBe('José'.normalize('NFD'));
    expect(personName('WU NG')).toBe('Wu Ng');
  });
  it('pone el nombre antes del apellido cuando llega «Apellidos, Nombres»', () => {
    expect(personName('Pérez Soto, Ana')).toBe('Ana Pérez Soto');
    expect(personName('DE LA FUENTE, JUAN PABLO')).toBe('Juan Pablo de la Fuente');
  });
  it('respeta un nombre que ya venía escrito con minúsculas', () => {
    expect(personName('Ronald McKay')).toBe('Ronald McKay');
  });
});

describe('nombres de proveedor', () => {
  it('pasa las mayúsculas a nombre propio y respeta formas legales, siglas y conectores', () => {
    expect(companyName('GRÁFICA EL QUISCO SPA')).toBe('Gráfica El Quisco SpA');
    expect(companyName('MATÍAS ALEJANDRO NÚÑEZ ROJAS')).toBe('Matías Alejandro Núñez Rojas');
    expect(companyName('TURISMO ALTIPLANO LTDA')).toBe('Turismo Altiplano Ltda');
    expect(companyName('JUAN DE LA FUENTE Y CÍA S.A.')).toBe('Juan de la Fuente y Cía S.A.');
    expect(companyName('BANCO BBVA')).toBe('Banco BBVA');
    expect(companyName('DHL CHILE')).toBe('DHL Chile');
  });
  it('no cambia un nombre que ya trae minúsculas', () => {
    expect(companyName('Comercial ABC SpA')).toBe('Comercial ABC SpA');
  });
});

describe('frases', () => {
  it('suaviza sólo lo que viene entero en mayúsculas', () => {
    expect(sentenceCase('COTIZACIÓN')).toBe('Cotización');
    expect(sentenceCase('Orden de Compra')).toBe('Orden de Compra');
    expect(capitalizeFirst('diciembre de 2026')).toBe('Diciembre de 2026');
  });
  it('conserva las siglas y pone tildes a las áreas de la planilla', () => {
    expect(sentenceCase('FAMED')).toBe('FAMED');
    expect(sentenceCase('APOYO DOCENTE UCN BOL/75')).toBe('Apoyo docente UCN BOL/75');
    expect(areaName('CIENCIAS BIOMEDICAS')).toBe('Ciencias Biomédicas');
    expect(areaName('FAMED')).toBe('FAMED');
    expect(catalogName('GASTOS DE OPERACIÓN')).toBe('Gastos de operación');
    expect(catalogName('VAEA')).toBe('VAEA');
    expect(catalogName('CIMET_UCN')).toBe('CIMET_UCN');
  });
});

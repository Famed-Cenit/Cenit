import { describe, expect, it } from 'vitest';
import { LaptopIcon } from '@phosphor-icons/react/dist/csr/Laptop';
import { LockKeyIcon } from '@phosphor-icons/react/dist/csr/LockKey';
import { HeartbeatIcon } from '@phosphor-icons/react/dist/csr/Heartbeat';
import { PackageIcon } from '@phosphor-icons/react/dist/csr/Package';
import { ArmchairIcon } from '@phosphor-icons/react/dist/csr/Armchair';
import { assetCatalog, assetIcon, matchCatalog, predictCatalog, suggestAssets } from './icons.js';

describe('ícono sugerido por la descripción', () => {
  it('gana la palabra que aparece primero y, sin coincidencia, queda el ícono del tipo', () => {
    expect(assetIcon('Notebook Latitude 3440', 'equipo_computacional')).toBe(LaptopIcon);
    expect(assetIcon('Candado para notebook', 'accesorio')).toBe(LockKeyIcon);
    expect(assetIcon('Ecógrafo portátil', 'equipo')).toBe(HeartbeatIcon);
    expect(assetIcon('Algo sin nombre conocido', 'mueble')).toBe(ArmchairIcon);
    expect(assetIcon('Algo sin nombre conocido')).toBe(PackageIcon);
  });
});

describe('sugerencias para «Descripción»', () => {
  it('encuentra por el comienzo de cada palabra y por sinónimos, sin tildes', () => {
    expect(suggestAssets('micro').map(item => item.name)).toEqual(['Micrófono', 'Microscopio óptico', 'Audífonos con micrófono', 'Pipeta automática']);
    expect(suggestAssets('data show').map(item => [item.name, item.kind])).toEqual([['Proyector', 'equipo']]);
    expect(suggestAssets('silla rue')[0]?.name).toBe('Silla de ruedas');
  });
  it('no sugiere con menos de dos letras', () => {
    expect(suggestAssets('m')).toEqual([]);
    expect(suggestAssets('  ')).toEqual([]);
  });
});

describe('tipo según lo escrito, sin elegir la sugerencia', () => {
  it('reconoce el nombre al comienzo, sin tildes, y los sinónimos en la primera palabra', () => {
    expect(matchCatalog('pipeta automatica')?.kind).toBe('accesorio');
    expect(matchCatalog('pipeta')?.kind).toBe('accesorio');
    expect(matchCatalog('Pipeta aut')?.kind).toBe('accesorio');
    expect(matchCatalog('pipe')).toBeUndefined();
    expect(matchCatalog('Notebook ThinkBook 14')?.name).toBe('Notebook');
    expect(matchCatalog('Silla de ruedas plegable')?.name).toBe('Silla de ruedas');
    expect(matchCatalog('laptop Dell')?.name).toBe('Notebook');
    expect(matchCatalog('Algo sin nombre conocido')).toBeUndefined();
  });

  it('marca el tipo de cada nombre del catálogo, completo o sólo con su primera palabra', () => {
    const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const item of assetCatalog) expect(matchCatalog(item.name)?.kind, item.name).toBe(item.kind);
    // Primeras palabras que nombran bienes de tipos distintos: el tipo espera a que el texto lo aclare.
    const ambiguous = new Set(['camara', 'monitor', 'silla', 'sillon', 'escalera']);
    for (const item of assetCatalog) {
      const first = plain(item.name).split(/[^a-z0-9ñ]+/)[0]!;
      if (!ambiguous.has(first)) expect(matchCatalog(first)?.kind, `${first} → ${item.name}`).toBe(item.kind);
    }
  });

  it('adivina el bien con palabras a medio escribir y espera si lo escrito puede ser de otro tipo', () => {
    expect(predictCatalog('modelo anatomic')?.name).toBe('Modelo anatómico');
    expect(assetIcon('modelo anatomic', 'otro')).toBe(predictCatalog('Modelo anatómico')!.icon);
    expect(predictCatalog('microsc')?.kind).toBe('equipo');
    expect(predictCatalog('pipe')?.kind).toBe('accesorio');
    expect(predictCatalog('mi')).toBeUndefined();
    expect(predictCatalog('silla')?.kind).toBe('mueble');
    expect(predictCatalog('silla de r')).toBeUndefined();
    expect(predictCatalog('silla de ruedas')?.kind).toBe('equipo');
    expect(predictCatalog('cáma')).toBeUndefined();
    expect(predictCatalog('Monitor LG 24 pulgadas')?.kind).toBe('equipo_computacional');
    for (const item of assetCatalog) {
      expect(assetIcon(item.name), item.name).toBe(item.icon);
      // Mientras se escribe el nombre nunca se marca un tipo ajeno, salvo cuando lo escrito ya es otro nombre completo («silla»).
      const name = item.name.toLowerCase();
      for (let n = 3; n < name.length; n++) {
        const guess = predictCatalog(name.slice(0, n));
        if (guess && guess.kind !== item.kind) expect(guess.name.toLowerCase(), name.slice(0, n)).toBe(name.slice(0, n).trim());
      }
    }
  });
});


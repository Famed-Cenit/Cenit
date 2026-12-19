import { describe, expect, it, vi } from 'vitest';
import { isInventariable } from '../../../../../../packages/contracts/src/assets/index.js';
import { mindicadorUf } from './uf.js';

const reply = (serie: unknown[]) => new Response(JSON.stringify({ serie }), { status: 200 });

describe('UF del día', () => {
  it('consulta la fecha pedida una sola vez', async () => {
    const request = vi.fn(async () => reply([{ fecha: '2026-04-01T03:00:00.000Z', valor: 39841.72 }]));
    const lookup = mindicadorUf(request);
    expect(await lookup('2026-04-01')).toBe('39841.72');
    expect(await lookup('2026-04-01')).toBe('39841.72');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('https://mindicador.cl/api/uf/01-04-2026', expect.anything());
  });
  it('no inventa un valor si no hay dato, es de otra fecha o falla la red', async () => {
    expect(await mindicadorUf(async () => reply([]))('2027-09-01')).toBeNull();
    expect(await mindicadorUf(async () => reply([{ fecha: '2026-03-31T03:00:00.000Z', valor: 39000 }]))('2026-04-01')).toBeNull();
    expect(await mindicadorUf(async () => { throw new Error('sin red'); })('2026-04-01')).toBeNull();
    expect(await mindicadorUf(async () => new Response('', { status: 500 }))('2026-04-01')).toBeNull();
  });
});

describe('inventariable', () => {
  it('exige más de 10 UF por unidad, sin redondeos', () => {
    expect(isInventariable('415259', '41525.97')).toBe(false);
    expect(isInventariable('415260', '41525.97')).toBe(true);
    expect(isInventariable('400000', '40000.00')).toBe(false);
    expect(isInventariable('400001', '40000.00')).toBe(true);
  });
});

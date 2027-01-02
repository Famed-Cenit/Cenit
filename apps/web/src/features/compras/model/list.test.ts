import { describe, expect, it } from 'vitest';
import { exportFileName, periodRange, selectedPeriod } from './list.js';
import { pageRange } from './page-ranges.js';

describe('consulta del historial de compras', () => {
  it('convierte año/mes en fechas civiles inclusivas, con años bisiestos y cambio de año', () => {
    expect(periodRange('2024', '02')).toEqual({ dateFrom: '2024-02-01', dateTo: '2024-02-29' });
    expect(periodRange('2023', '02').dateTo).toBe('2023-02-28');
    expect(periodRange('2026', '12')).toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-31' });
    expect(periodRange('0001', '02').dateTo).toBe('0001-02-28');
    expect(periodRange('2026')).toEqual({ dateFrom: '2026-01-01', dateTo: '2026-12-31' });
    expect(periodRange('')).toEqual({ dateFrom: '', dateTo: '' });
    for (const [year, month] of [['2024', '02'], ['2026', '12'], ['2026', '']] as const) expect(selectedPeriod(periodRange(year, month))).toEqual({ year, month });
    expect(selectedPeriod({ dateFrom: '2026-10-01', dateTo: '2026-11-30' })).toEqual({ year: 'custom', month: '' });
    expect(selectedPeriod({ dateFrom: '31/12/' }).year).toBe('custom');
    expect(selectedPeriod({})).toEqual({ year: '', month: '' });
  });

  it('nombra el Excel según lo que trae', () => {
    const name = (filters: Parameters<typeof exportFileName>[0]) => exportFileName(filters, '2027-01-02').replace(/^Registro de gastos - /, '');
    expect(exportFileName(periodRange('2026'))).toBe('Registro de gastos - 2026.xlsx');
    expect(name({ ...periodRange('2026', '03'), paymentSituation: 'PENDIENTE' })).toBe('Marzo 2026 - Pendientes.xlsx');
    expect(name({ dateFrom: '2026-03-09', dateTo: '2026-03-09', projectCode: '3001' })).toBe('09-03-2026 - Proyecto 3001.xlsx');
    expect(name({ dateFrom: '2026-03-09', dateTo: '2026-04-15', unitCode: '270101', accountingCode: '420405' })).toBe('09-03-2026 al 15-04-2026 - Unidad 270101 - Cuenta 420405.xlsx');
    expect(name({})).toBe('Todos los años al 02-01-2027.xlsx');
    expect(name({ dateFrom: '2026-03-09', q: 'café: a/b "x"?' })).toBe('Desde 09-03-2026 - Búsqueda café a b x.xlsx');
    expect(exportFileName({ q: 'a'.repeat(100), projectCode: 'b'.repeat(255) })).toHaveLength(125);
  });

  it('nombra cada página por las fechas que cubre, en cualquier orden', () => {
    const dates = ['2026-12-09', '2026-11-21', '2026-11-08', '2026-11-08', '2025-12-30'];
    expect(pageRange(dates, 1, 2, 5, '2026')).toBe('21 nov – 9 dic');
    expect(pageRange(dates, 2, 2, 5, '2026')).toBe('8 nov');
    expect(pageRange(dates, 3, 2, 5, '2026')).toBe('30 dic 25');
    expect(pageRange([...dates].reverse(), 1, 5, 5, '2026')).toBe('30 dic 25 – 9 dic 26');
    expect(pageRange([], 1, 20, 157, '2026')).toBeUndefined();
  });
});

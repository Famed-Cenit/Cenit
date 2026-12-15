// UF del día desde mindicador.cl (datos del Banco Central, sin clave). Sólo se envía la fecha consultada.
export type UfLookup = (date: string) => Promise<string | null>;

export function mindicadorUf(request: typeof fetch = fetch): UfLookup {
  // La UF de una fecha ya publicada no cambia; las consultas sin resultado se vuelven a intentar.
  const known = new Map<string, string>();
  return async date => {
    const cached = known.get(date);
    if (cached) return cached;
    const [year, month, day] = date.split('-');
    try {
      const response = await request(`https://mindicador.cl/api/uf/${day}-${month}-${year}`, { signal: AbortSignal.timeout(3000) });
      if (!response.ok) return null;
      const entry = (await response.json() as { serie?: { fecha?: unknown; valor?: unknown }[] }).serie?.[0];
      if (typeof entry?.fecha !== 'string' || !entry.fecha.startsWith(date) || typeof entry.valor !== 'number' || !(entry.valor >= 1 && entry.valor < 1e8)) return null;
      const value = entry.valor.toFixed(2);
      known.set(date, value);
      return value;
    } catch { return null; }
  };
}

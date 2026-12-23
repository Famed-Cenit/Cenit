export type Segment = { text: string; hit: boolean };

// Mismo criterio que la consulta del servidor: sin tildes ni mayúsculas.
const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function segments(characters: string[], hits: Set<number>): Segment[] {
  const out: Segment[] = [];
  characters.forEach((character, index) => {
    const hit = hits.has(index), last = out.at(-1);
    if (last && last.hit === hit) last.text += character;
    else out.push({ text: character, hit });
  });
  return out;
}

/** Marca en el nombre la primera aparición de cada palabra escrita. */
export function highlightName(name: string, term: string): Segment[] {
  const characters = Array.from(name.normalize('NFC'));
  const owners: number[] = [];
  let base = '';
  characters.forEach((character, index) => {
    const reduced = plain(character);
    base += reduced;
    for (let i = 0; i < reduced.length; i++) owners.push(index);
  });
  const hits = new Set<number>();
  for (const word of plain(term).split(/\s+/).filter(Boolean)) {
    const at = base.indexOf(word);
    if (at >= 0) for (let i = at; i < at + word.length; i++) hits.add(owners[i]!);
  }
  return segments(characters, hits);
}

/** Marca el comienzo del RUT que coincide con lo escrito, con o sin puntos. */
export function highlightRut(rut: string, term: string): Segment[] {
  const characters = Array.from(rut);
  let remaining = term.replace(/[^0-9kK]/g, '').length;
  const hits = new Set<number>();
  characters.forEach((character, index) => {
    if (remaining === 0) return;
    hits.add(index);
    if (/[0-9kK]/.test(character)) remaining--;
  });
  return segments(characters, hits);
}

/** Hasta cinco números de página alrededor de la actual. */
export function pageWindow(page: number, total: number): number[] {
  const size = Math.min(total, 5), first = Math.max(1, Math.min(page - 2, total - size + 1));
  return Array.from({ length: size }, (_, index) => first + index);
}

export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('es-CL');

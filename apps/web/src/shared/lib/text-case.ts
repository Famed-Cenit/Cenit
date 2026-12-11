// El único lugar que pasa a texto normal lo que llega en mayúsculas (Argos, Oracle, Excel).
// Sólo cambia cómo se muestra, nunca la copia guardada, y respeta lo que ya trae minúsculas.
const locale = 'es-CL';
const lower = (text: string) => text.toLocaleLowerCase(locale);
const upper = (text: string) => text.toLocaleUpperCase(locale);

export const isAllCaps = (text: string) => text === upper(text);

/** Sube la primera letra y deja el resto igual: «diciembre de 2026» → «Diciembre de 2026». */
export const capitalizeFirst = (text: string) => text.replace(/^\P{L}*\p{L}/u, upper);

/** Para frases, tipos y estados: «COTIZACIÓN» → «Cotización». */
export const sentenceCase = (text: string) => isAllCaps(text) ? capitalizeFirst(lower(text)) : text;

const personParticles = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/** Para personas: «CAMILA DE LOS ÁNGELES» → «Camila de los Ángeles». */
export function personName(name: string) {
  if (!isAllCaps(name)) return name;
  return lower(name).replace(/[\p{L}\p{M}]+/gu, (word, index: number) =>
    index > 0 && personParticles.has(word) ? word : capitalizeFirst(word));
}

// Los proveedores traen formas legales y siglas que en una persona serían un apellido («NG»), por eso van aparte.
const companyForms = new Map([['spa', 'SpA'], ['spa.', 'SpA.'], ['eirl', 'EIRL'], ['eirl.', 'EIRL.'], ['ucn', 'UCN'], ['bci', 'BCI'], ['bbva', 'BBVA']]);

/** Para proveedores y empresas: «GRÁFICA EL QUISCO SPA» → «Gráfica El Quisco SpA». */
export function companyName(name: string) {
  if (!isAllCaps(name)) return name;
  let previous = '';
  return name.split(' ').map((word, index) => {
    const plain = lower(word), before = previous;
    previous = plain;
    const known = companyForms.get(plain);
    if (known) return known;
    // Siglas: letras separadas por puntos o palabras sin vocales («S.A.», «DHL»); «LTDA» es la excepción.
    if (/\p{L}\.\p{L}/u.test(word) || (!/[aeiouáéíóúü]/iu.test(word) && !/^(ltda\.?|y)$/.test(plain))) return word;
    if (index && (['de', 'del', 'y', 'e'].includes(plain) || (before === 'de' && ['la', 'las', 'los'].includes(plain)))) return plain;
    return plain.replace(/(^|[-'("/])(\p{L})/gu, (_, mark: string, letter: string) => mark + upper(letter));
  }).join(' ');
}

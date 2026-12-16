// El único lugar que pasa a texto normal lo que llega en mayúsculas (Argos, Oracle, Excel).
// Sólo cambia cómo se muestra, nunca la copia guardada, y respeta lo que ya trae minúsculas.
const locale = 'es-CL';
const lower = (text: string) => text.toLocaleLowerCase(locale);
const upper = (text: string) => text.toLocaleUpperCase(locale);

export const isAllCaps = (text: string) => text === upper(text);

/** Sube la primera letra y deja el resto igual: «diciembre de 2026» → «Diciembre de 2026». */
export const capitalizeFirst = (text: string) => text.replace(/^\P{L}*\p{L}/u, upper);

// Siglas que siguen en mayúsculas dentro de un texto que se pasa a normal.
const acronyms = new Map(['FAMED', 'UCN', 'RUT', 'SCT', 'IVA', 'BOL', 'BH', 'SpA', 'EIRL', 'DHL'].map(word => [lower(word), word]));

/** Para frases, tipos y estados: «COTIZACIÓN» → «Cotización», «SISTEMA DE COMPRAS» → «Sistema de compras». */
export const sentenceCase = (text: string) => isAllCaps(text)
  ? capitalizeFirst(lower(text).replace(/\p{L}+/gu, word => acronyms.get(word) ?? word))
  : text;

// Las áreas llegan de la planilla sin tildes y son nombres propios.
const areaNames = new Map([['CLINICA', 'Clínica'], ['CIENCIAS BIOMEDICAS', 'Ciencias Biomédicas'], ['SALUD PUBLICA', 'Salud Pública']]);
/** Nombre de unidad de la columna UNIDAD: «SALUD PUBLICA» → «Salud Pública», «FAMED» sigue igual. */
export const areaName = (area: string) => areaNames.get(area) ?? sentenceCase(area);
/** Lo contrario de sentenceCase / areaName, para guardar la copia como llega de la planilla: «Salud Pública» → «SALUD PUBLICA». */
export const storedText = upper;
export const storedAreaName = (area: string) => [...areaNames].find(([, shown]) => shown === area)?.[0] ?? upper(area);

/** Para nombres de catálogo: una palabra corta o un código en mayúsculas es una sigla («VAEA», «CIMET_UCN») y no se toca. */
export const catalogName = (name: string) => name.includes(' ') || /^\p{L}{8,}$/u.test(name) ? sentenceCase(name) : name;

const personParticles = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/** Para personas, con el nombre antes del apellido: «PÉREZ SOTO, ANA» → «Ana Pérez Soto». */
export function personName(full: string) {
  // Oracle los entrega como «Apellidos, Nombres».
  const name = full.replace(/^\s*([^,]*[^,\s])\s*,\s*([^,\s][^,]*?)\s*$/u, '$2 $1');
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

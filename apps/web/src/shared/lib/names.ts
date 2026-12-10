const particles = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/** Argos entrega los nombres en mayúsculas. Sólo cambia cómo se muestran; uno ya escrito con minúsculas se respeta. */
export function displayName(name: string) {
  if (name !== name.toLocaleUpperCase('es-CL')) return name;
  return name.toLocaleLowerCase('es-CL').replace(/[\p{L}\p{M}]+/gu, (word, index: number) =>
    index > 0 && particles.has(word) ? word : word[0]!.toLocaleUpperCase('es-CL') + word.slice(1));
}

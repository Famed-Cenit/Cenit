/** Las dos primeras iniciales de una persona, para su círculo en listas y fichas. */
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('es');

// Formatos que se aplican mientras se escribe, sin cambiar lo que valida el servidor.

/** RUT con puntos y guion: «154829032» → «15.482.903-2». El último carácter es el dígito verificador. */
export function formatRut(input: string) {
  const clean = input.replace(/[^0-9kK]/g, '').toUpperCase().slice(0, 9);
  if (clean.length <= 1) return clean;
  const body = clean.slice(0, -1).replace(/K/g, ''), dv = clean.slice(-1);
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;
}

/**
 * Importe con puntos de miles y coma decimal (hasta dos decimales): «186000» → «186.000» y «1500.50» → «1.500,50».
 * Un punto recién escrito («1.500.5») se deja a la vista: aún no se sabe si separa miles o decimales, y la validación lo explica.
 */
export function formatAmount(input: string, previous = '') {
  const unfinished = (text: string) => /^\d{1,3}(\.\d{3})*\.\d{0,2}$/.test(text);
  if (unfinished(input) && (input.length > previous.length || unfinished(previous))) return input;
  if (/^(\d{4,}|\d{1,3}(,\d{3})+)\.\d{1,2}$/.test(input)) input = input.replace(/,/g, '').replace('.', ',');
  const [integer = '', ...rest] = input.replace(/[^\d,]/g, '').split(',');
  const digits = integer.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rest.length ? `${digits},${rest.join('').slice(0, 2)}` : digits;
}

/** Aplica un formato al escribir y deja el cursor tras los mismos caracteres, aunque cambien los puntos y el guion. */
export function formatField(field: HTMLInputElement, format: (value: string, previous: string) => string, previous: string) {
  const typed = field.value, at = field.selectionStart ?? typed.length, text = format(typed, previous);
  if (text === typed) return text;
  const caret = caretAfter(typed.slice(0, at), text, at === typed.length);
  field.value = text;
  field.setSelectionRange(caret, caret);
  return text;
}
export function caretAfter(before: string, text: string, atEnd = false) {
  if (atEnd) return text.length;
  let written = before.replace(/[^\dkK,]/g, '').length, caret = 0;
  while (written > 0 && caret < text.length) if (/[\dkK,]/.test(text[caret++]!)) written--;
  return caret;
}

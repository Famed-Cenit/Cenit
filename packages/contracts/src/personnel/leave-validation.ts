/** Dígito verificador del RUT (módulo 11). Acepta puntos y guion opcionales. */
export function validLeaveRut(value: string) {
  const match = /^(\d{1,2}(?:\.?\d{3}){2})-?([\dkK])$/.exec(value.trim());
  if (!match) return false;
  const digits = match[1]!.replace(/\./g, '');
  let sum = 0, factor = 2;
  for (let i = digits.length - 1; i >= 0; i--) { sum += Number(digits[i]) * factor; factor = factor === 7 ? 2 : factor + 1; }
  const rest = 11 - (sum % 11), expected = rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);
  return match[2]!.toUpperCase() === expected;
}

export const validLeaveDays = (value: string) => /^(\d+([.,]\d)?|\d*\s?(½|1\/2))$/.test(value.trim());
export const validLeaveHours = (value: string) => /^\d{1,2}$/.test(value.trim());
export const validLeaveMinutes = (value: string) => validLeaveHours(value) && Number(value) <= 59;
export const validLeaveTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

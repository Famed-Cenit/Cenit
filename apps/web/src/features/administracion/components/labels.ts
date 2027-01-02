export { purchasesLabel } from '../../compras/model/fields.js';
const monthName = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' });
export const monthLabel = (month: string) => monthName.format(new Date(`${month}-01T12:00:00Z`));

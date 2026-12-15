const monthName = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' });
export const monthLabel = (month: string) => monthName.format(new Date(`${month}-01T12:00:00Z`));
export const purchasesLabel = (count: number) => `${count} ${count === 1 ? 'compra' : 'compras'}`;

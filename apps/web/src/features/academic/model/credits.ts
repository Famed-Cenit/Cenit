import type { AcademicCourse } from '@cenit/contracts/academic';

const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

export const creditsText = (course: AcademicCourse, unit = 'SCT') => course.credits === null ? 'Créditos no informados' : `${number.format(course.credits)} ${unit}`;

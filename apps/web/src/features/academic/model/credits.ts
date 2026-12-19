import type { AcademicCourse } from '@cenit/contracts/academic';

const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });

export const creditsText = (course: AcademicCourse, unit = 'SCT', missing = 'Créditos no informados') =>
  course.credits === null ? missing : `${number.format(course.credits)} ${unit}`;

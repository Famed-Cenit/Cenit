import type { Attempt, ProgressResponse, AcademicCourse } from '@cenit/contracts/academic';

export function formatAcademicGrade(value: string | null): string | null {
  if (value === null) return null;
  const match = /^([1-7])(?:\.([0-9]+))?$/.exec(value);
  if (!match) throw new Error('Nota fuera del formato numérico permitido.');
  const fraction = match[2] ?? '';
  // Hide trailing zeros, never round an unconfirmed second significant decimal.
  if (/[1-9]/.test(fraction.slice(1)) || (match[1] === '7' && /[1-9]/.test(fraction))) throw new Error('Nota fuera de rango o con más de un decimal.');
  return match[1]! + (fraction[0] && fraction[0] !== '0' ? `,${fraction[0]}` : '');
}

export function courseProgress(code: string, attempts: Attempt[]): ProgressResponse['data']['courses'][number] {
  const ordered = [...attempts].sort((a, b) => a.attemptNumber - b.attemptNumber);
  const last = ordered.at(-1);
  // Demo fixtures end at approval; this is presentation of stored attempts, not a rule of eligibility.
  const approved = ordered.filter(a => a.status === 'passed').at(-1);
  return { code, status: last?.status ?? 'notTaken', attemptCount: ordered.length, passingGrade: approved?.grade ?? null, attempts: ordered };
}
export function buildProgress(courses: Pick<AcademicCourse, 'code'>[], attempts: { code: string; attempt: Attempt }[]) {
  const byCode = new Map<string, Attempt[]>();
  for (const { code, attempt } of attempts) {
    const rows = byCode.get(code) ?? []; rows.push(attempt); byCode.set(code, rows);
  }
  return courses.map(course => courseProgress(course.code, byCode.get(course.code) ?? []));
}

// Agrupa los intentos inequívocos del código de origen, también si ya ocupa un bloque electivo.
export function otherCourseProgress(rows: { source_course: string; period: string; source_status: string; grade: string | null }[]) {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.source_course) ?? []; group.push(row); groups.set(row.source_course, group);
  }
  return [...groups].flatMap(([code, records]) => {
    const periods = new Map<string, typeof records>();
    for (const record of records) { const period = periods.get(record.period) ?? []; period.push(record); periods.set(record.period, period); }
    const attempts: Attempt[] = [];
    for (const [, samePeriod] of [...periods].sort(([a], [b]) => a.localeCompare(b))) {
      const statuses = new Set(samePeriod.map(row => `${row.source_status}:${row.grade}`));
      if (statuses.size !== 1) return [];
      const row = samePeriod[0]!;
      const grade = formatAcademicGrade(row.grade);
      const attemptNumber = attempts.length + 1;
      if (row.source_status === 'INSCRITO' && grade === null) attempts.push({ attemptNumber, status: 'inProgress', grade: null });
      else if (row.source_status === 'APROBADO' && grade && Number(grade.replace(',', '.')) >= 4) attempts.push({ attemptNumber, status: 'passed', grade });
      else if (row.source_status === 'REPROBADO' && grade && Number(grade.replace(',', '.')) < 4) attempts.push({ attemptNumber, status: 'failed', grade });
      else return [];
    }
    return attempts.filter(a => a.status === 'inProgress').length > 1 ? [] : [courseProgress(code, attempts)];
  });
}
export function normalizeRutSearch(value: string): string {
  return value.replaceAll('.', '').toUpperCase();
}

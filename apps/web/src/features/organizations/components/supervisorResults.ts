// The result-students contract already returns one row per targeted student.
// This display guard keeps the supervisor screen honest if overlapping
// assignments ever produce duplicate rows again: one row per student, with
// the last (latest) row's grade and attempt count.
export function dedupeResultRows<T extends { studentId: string }>(rows: T[]): T[] {
  const byStudent = new Map<string, T>();
  for (const row of rows) {
    byStudent.set(row.studentId, row);
  }
  return Array.from(byStudent.values());
}

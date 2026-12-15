// Print request URL. Without a pinned version the server serves the
// published version; with one it serves that exact version, so switching
// between the student sheet and the answer key inside the print view
// always shows the same version the teacher is looking at, even if the
// assessment was republished in between. Distribution printing (default)
// serves published versions only; preview is the separate staff draft
// preview and is always explicit in the request.
export type PrintMode = 'distribution' | 'preview';

export function printDocumentUrl(
  assessmentId: string,
  variant: 'student' | 'answer-key',
  pinnedVersion: number | null,
  mode: PrintMode = 'distribution',
): string {
  const params = new URLSearchParams({ variant });
  if (pinnedVersion != null) params.set('version', String(pinnedVersion));
  if (mode === 'preview') params.set('mode', 'preview');
  return `/api/v1/assessments/${assessmentId}/print?${params.toString()}`;
}

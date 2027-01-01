/**
 * Parent-link payload rule: linkedStudentIds is sent only for the parent
 * role and only when it actually changed. Sending [] revokes every link
 * server-side, so an unchanged list must never be resent, and clearing a
 * non-empty list requires explicit confirmation by the caller.
 */
export function parentLinkPatch(
  role: string,
  original: readonly string[] | undefined,
  next: readonly string[],
): { linkedStudentIds: string[] } | Record<string, never> {
  if (role !== 'parent') return {};
  const before = [...(original ?? [])].sort();
  const after = [...next].sort();
  if (before.length === after.length && before.every((id, i) => id === after[i])) return {};
  return { linkedStudentIds: [...next] };
}

export function clearsParentLinks(
  original: readonly string[] | undefined,
  next: readonly string[],
): boolean {
  return (original?.length ?? 0) > 0 && next.length === 0;
}

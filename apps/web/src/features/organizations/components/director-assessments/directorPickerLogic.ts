export type DirectorBankSurface = 'tests' | 'training' | 'mocks';
export type DirectorDifficulty = 'all' | 'easy' | 'medium' | 'hard';
export type DirectorPickerFilter = { collectionId: string; skillIds: string[]; difficulty: DirectorDifficulty };
export const EMPTY_DIRECTOR_FILTER: DirectorPickerFilter = { collectionId: '', skillIds: [], difficulty: 'all' };

export function directorBankSurface(kind: 'normal' | 'practice' | 'mock'): DirectorBankSurface {
  return kind === 'mock' ? 'mocks' : kind === 'practice' ? 'training' : 'tests';
}

export function directorFilterKey(pathId: string, subjectId: string, sectionId: string, surface: DirectorBankSurface): string {
  return JSON.stringify([pathId, subjectId, sectionId, surface]);
}

export function usesAdvancedPicker(enabled: boolean, filter: DirectorPickerFilter): boolean {
  return enabled && Boolean(filter.collectionId || filter.skillIds.length || filter.difficulty !== 'all');
}

export function toggleDirectorSkill(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter(value => value !== id) : ids.length < 20 ? [...ids, id] : [...ids];
}

/** Add only visible eligible IDs, preserving prior explicitly selected questions. */
export function addDirectorPageQuestions(previous: string[], visible: readonly string[], elsewhere: readonly string[], count: number, cap: number): string[] {
  const next = new Set(previous);
  const forbidden = new Set(elsewhere);
  let added = 0;
  for (const id of visible) {
    if (added >= count || next.size >= cap) break;
    if (next.has(id) || forbidden.has(id)) continue;
    next.add(id);
    added += 1;
  }
  return [...next];
}

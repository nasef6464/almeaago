export type PathCardFlag = 'showSubjectCards' | 'showMockExamCard' | 'showPackageCard';
export type PathCardVisibilitySource = Partial<Record<PathCardFlag, unknown>> & {
  settings?: Partial<Record<PathCardFlag, unknown>> | null;
};

// Top-level settings are canonical; old nested settings remain a fallback.
export function pathCardVisible(path: PathCardVisibilitySource | undefined, key: PathCardFlag): boolean {
  const direct = path?.[key];
  return typeof direct === 'boolean' ? direct : path?.settings?.[key] !== false;
}

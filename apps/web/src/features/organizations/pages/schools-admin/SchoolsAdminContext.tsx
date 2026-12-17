import { createContext, useContext, type PropsWithChildren } from 'react';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolContractActions } from './useSchoolContractActions';
import type { SchoolImportActions } from './useSchoolImportActions';
import type { SchoolAccessCodeActions } from './useSchoolAccessCodeActions';
import type { SchoolDirectorActions } from './useSchoolDirectorActions';
import type { SchoolLifecycleActions } from './useSchoolLifecycleActions';
import type { SchoolRosterActions } from './useSchoolRosterActions';

export type SchoolsAdminModel = SchoolsDirectoryState &
  SchoolWorkspaceState &
  SchoolContractActions &
  SchoolImportActions &
  SchoolAccessCodeActions &
  SchoolDirectorActions &
  SchoolLifecycleActions &
  SchoolRosterActions;

const SchoolsAdminContext = createContext<SchoolsAdminModel | null>(null);

export function SchoolsAdminProvider({ model, children }: PropsWithChildren<{ model: SchoolsAdminModel }>) {
  return <SchoolsAdminContext.Provider value={model}>{children}</SchoolsAdminContext.Provider>;
}

export function useSchoolsAdmin() {
  const model = useContext(SchoolsAdminContext);
  if (!model) throw new Error('useSchoolsAdmin must be used inside SchoolsAdminProvider');
  return model;
}

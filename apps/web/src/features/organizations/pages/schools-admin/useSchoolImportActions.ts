import { useEffect, useRef } from 'react';
import { useAuth } from '../../../auth/state/AuthProvider';
import { useDirectorNoorImport } from '../../hooks/useDirectorNoorImport';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';

export type SchoolImportActions = ReturnType<typeof useSchoolImportActions>;

// Share the director's fail-closed row import with the platform administrator.
// Keep credentials and retry state scoped to the selected school.
export function useSchoolImportActions(workspace: SchoolWorkspaceState) {
  const { selectedSchool, activeSchoolIdRef, loadSchoolWorkspace } = workspace;
  const { getCsrfToken, user } = useAuth();
  const schoolId = selectedSchool?.id;
  const importSchoolId = useRef(schoolId);
  const flow = useDirectorNoorImport({
    schoolId, schoolName: selectedSchool?.code,
    canAddStudents: Boolean(user?.roles?.includes('admin')), activeSchoolIdRef,
    getCsrfToken, mode: 'admin',
    onImported: () => { if (selectedSchool && activeSchoolIdRef.current === selectedSchool.id) void loadSchoolWorkspace(selectedSchool); },
  });
  const { clearDirectorImport } = flow;
  const current = importSchoolId.current === schoolId;
  useEffect(() => {
    if (importSchoolId.current !== schoolId) {
      importSchoolId.current = schoolId;
      clearDirectorImport();
    }
  }, [schoolId, clearDirectorImport]);
  return {
    importRows: current ? flow.importRows : [],
    importSummary: current ? flow.importSummary : null,
    isImporting: current && flow.isImporting,
    importCredentials: current ? flow.importCredentials : [],
    importFailures: current ? flow.importFailures : [],
    importError: current ? flow.importError : null,
    importPreviewStats: current ? flow.importPreviewStats : { classNames: [], rowsWithoutPassword: 0, duplicateEmails: [], existingEmails: [] },
    handleImportFile: flow.handleDirectorImportFile,
    handleStartImport: flow.handleDirectorStartImport,
    downloadTemplate: flow.downloadDirectorTemplate,
    downloadCredentials: flow.downloadDirectorCredentials,
    credentialAckStatus: current ? flow.credentialAckStatus : 'idle' as const,
    pendingCredentialCount: current ? flow.pendingCredentialCount : 0,
    confirmCredentialsSaved: flow.confirmCredentialsSaved,
    clearImport: flow.resetDirectorImport,
  };
}

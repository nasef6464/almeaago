import React from 'react';
import { authClient } from '../../../auth/api/auth-client';
import { organizationsClient } from '../../api/organizations-client';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolDirectorActions = ReturnType<typeof useSchoolDirectorActions>;

export function useSchoolDirectorActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setNotice'>) {
  const { selectedSchool, directorsList, setDirectorsList, setIsAssignDirectorOpen, setCandidateDirectors, selectedDirectorUserId, setSelectedDirectorUserId, setDirectorAssigning, setDirectorAssignNotice, setDirectorAssignError } = workspace;
  const { setNotice } = directory;
  const { getCsrfToken } = useAuth();

  const openAssignDirectorModal = async () => {
      setDirectorAssignNotice(null);
      setDirectorAssignError(null);
      setSelectedDirectorUserId(directorsList[0]?.membership?.userId || '');
      setIsAssignDirectorOpen(true);
      try {
        const res = await authClient.adminListUsers({ role: 'school_admin', limit: 100 });
        if (res && res.users) {
          setCandidateDirectors(res.users);
        }
      } catch {
        // ignore
      }
    };

  const handleAssignDirector = async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (!selectedSchool) return;
      const userId = selectedDirectorUserId.trim();
      if (!userId) {
        setDirectorAssignError('يرجى اختيار أو إدخال المعرف الخاص بمدير المدرسة.');
        return;
      }

      try {
        setDirectorAssigning(true);
        setDirectorAssignError(null);
        setDirectorAssignNotice(null);
        const csrf = await getCsrfToken();
        await organizationsClient.upsertDirector(selectedSchool.id, userId, { status: 'active' }, csrf);
        setDirectorAssignNotice('✅ تم تعيين مدير المدرسة بنجاح وتفعيل صلاحياته الإدارية.');
        setNotice(`تم تعيين مدير المدرسة بنجاح لمدرسة «${selectedSchool.name}».`);

        const updated = await organizationsClient.directors(selectedSchool.id);
        if (updated && updated.directors) {
          setDirectorsList(updated.directors);
        }
        setTimeout(() => {
          setIsAssignDirectorOpen(false);
        }, 1200);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تعيين مدير المدرسة';
        setDirectorAssignError(msg);
      } finally {
        setDirectorAssigning(false);
      }
    };

  return {
    openAssignDirectorModal,
    handleAssignDirector,
  };
}

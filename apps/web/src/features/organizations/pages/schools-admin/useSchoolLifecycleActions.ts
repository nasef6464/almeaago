import { organizationsClient, type SchoolSummary } from '../../api/organizations-client';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolLifecycleActions = ReturnType<typeof useSchoolLifecycleActions>;

export function useSchoolLifecycleActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setError' | 'setNotice' | 'loadSchools'>) {
  const { selectedSchool, setSelectedSchool, setIsRenameOpen, renameValue, setIsDeleteConfirmOpen, setDeletePending, loadSchoolWorkspace } = workspace;
  const { setError, setNotice, loadSchools } = directory;
  const { getCsrfToken } = useAuth();

  async function openCreatedSchool(school: SchoolSummary) {
      setNotice(`تم إنشاء المدرسة «${school.name}» بنجاح.`);
      await loadSchools();
      await loadSchoolWorkspace(school);
    }

  const handleRenameSchool = async () => {
      if (!selectedSchool || !renameValue.trim()) return;
      try {
        setError(null);
        const csrf = await getCsrfToken();
        const res = await organizationsClient.updateSchool(
          selectedSchool.id,
          { name: renameValue.trim() },
          csrf,
        );
        setNotice(`تم تعديل اسم المدرسة إلى «${renameValue.trim()}».`);
        setIsRenameOpen(false);
        if (res && res.school) {
          setSelectedSchool(res.school);
        }
        await loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تعديل اسم المدرسة';
        setError(msg);
      }
    };

  const handleDeleteSchool = async () => {
      if (!selectedSchool) return;
      try {
        setDeletePending(true);
        setError(null);
        const csrf = await getCsrfToken();
        const result=await organizationsClient.archiveSchool(selectedSchool.id, csrf);
        if(result.school.id!==selectedSchool.id||result.school.status!=="archived")throw new Error("تعذّر تأكيد أرشفة المدرسة.");
        setNotice(`تمت أرشفة المدرسة «${selectedSchool.name}» بنجاح.`);
        setIsDeleteConfirmOpen(false);
        setSelectedSchool(null);
        await loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر أرشفة المدرسة';
        setError(msg);
      } finally {
        setDeletePending(false);
      }
    };

  return {
    openCreatedSchool,
    handleRenameSchool,
    handleDeleteSchool,
  };
}

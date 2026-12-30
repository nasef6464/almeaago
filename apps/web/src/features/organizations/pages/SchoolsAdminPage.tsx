import { useAuth } from '../../auth/state/AuthProvider';
import { useSchoolsDirectory } from './schools-admin/useSchoolsDirectory';
import { useSchoolWorkspaceState } from './schools-admin/useSchoolWorkspaceState';
import { useSchoolContractActions } from './schools-admin/useSchoolContractActions';
import { useSchoolImportActions } from './schools-admin/useSchoolImportActions';
import { useSchoolAccessCodeActions } from './schools-admin/useSchoolAccessCodeActions';
import { useSchoolDirectorActions } from './schools-admin/useSchoolDirectorActions';
import { useSchoolLifecycleActions } from './schools-admin/useSchoolLifecycleActions';
import { useSchoolRosterActions } from './schools-admin/useSchoolRosterActions';
import { SchoolsAdminProvider } from './schools-admin/SchoolsAdminContext';
import { SchoolsAdminFeedback } from './schools-admin/SchoolsAdminFeedback';
import { SchoolsPortfolio } from './schools-admin/SchoolsPortfolio';
import { SchoolWorkspace } from './schools-admin/SchoolWorkspace';
import { SchoolsAdminModals } from './schools-admin/SchoolsAdminModals';

export { ALL_CONTRACT_PATHS } from './schools-admin/schoolsAdminUtils';

export function SchoolsAdminPage() {
  const {user}=useAuth();
  return <SchoolsAdminWorkspace key={user?.id??'anonymous'} />;
}

function SchoolsAdminWorkspace() {
  const directory = useSchoolsDirectory();
  const workspace = useSchoolWorkspaceState({ setError: directory.setError });
  const contract = useSchoolContractActions(workspace);
  const importFlow = useSchoolImportActions(workspace);
  const accessCodes = useSchoolAccessCodeActions(workspace, directory);
  const directorActions = useSchoolDirectorActions(workspace, directory);
  const lifecycleActions = useSchoolLifecycleActions(workspace, directory);
  const rosterActions = useSchoolRosterActions(workspace, directory);

  const model = {
    ...directory,
    ...workspace,
    ...contract,
    ...importFlow,
    ...accessCodes,
    ...directorActions,
    ...lifecycleActions,
    ...rosterActions,
  };

  return (
    <SchoolsAdminProvider model={model}>
      <div dir="rtl" className="space-y-6">
        <SchoolsAdminFeedback />
        {!workspace.selectedSchool ? <SchoolsPortfolio /> : <SchoolWorkspace />}
        <SchoolsAdminModals />
      </div>
    </SchoolsAdminProvider>
  );
}

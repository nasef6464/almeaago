import { useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { SchoolAssessmentResultsDialog, type SchoolResultTarget } from './supervisor-tests/SchoolAssessmentResultsDialog';
import { SupervisorTestsProvider } from './supervisor-tests/SupervisorTestsContext';
import type { SupervisorTestsManagerProps, SupervisorTestsScope } from './supervisor-tests/supervisorTestsTypes';
import { useSupervisorUiState } from './supervisor-tests/useSupervisorUiState';
import { useSupervisorComposeState } from './supervisor-tests/useSupervisorComposeState';
import { useSupervisorTestsDataState } from './supervisor-tests/useSupervisorTestsDataState';
import { useSupervisorPreviewState } from './supervisor-tests/useSupervisorPreviewState';
import { useSupervisorAssignmentState } from './supervisor-tests/useSupervisorAssignmentState';
import { useSupervisorWorkflowState } from './supervisor-tests/useSupervisorWorkflowState';
import { SupervisorTestsHeader } from './supervisor-tests/SupervisorTestsHeader';
import { SupervisorTestsNotices } from './supervisor-tests/SupervisorTestsNotices';
import { SupervisorTestsSummary } from './supervisor-tests/SupervisorTestsSummary';
import { SupervisorTestsFilters } from './supervisor-tests/SupervisorTestsFilters';
import { SupervisorTestsResults } from './supervisor-tests/SupervisorTestsResults';
import { SupervisorTestsModals } from './supervisor-tests/SupervisorTestsModals';

export type { AssessmentItem } from './supervisor-tests/supervisorTestsTypes';

const EMPTY_TEACHER_ASSIGNMENTS: NonNullable<SupervisorTestsManagerProps['teacherAssignments']> = [];

export function SupervisorTestsManager(props: SupervisorTestsManagerProps) {
  const { user } = useAuth();
  if (!user?.id) return null;
  // A manager's draft, picker and async mutation belong to one actor and scope.
  return <ScopedSupervisorTestsManager key={JSON.stringify([user.id, props.schoolId || '', props.roleMode || 'supervisor'])} {...props} />;
}

function ScopedSupervisorTestsManager({
  schoolId,
  composeIntent,
  supportGroup, onClearSupportGroup,
  classes = [],
  students = [],
  onAssignToStudent,
  roleMode = 'supervisor',
  teacherAssignments = EMPTY_TEACHER_ASSIGNMENTS,
}: SupervisorTestsManagerProps) {
  const ui = useSupervisorUiState();
  const [resultTarget, setResultTarget] = useState<(SchoolResultTarget & { schoolId: string })>();
  const openResultReport = (target: SchoolResultTarget) => schoolId && setResultTarget({...target, schoolId});
  const scope: SupervisorTestsScope = {
    schoolId,
    composeIntent, supportGroup, onClearSupportGroup,
    classes,
    students,
    onAssignToStudent,
    roleMode,
    teacherAssignments,
    schoolListReadOnly: roleMode === 'teacher',
    directSchoolDraft: Boolean(schoolId) && (roleMode === 'teacher' || roleMode === 'supervisor'),
  };
  const compose = useSupervisorComposeState(scope, ui);
  const data = useSupervisorTestsDataState(scope, ui, compose);
  const preview = useSupervisorPreviewState(scope, ui);
  const assignment = useSupervisorAssignmentState(scope, ui);
  const workflow = useSupervisorWorkflowState(scope, ui);

  const model = { ...ui, ...scope, ...compose, ...data, ...preview, ...assignment, ...workflow, openResultReport };

  return (
    <SupervisorTestsProvider model={model}>
      <div className="space-y-6 animate-fade-in" data-testid="supervisor-tests-manager">
        <SupervisorTestsHeader />
        <SupervisorTestsNotices />
        <SupervisorTestsSummary />
        <SupervisorTestsFilters />
        <SupervisorTestsResults />
        <SupervisorTestsModals />
        {schoolId && resultTarget?.schoolId === schoolId && <SchoolAssessmentResultsDialog key={schoolId + resultTarget.id} schoolId={schoolId} assessment={resultTarget} onClose={() => setResultTarget(undefined)} />}
      </div>
    </SupervisorTestsProvider>
  );
}

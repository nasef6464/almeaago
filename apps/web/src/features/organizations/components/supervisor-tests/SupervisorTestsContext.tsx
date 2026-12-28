import type { SchoolResultTarget } from './SchoolAssessmentResultsDialog';
import { createContext, useContext, type PropsWithChildren } from 'react';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { SupervisorComposeState } from './useSupervisorComposeState';
import type { SupervisorTestsDataState } from './useSupervisorTestsDataState';
import type { SupervisorPreviewState } from './useSupervisorPreviewState';
import type { SupervisorAssignmentState } from './useSupervisorAssignmentState';
import type { SupervisorWorkflowState } from './useSupervisorWorkflowState';
import type { SupervisorTestsScope } from './supervisorTestsTypes';

export type SupervisorTestsModel = SupervisorUiState &
  SupervisorComposeState &
  SupervisorTestsDataState &
  SupervisorPreviewState &
  SupervisorAssignmentState &
  SupervisorWorkflowState &
  SupervisorTestsScope & { openResultReport: (target: SchoolResultTarget) => void };

const SupervisorTestsContext = createContext<SupervisorTestsModel | null>(null);

export function SupervisorTestsProvider({ model, children }: PropsWithChildren<{ model: SupervisorTestsModel }>) {
  return <SupervisorTestsContext.Provider value={model}>{children}</SupervisorTestsContext.Provider>;
}

export function useSupervisorTestsModel() {
  const model = useContext(SupervisorTestsContext);
  if (!model) throw new Error('useSupervisorTestsModel must be used inside SupervisorTestsProvider');
  return model;
}

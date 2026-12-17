import { createContext, useContext, type PropsWithChildren } from 'react';
import type { useAuth } from '../../../auth/state/AuthProvider';
import type { TrainerUiState } from './useTrainerUi';
import type { TrainerScopeState } from './useTrainerScopeState';
import type { TrainerOverviewState } from './useTrainerOverviewState';
import type { TrainerCoursesState } from './useTrainerCoursesState';
import type { TrainerLiveSessionsState } from './useTrainerLiveSessionsState';
import type { TrainerQuizzesState } from './useTrainerQuizzesState';
import type { TrainerQuestionsState } from './useTrainerQuestionsState';
import type { TrainerQaState } from './useTrainerQaState';

export type TrainerDashboardModel = TrainerUiState &
  TrainerScopeState &
  TrainerOverviewState &
  TrainerCoursesState &
  TrainerLiveSessionsState &
  TrainerQuizzesState &
  TrainerQuestionsState &
  TrainerQaState & { user: ReturnType<typeof useAuth>['user'] };

const TrainerDashboardContext = createContext<TrainerDashboardModel | null>(null);

export function TrainerDashboardProvider({ model, children }: PropsWithChildren<{ model: TrainerDashboardModel }>) {
  return <TrainerDashboardContext.Provider value={model}>{children}</TrainerDashboardContext.Provider>;
}

export function useTrainerDashboard() {
  const model = useContext(TrainerDashboardContext);
  if (!model) throw new Error('useTrainerDashboard must be used inside TrainerDashboardProvider');
  return model;
}

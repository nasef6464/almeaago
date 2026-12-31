import { useEffect } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import { TrainerDashboardProvider } from './platform-trainer/TrainerDashboardContext';
import { useTrainerUi } from './platform-trainer/useTrainerUi';
import { useTrainerScopeState } from './platform-trainer/useTrainerScopeState';
import { useTrainerOverviewState } from './platform-trainer/useTrainerOverviewState';
import { useTrainerCoursesState } from './platform-trainer/useTrainerCoursesState';
import { useTrainerLiveSessionsState } from './platform-trainer/useTrainerLiveSessionsState';
import { useTrainerQuizzesState } from './platform-trainer/useTrainerQuizzesState';
import { useTrainerQuestionsState } from './platform-trainer/useTrainerQuestionsState';
import { useTrainerQaState } from './platform-trainer/useTrainerQaState';
import { TrainerHeroHeader } from './platform-trainer/TrainerHeroHeader';
import { TrainerWorkspace } from './platform-trainer/TrainerWorkspace';
import { TrainerDashboardModals } from './platform-trainer/TrainerDashboardModals';

export function PlatformTrainerDashboardPage() {
  const { user } = useAuth();
  return <TrainerDashboard key={user?.id} />;
}

function TrainerDashboard() {
  const { user } = useAuth();
  const ui = useTrainerUi();
  const scope = useTrainerScopeState();
  const overview = useTrainerOverviewState();
  const courses = useTrainerCoursesState(scope, ui, overview);
  const live = useTrainerLiveSessionsState(scope, ui);
  const quizzes = useTrainerQuizzesState(scope, ui);
  const questions = useTrainerQuestionsState(scope, ui);
  const qa = useTrainerQaState(ui);

  useEffect(() => {
    if (!user?.id) return;
    const ctrl = new AbortController();
    contentClient
      .getTrainerScope('me', ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) scope.setTrainerScope(res.scope);
      })
      .catch(() => {});
    contentClient
      .taxonomyFull(ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) scope.setTaxonomy(res);
      })
      .catch(() => {});
    overview.loadOverview(ctrl.signal);
    questions.loadQuestions(ctrl.signal);
    qa.loadQa(ctrl.signal);
    return () => ctrl.abort();
  }, [user?.id]);

  const model = { ...ui, ...scope, ...overview, ...courses, ...live, ...quizzes, ...questions, ...qa, user };

  return (
    <TrainerDashboardProvider model={model}>
      <div className="min-h-screen bg-slate-50/60 pb-20" dir="rtl">
        <TrainerHeroHeader />
        <TrainerWorkspace />
        <TrainerDashboardModals />
      </div>
    </TrainerDashboardProvider>
  );
}

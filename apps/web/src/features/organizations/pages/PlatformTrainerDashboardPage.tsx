import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { hasPersona } from '../../auth/utils/role-guard';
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

type ScopeStatus = 'loading' | 'ready' | 'empty' | 'error';

export function PlatformTrainerDashboardPage() {
  const { user } = useAuth();
  const ui = useTrainerUi();
  const scope = useTrainerScopeState();
  const overview = useTrainerOverviewState();
  const courses = useTrainerCoursesState(scope, ui, overview);
  const live = useTrainerLiveSessionsState(scope, ui);
  const quizzes = useTrainerQuizzesState(scope, ui);
  const questions = useTrainerQuestionsState(scope, ui);
  const qa = useTrainerQaState(ui);
  // The route guard admits teacher/admin; the trainer scope itself is
  // server state, so its failure or emptiness is shown explicitly here
  // instead of rendering a silently empty dashboard.
  const [scopeStatus, setScopeStatus] = useState<ScopeStatus>('loading');
  const [scopeError, setScopeError] = useState('');
  const scopeRequest = useRef<AbortController | null>(null);

  const loadScope = useCallback(() => {
    scopeRequest.current?.abort();
    const ctrl = new AbortController();
    scopeRequest.current = ctrl;
    setScopeStatus('loading');
    setScopeError('');
    contentClient
      .getTrainerScope('me', ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        if (!res.scope) throw new Error('لم يرجع الخادم نطاق المدرب.');
        scope.setTrainerScope(res.scope);
        const hasScope = res.scope.pathIds.length > 0 || res.scope.subjectIds.length > 0;
        setScopeStatus(hasScope ? 'ready' : 'empty');
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setScopeStatus('error');
        setScopeError(
          err instanceof Error && err.message ? err.message : 'تعذر تحميل نطاق المدرب.',
        );
      });
    contentClient
      .taxonomyFull(ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) scope.setTaxonomy(res);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setScopeStatus((current) => (current === 'ready' ? current : 'error'));
        setScopeError(
          (current) =>
            current ||
            (err instanceof Error && err.message
              ? err.message
              : 'تعذر تحميل مسارات ومواد المنصة.'),
        );
      });
    // scope setters are stable state setters from useTrainerScopeState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const ctrl = new AbortController();
    loadScope();
    overview.loadOverview(ctrl.signal);
    quizzes.loadQuizzes(ctrl.signal);
    questions.loadQuestions(ctrl.signal);
    live.loadLiveLessons(ctrl.signal);
    qa.loadQa(ctrl.signal);
    return () => {
      ctrl.abort();
      scopeRequest.current?.abort();
    };
    // Load once per signed-in user, as before.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const retryScope = () => {
    loadScope();
    overview.loadOverview();
  };

  const model = { ...ui, ...scope, ...overview, ...courses, ...live, ...quizzes, ...questions, ...qa, user };
  const showScopeBanner =
    scopeStatus === 'error' ||
    (scopeStatus === 'empty' && !hasPersona(user, 'admin')) ||
    Boolean(overview.overviewError);

  return (
    <TrainerDashboardProvider model={model}>
      <div className="min-h-screen bg-slate-50/60 pb-20" dir="rtl">
        <TrainerHeroHeader />
        {showScopeBanner ? (
          <div className="mx-auto max-w-7xl px-3 pt-4 sm:px-6">
            <div
              role={scopeStatus === 'error' || overview.overviewError ? 'alert' : 'status'}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 font-bold text-amber-900"
            >
              <p>
                {scopeStatus === 'error'
                  ? `تعذر التحقق من نطاق مدرب المنصة لحسابك: ${scopeError}`
                  : scopeStatus === 'empty' && !hasPersona(user, 'admin')
                    ? 'لا يوجد نطاق مدرب منصة مفعّل لحسابك حاليًا (لا مسارات ولا مواد مسندة). تواصل مع إدارة المنصة لتفعيل النطاق؛ البيانات المعروضة هنا قد تكون فارغة حتى يتم التفعيل.'
                    : `تعذر تحميل نظرة المدرب العامة: ${overview.overviewError}`}
              </p>
              <button
                type="button"
                onClick={retryScope}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white"
              >
                إعادة المحاولة
              </button>
            </div>
          </div>
        ) : null}
        <TrainerWorkspace />
        <TrainerDashboardModals />
      </div>
    </TrainerDashboardProvider>
  );
}

import { lazy, Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import { ClassroomPostSessionReport } from '../components/analytics/ClassroomPostSessionReport';
import { ClassroomAttendanceSection } from '../components/session/ClassroomAttendanceSection';
import { ClassroomChallengeController } from '../components/session/ClassroomChallengeController';
import { ClassroomLivePollBanner } from '../components/session/ClassroomLivePollBanner';
import { ClassroomLivePollModal } from '../components/session/ClassroomLivePollModal';
import { ClassroomLiveQuestionSection } from '../components/session/ClassroomLiveQuestionSection';
import { ClassroomPushQuestionsDrawer } from '../components/session/ClassroomPushQuestionsDrawer';
import { ClassroomQuestionPickerSection } from '../components/session/ClassroomQuestionPickerSection';
import { ClassroomRosterDrawer } from '../components/session/ClassroomRosterDrawer';
import { ClassroomSessionHeader } from '../components/session/ClassroomSessionHeader';
import { ClassroomTeacherMobileRemote } from '../components/session/ClassroomTeacherMobileRemote';
import { ClassroomTeacherSidebar } from '../components/session/ClassroomTeacherSidebar';
import { useClassroomTeacherSession } from '../hooks/useClassroomTeacherSession';

const LazySmartWhiteboardCanvas = lazy(() =>
  import('../components/whiteboard/SmartWhiteboardCanvas').then((m) => ({
    default: m.SmartWhiteboardCanvas,
  })),
);

export function ClassroomTeacherPage() {
  const vm = useClassroomTeacherSession();

  if (vm.authLoading || vm.busy === 'load') {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin" />
        جاري تحميل الفصل الذكي...
      </main>
    );
  }
  if (!vm.user || (!vm.user.roles.includes('teacher') && !vm.user.roles.includes('admin'))) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        الفصل الذكي متاح للمعلم المخول.
      </main>
    );
  }
  if (vm.workspace && !vm.workspace.personas.schoolTeacher && !vm.user.roles.includes('admin')) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-amber-700">
        لا توجد مهمة تدريس مدرسية فعالة لهذا الحساب.
      </main>
    );
  }

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-5 pb-24 sm:px-6 lg:pb-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <ClassroomSessionHeader
          session={vm.session}
          pin={vm.pin}
          schoolName={vm.scope?.school.schoolName}
          className={vm.scope?.assignment.className}
          subjectName={
            vm.scope
              ? vm.subjectNames[vm.scope.assignment.subjectId] || vm.scope.assignment.subjectId
              : undefined
          }
          joinedCount={vm.presentation?.aggregate.joinedCount ?? vm.attendance?.joined ?? 0}
          expectedCount={vm.scope?.assignment.studentCount ?? vm.attendance?.expected ?? 0}
          onRefresh={() => void vm.loadWorkspace()}
          busy={vm.busy === 'load'}
        />

        {vm.error ? (
          <div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">
            {vm.error}
          </div>
        ) : null}
        {vm.notice ? (
          <div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{vm.notice}</div>
        ) : null}

        <section className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <ClassroomTeacherSidebar
            workspace={vm.workspace}
            scope={vm.scope}
            subjectNames={vm.subjectNames}
            session={vm.session}
            pin={vm.pin}
            busy={vm.busy}
            activeQuestion={vm.activeQuestion ?? undefined}
            showWhiteboard={vm.showWhiteboard}
            onChooseScope={vm.chooseScope}
            onStart={() => void vm.start()}
            onPublishFirst={() => void vm.publish(0)}
            onReveal={() => void vm.reveal()}
            onEndBatch={() => void vm.endBatch()}
            onOpenPushDrawer={() => vm.setShowPushDrawer(true)}
            onToggleWhiteboard={() => vm.setShowWhiteboard((v) => !v)}
            onOpenPollModal={() => vm.setShowPollModal(true)}
            onEndSession={() => void vm.endSession()}
          />

          <div className="space-y-4">
            {vm.session?.status === 'live' && vm.activeQuestion ? (
              <ClassroomLiveQuestionSection
                activeQuestion={vm.activeQuestion ?? undefined}
                activeAggregate={vm.activeAggregate ?? undefined}
                joinedCount={vm.presentation?.aggregate.joinedCount || 0}
              />
            ) : null}

            {vm.session?.status === 'live' && vm.attendance ? (
              <ClassroomAttendanceSection
                attendance={vm.attendance}
                rosterById={vm.rosterById}
                raisedHands={vm.raisedHands}
                busy={vm.busy}
                onOpenRosterDrawer={() => vm.setShowRosterDrawer(true)}
                onLowerStudentHand={(studentId) => void vm.lowerStudentHand(studentId)}
                onChangeAttendance={(studentId, status) =>
                  void vm.changeAttendance(studentId, status)
                }
              />
            ) : null}

            {vm.session?.status === 'live' && vm.session.activeBatchId ? (
              <ClassroomChallengeController
                challenge={vm.challenge}
                competition={vm.competition}
                remainingSeconds={vm.challengeRemaining}
                durationSeconds={vm.challengeDuration}
                onDurationChange={vm.setChallengeDuration}
                onStartChallenge={() => void vm.startChallenge()}
                onStopChallenge={() => void vm.stopChallenge()}
                studentNames={vm.studentNamesMap}
                busy={vm.busy !== ''}
              />
            ) : null}

            {vm.session?.status === 'live' && vm.showWhiteboard ? (
              <section
                data-testid="classroom-whiteboard"
                className="rounded-3xl border bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-black">السبورة الذكية التفاعلية</h2>
                  <button
                    type="button"
                    onClick={() => vm.setShowWhiteboard(false)}
                    className="rounded-lg border px-3 py-1 text-xs font-bold"
                  >
                    إغلاق
                  </button>
                </div>
                <RouteErrorBoundary
                  compact
                  title="تعذر تحميل السبورة الذكية"
                  resetKeys={[vm.session.id]}
                >
                  <Suspense
                    fallback={
                      <div
                        role="status"
                        className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm font-bold text-slate-600"
                      >
                        جارٍ تحميل السبورة الذكية…
                      </div>
                    }
                  >
                    <LazySmartWhiteboardCanvas
                      sessionId={vm.session.id}
                      initialElements={vm.whiteboardElements}
                      initialTheme={vm.whiteboardTheme}
                      onSyncState={vm.handleWhiteboardSync}
                    />
                  </Suspense>
                </RouteErrorBoundary>
              </section>
            ) : null}

            {vm.session?.status === 'live' && vm.activePoll ? (
              <ClassroomLivePollBanner
                activePoll={vm.activePoll}
                busy={vm.busy === 'poll-close'}
                onClosePoll={() => void vm.closeActivePoll()}
              />
            ) : null}

            {vm.report ? (
              <ClassroomPostSessionReport
                report={vm.report}
                schoolName={vm.scope?.school.schoolName}
                className={vm.scope?.assignment.className}
                subjectName={
                  vm.scope
                    ? vm.subjectNames[vm.scope.assignment.subjectId] ||
                      vm.scope.assignment.subjectId
                    : undefined
                }
                roster={vm.roster}
                skillNames={vm.skillNames}
                onBackToDashboard={vm.backToDashboard}
              />
            ) : null}

            {vm.scope &&
            (!vm.session ||
              vm.session.status === 'draft' ||
              (vm.session.status === 'live' && !vm.session.activeBatchId)) ? (
              <ClassroomQuestionPickerSection
                session={vm.session}
                questions={vm.questions}
                selected={vm.selected}
                search={vm.search}
                mode={vm.mode}
                busy={vm.busy}
                onSearchChange={vm.setSearch}
                onToggleQuestion={vm.toggle}
                onModeChange={vm.setMode}
                onCreateSession={() => void vm.create()}
                onAppendBatch={() => void vm.appendBatch()}
              />
            ) : null}
          </div>
        </section>

        <ClassroomLivePollModal
          isOpen={vm.showPollModal}
          onClose={() => vm.setShowPollModal(false)}
          onLaunchPoll={(poll) => void vm.launchPoll(poll)}
          busy={vm.busy === 'poll'}
        />

        <ClassroomRosterDrawer
          isOpen={vm.showRosterDrawer}
          onClose={() => vm.setShowRosterDrawer(false)}
          attendance={vm.attendance}
          roster={vm.roster}
          onChangeStatus={(studentId, status) => void vm.changeAttendance(studentId, status)}
          raisedHands={vm.raisedHands}
          onLowerHand={(studentId) => void vm.lowerStudentHand(studentId)}
          busyStudentId={
            vm.busy.startsWith('attendance:') ? vm.busy.slice('attendance:'.length) : undefined
          }
        />

        <ClassroomPushQuestionsDrawer
          isOpen={vm.showPushDrawer}
          onClose={() => vm.setShowPushDrawer(false)}
          availableQuestions={vm.questions}
          selectedIds={vm.selected}
          onToggleQuestion={vm.toggle}
          onSelectCount={(count) =>
            vm.setSelected(vm.questions.slice(0, Math.min(20, count)).map((q) => q.id))
          }
          onClearSelection={() => vm.setSelected([])}
          onSubmitBatch={(label) => void vm.appendBatch(label)}
          busy={vm.busy === 'append' || vm.busy === 'publish'}
        />

        <ClassroomTeacherMobileRemote
          currentOrdinal={vm.session?.activeQuestionOrdinal ?? vm.activeQuestion?.ordinal}
          totalQuestions={vm.presentation?.questions.length || 1}
          responseCount={vm.activeAggregate?.responseCount || 0}
          expectedCount={
            vm.presentation?.aggregate.joinedCount || vm.scope?.assignment.studentCount || 0
          }
          isRevealed={Boolean(vm.activeQuestion?.revealed)}
          onToggleReveal={() => {
            if (!vm.activeQuestion?.revealed) void vm.reveal();
          }}
          onNextQuestion={
            vm.nextBatchQuestion ? () => void vm.publish(vm.nextBatchQuestion!.ordinal) : undefined
          }
          hasActiveBatch={Boolean(vm.session?.activeBatchId)}
          isEndingBatch={vm.busy === 'batch'}
          onEndBatch={() => void vm.endBatch()}
          onOpenPushDrawer={() => vm.setShowPushDrawer(true)}
          onOpenRosterDrawer={() => vm.setShowRosterDrawer(true)}
          isSessionActive={vm.session?.status === 'live'}
        />
      </div>
    </main>
  );
}

import { useTeacherWorkspace, TEACHER_NAV_ITEMS } from './useTeacherWorkspace';
import { Link } from 'react-router-dom';
import { Loader2, Presentation, School, X } from 'lucide-react';

import { TeacherCertificateModal } from '../components/TeacherCertificateModal';
import { TeacherSmartClassroomSchedulerModal } from '../components/TeacherSmartClassroomSchedulerModal';
import { TeacherClassroomReportsSection } from '../components/TeacherClassroomReportsSection';
import { TeacherPreparedQuestionsManager } from '../components/TeacherPreparedQuestionsManager';
import { SupervisorTestsManager } from '../components/SupervisorTestsManager';
import { TeacherCertificatesTab } from '../components/teacher/TeacherCertificatesTab';
import { TeacherLearningEvidenceTab } from '../components/teacher/TeacherLearningEvidenceTab';
import { TeacherOverviewTab } from '../components/teacher/TeacherOverviewTab';
import { TeacherSkillsRadarTab } from '../components/teacher/TeacherSkillsRadarTab';
import { TeacherSmartClassroomTab } from '../components/teacher/TeacherSmartClassroomTab';

export type { TeacherTab } from './useTeacherWorkspace';
export interface TeacherAssessmentItem {
  id: string;
  title: string;
  kind: 'normal' | 'drill' | string;
  className: string;
  workflowStatus: 'approved' | 'rejected' | 'pending_review' | 'draft' | string;
  isPublished: boolean;
  dueDate?: string;
  totalQuestions: number;
  participantsCount: number;
  totalStudents: number;
  avgScore: number;
}

export function TeacherWorkspacePage() {
  const {
    user, authLoading, navigate, setSearchParams, activeTab,
    workspace, selectedSchoolId, setSelectedSchoolId, busy, workspaceError,
    feedback, setFeedback, showSchedulerModal, setShowSchedulerModal, showCertificateModal,
    setShowCertificateModal, showCreateAssessmentModal, setShowCreateAssessmentModal, targetClassForLaunch, preparedLaunch,
    activeSession, newQuizTitle, setNewQuizTitle, newQuizKind, setNewQuizKind,
    newQuizClass, setNewQuizClass, isTeacher, loadWorkspace, checkActiveSessions,
    selectedSchool, teacherClasses, teacherStudents, evidence, teacherAssessments,
    creatingAssessment, handleTabChange, openScheduler, handleEndActiveSession, handleCreateAssessment,
  } = useTeacherWorkspace();

  if (authLoading || (isTeacher && busy)) {
    return (
      <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 flex flex-col items-center justify-center p-10 font-black">
        <Loader2 className="animate-spin text-indigo-600 mb-3" size={32} />
        <span>جاري تحميل مساحة المعلم الذكية...</span>
      </main>
    );
  }

  if (!isTeacher) {
    return (
      <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 flex flex-col items-center justify-center p-10 font-black text-rose-700">
        هذه المساحة للمعلم المخول.
      </main>
    );
  }

  if (workspaceError) {
    return <main dir="rtl" className="p-10 text-center"><p role="alert" className="font-bold text-rose-700">{workspaceError}</p><button type="button" onClick={() => void loadWorkspace()} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white">إعادة المحاولة</button></main>;
  }

  if (workspace && selectedSchoolId && !selectedSchool) {
    return <main dir="rtl" className="p-10 text-center"><p role="alert" className="font-bold text-rose-700">المدرسة المحددة لم تعد ضمن تكليفاتك. المدرسة المطلوبة غير متاحة لحسابك.</p><Link to="/school-teacher-dashboard" onClick={() => setSelectedSchoolId('')} className="mt-4 inline-block font-bold text-indigo-700">العودة إلى مدارسي</Link></main>;
  }

  const studentsByClass = new Map<string, number>();
  for (const assignment of selectedSchool?.assignments ?? []) {
    studentsByClass.set(assignment.classId, Math.max(studentsByClass.get(assignment.classId) ?? 0, assignment.studentCount ?? 0));
  }
  const studentsCount = Array.from(studentsByClass.values()).reduce((sum, count) => sum + count, 0);

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-5 sm:px-6" data-testid="teacher-workspace">
      <div className="mx-auto max-w-7xl grid gap-5 lg:grid-cols-[280px_1fr]">
        {/* ========================================================= */}
        {/* SIDEBAR: EXACT 1:1 LEGACY STRUCTURE & BADGES */}
        {/* ========================================================= */}
        <aside className="rounded-3xl border border-slate-200/80 bg-white py-6 shadow-sm self-start sticky top-24">
          <div className="mb-6 px-6">
            <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs mb-1">
              <School size={15} /> مساحة مدرسة معتمدة (B2B)
            </div>
            <h1 className="text-lg font-black text-slate-900">لوحة معلم المدرسة</h1>
            <p className="text-xs text-slate-500 mt-0.5">{selectedSchool?.schoolName || 'مدارس المئة النموذجية'}</p>

            {workspace && workspace.schools.length > 1 && (
              <div className="mt-3">
                <select
                  aria-label="المدرسة الحالية"
                  value={selectedSchoolId}
                  onChange={(e) => { const schoolId=e.target.value; setSelectedSchoolId(schoolId); setSearchParams((prev) => { const next=new URLSearchParams(prev); next.set('schoolId',schoolId); return next; }); }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                >
                  {workspace.schools.map((s) => (
                    <option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <nav aria-label="تنقل لوحة معلم المدرسة" className="space-y-1 px-3">
            {TEACHER_NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabChange(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-right transition-all text-xs font-bold ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 font-black border-r-4 border-indigo-600 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={isActive ? 'text-indigo-600' : 'text-slate-400'}>{item.icon}</span>
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      isActive ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Instant Session Launcher */}
          <div className="mt-8 px-4">
            <button
              type="button"
              onClick={() => openScheduler()}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-700 p-3 text-xs font-black text-white shadow-md hover:from-indigo-700 hover:to-indigo-800 active:scale-95 transition-all"
            >
              <Presentation size={15} /> بدء حصة ذكية فورية 🚀
            </button>
          </div>
        </aside>

        {/* ========================================================= */}
        {/* MAIN WORKSPACE CONTENT AREA */}
        {/* ========================================================= */}
        <section className="min-w-0 space-y-6">
          {/* Active Session Pulsing Alert Banner */}
          {activeSession && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-indigo-500 bg-gradient-to-r from-indigo-950 via-slate-900 to-indigo-900 p-5 text-white shadow-xl animate-fade-in">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-600/30 border border-indigo-400/40 text-indigo-300">
                  <Presentation size={24} className="animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-xs font-black text-emerald-300">
                      ● حصة ذكية جارية الآن
                    </span>
                    <span className="text-xs font-bold text-indigo-200">
                      (رمز الدخول PIN: {sessionStorage.getItem(`almeaa:classroom:pin:${activeSession.id}`) || 'مباشر'})
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm sm:text-base font-black text-white">
                    لديك حصة تفاعلية نشطة تبث للطلاب حالياً
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate(`/school-teacher-dashboard/classroom?schoolId=${selectedSchool?.schoolId || ''}&assignmentId=${selectedSchool?.assignments[0]?.assignmentId || ''}`)}
                  className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-md active:scale-95 transition-all"
                >
                  العودة لشاشة الحصة 🚀
                </button>
                <button
                  type="button"
                  onClick={handleEndActiveSession}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 py-2.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30 transition-all"
                >
                  إنهاء الحصة 🛑
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-800 shadow-2xs">
              {feedback}
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <TeacherOverviewTab
              userName={user?.name}
              selectedSchool={selectedSchool}
              studentsCount={studentsCount}
              assessmentsCount={teacherAssessments.length}
              onOpenScheduler={(classId) => openScheduler(classId)}
              onOpenCertificateModal={() => setShowCertificateModal(true)}
              onOpenReports={() => handleTabChange('reports')}
            />
          )}

          {/* TAB 2: SMART CLASSROOM */}
          {activeTab === 'smart-classroom' && (
            <TeacherSmartClassroomTab
              selectedSchool={selectedSchool}
              onOpenScheduler={(classId) => openScheduler(classId)}
              onOpenPreparedQuestions={() => handleTabChange('prepared-questions')}
            />
          )}

          {/* TAB 3: PREPARED QUESTIONS */}
          {activeTab === 'prepared-questions' && (
            <TeacherPreparedQuestionsManager
              key={JSON.stringify([selectedSchool?.schoolId, selectedSchool?.assignments[0]?.classId, selectedSchool?.assignments[0]?.subjectId])}
              schoolId={selectedSchool?.schoolId || ''}
              classId={selectedSchool?.assignments[0]?.classId || ''}
              subjectId={selectedSchool?.assignments[0]?.subjectId || ''}
              onLaunchPreparedPackage={(questionIds, challengeIds) => {
                const assignment = selectedSchool?.assignments[0];
                if (!selectedSchool || !assignment?.subjectId) return;
                openScheduler(assignment.classId, {
                  schoolId: selectedSchool.schoolId, assignmentId: assignment.assignmentId,
                  questionIds: [...questionIds], challengeQuestionIds: challengeIds.filter(id => questionIds.includes(id)),
                });
              }}
            />
          )}

          {/* TAB 4: REPORTS */}
          {activeTab === 'reports' && (
            <TeacherClassroomReportsSection
              schoolId={selectedSchool?.schoolId || ''}
              assignments={selectedSchool?.assignments || []}
              onPrepareIntervention={(skillOrClass) => {
                setShowCreateAssessmentModal(true);
              }}
            />
          )}

          {/* TAB 5: SKILLS RADAR */}
          {activeTab === 'skills-radar' && (
            <TeacherSkillsRadarTab
              evidenceReport={evidence.evidenceReport}
              evidenceSubjectId={evidence.evidenceSubjectId}
              evidenceSubjects={evidence.evidenceSubjects}
              evidenceClassId={evidence.evidenceClassId}
              teacherClasses={teacherClasses}
              assignments={selectedSchool?.assignments || []}
              teacherStudents={teacherStudents}
              onCreateRemedialQuiz={(title, className) => {
                setNewQuizTitle(title);
                setNewQuizKind('drill');
                setNewQuizClass(className);
                setShowCreateAssessmentModal(true);
              }}
              onOpenCreateAssessmentModal={() => setShowCreateAssessmentModal(true)}
            />
          )}

          {activeTab === 'learning-evidence' && (
            <TeacherLearningEvidenceTab
              evidenceSource={evidence.evidenceSource}
              setEvidenceSource={evidence.setEvidenceSource}
              evidenceSubjectId={evidence.evidenceSubjectId}
              setEvidenceSubjectFilter={evidence.setEvidenceSubjectFilter}
              evidenceSubjects={evidence.evidenceSubjects}
              evidenceClassId={evidence.evidenceClassId}
              setEvidenceClassFilter={evidence.setEvidenceClassFilter}
              teacherClasses={teacherClasses}
              evidenceStatusFilter={evidence.evidenceStatusFilter}
              setEvidenceStatusFilter={evidence.setEvidenceStatusFilter}
              evidenceDays={evidence.evidenceDays}
              setEvidenceDays={evidence.setEvidenceDays}
              evidenceSearch={evidence.evidenceSearch}
              setEvidenceSearch={evidence.setEvidenceSearch}
              evidenceReport={evidence.evidenceReport}
              evidenceLoading={evidence.evidenceLoading}
              evidenceError={evidence.evidenceError}
              evidencePage={evidence.evidencePage}
              evidenceLimit={30}
              onChangePage={evidence.setEvidencePage}
            />
          )}

          {/* TAB 6: ASSESSMENTS (اختباراتي وتكليفاتي) */}
          {activeTab === 'assessments' && (
            <div className="space-y-6 animate-fade-in" data-testid="teacher-assessments-manager">
              <SupervisorTestsManager
                schoolId={selectedSchool?.schoolId}
                classes={teacherClasses}
                students={teacherStudents}
                roleMode="teacher"
                teacherAssignments={selectedSchool?.assignments ?? []}
                onAssignToStudent={(stId, testId) => {
                  setFeedback(`✅ تم توجيه الاختبار بنجاح للطلاب المحددين وإرسال إشعار لحظي.`);
                  setTimeout(() => setFeedback(''), 4000);
                }}
              />
            </div>
          )}

          {/* TAB 7: CERTIFICATES */}
          {activeTab === 'certificates' && (
            <TeacherCertificatesTab onOpenModal={() => setShowCertificateModal(true)} />
          )}
        </section>
      </div>

      {/* ========================================================= */}
      {/* MODALS */}
      {/* ========================================================= */}
      {/* 1. Smart Classroom Scheduler Modal */}
      {workspace && (
        <TeacherSmartClassroomSchedulerModal
          isOpen={showSchedulerModal}
          onClose={() => setShowSchedulerModal(false)}
          workspace={workspace}
          initialSchoolId={selectedSchool?.schoolId}
          initialClassId={targetClassForLaunch}
          activeSessionId={activeSession?.id}
          prepared={preparedLaunch}
          onSuccess={(sessionId, pin) => {
            void checkActiveSessions();
          }}
        />
      )}

      {/* 2. Appreciation Certificate Modal */}
      <TeacherCertificateModal
        isOpen={showCertificateModal}
        onClose={() => setShowCertificateModal(false)}
        scopeKey={`${user?.id || ''}:${selectedSchool?.schoolId || ''}`}
        defaultSchoolName={selectedSchool?.schoolName || ''}
        defaultTeacherName={user?.name || ''}
        defaultClassName={selectedSchool?.assignments[0]?.className || ''}
        suggestedStudents={teacherStudents.map((s) => ({
          id: s.id,
          name: s.name,
          className: s.className,
        }))}
      />

      {/* 3. Create Assessment Modal */}
      {showCreateAssessmentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs" dir="rtl">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">إنشاء اختبار / تدريب صفي موجه</h3>
              <button
                type="button"
                onClick={() => setShowCreateAssessmentModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">عنوان الاختبار أو التدريب</label>
              <input
                type="text"
                value={newQuizTitle}
                onChange={(e) => setNewQuizTitle(e.target.value)}
                placeholder="مثال: تدريب علاجي مكثف - التناسب والكسور"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">نوع التكليف</label>
              <select
                value={newQuizKind}
                onChange={(e) => setNewQuizKind(e.target.value === 'drill' ? 'drill' : 'test')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="test">اختبار مدرسي موجه</option>
                <option value="drill">تدريب علاجي مكثف</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">الفصل المستهدف</label>
              <select
                value={newQuizClass}
                onChange={(e) => setNewQuizClass(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                {(selectedSchool?.assignments || []).map((a) => (
                  <option key={a.classId} value={a.className}>{a.className}</option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-[11px] font-bold text-slate-500 leading-relaxed">
              ℹ️ يتم حفظ المسودة في الخادم بحالة مسودة قبل رفعها للاعتماد الأكاديمي الرسمي عبر إدارة المدرسة.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateAssessmentModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleCreateAssessment()}
                disabled={!newQuizTitle.trim() || creatingAssessment}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2 text-xs font-black text-white disabled:opacity-40"
              >
                {creatingAssessment ? 'جاري الحفظ...' : 'حفظ كمسودة'}
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
export default TeacherWorkspacePage;

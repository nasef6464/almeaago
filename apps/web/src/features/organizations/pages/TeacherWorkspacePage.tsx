import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { matchesSupportAssessment, type TeacherSupportGroup } from '../utils/teacherSupportGroup';
import type { SchoolComposeIntent } from '../components/supervisor-tests/supervisorTestsTypes';
import { useTeacherWorkspace, TEACHER_NAV_ITEMS } from './useTeacherWorkspace';
import { Link, Navigate } from 'react-router-dom';
import { hasPersona, isPurePlatformTrainer } from '../../auth/utils/role-guard';
import { Loader2, Presentation, School } from 'lucide-react';

import { TeacherCertificateModal } from '../components/TeacherCertificateModal';
import { TeacherSmartClassroomSchedulerModal } from '../components/TeacherSmartClassroomSchedulerModal';
import { TeacherClassroomReportsSection } from '../components/TeacherClassroomReportsSection';
import { TeacherPreparedQuestionsManager } from '../components/TeacherPreparedQuestionsManager';
import { SupervisorTestsManager } from '../components/SupervisorTestsManager';
import { TeacherCertificatesTab } from '../components/teacher/TeacherCertificatesTab';
import { TeacherLearningEvidenceTab } from '../components/teacher/TeacherLearningEvidenceTab';
import { SchoolNominationPanel } from '../components/SchoolNominationPanel';
import { TeacherOverviewTab } from '../components/teacher/TeacherOverviewTab';
import { TeacherSkillsRadarTab } from '../components/teacher/TeacherSkillsRadarTab';
import { TeacherSmartClassroomTab } from '../components/teacher/TeacherSmartClassroomTab';

export type { TeacherTab } from './useTeacherWorkspace';
export function TeacherWorkspacePage() {
  const {user}=useAuth();
  return <TeacherWorkspaceContent key={user?.id||'guest'}/>;
}
function TeacherWorkspaceContent() {
  const {
    user, authLoading, navigate, setSearchParams, activeTab,
    workspace, selectedSchoolId, setSelectedSchoolId, busy, workspaceError,
    feedback, setFeedback, showSchedulerModal, setShowSchedulerModal, showCertificateModal,
    setShowCertificateModal, targetAssignmentForLaunch, preparedLaunch,
    activeSession, endingActiveSession, isTeacher, loadWorkspace, checkActiveSessions,
    selectedSchool, teacherClasses, evidence, assessmentsCount,
    handleTabChange, openScheduler, handleEndActiveSession,
  } = useTeacherWorkspace();

  const [supportGroup,setSupportGroup]=useState<TeacherSupportGroup & {schoolId:string}>();
  useEffect(()=>{setSupportGroup(undefined);setShowCertificateModal(false);},[selectedSchoolId,setShowCertificateModal]);
  useEffect(()=>{if(activeTab!=='assessments')setSupportGroup(undefined);},[activeTab]);
  const [intent, setIntent] = useState<(SchoolComposeIntent & { schoolId?: string })>();
  const [preparedAssignmentId, setPreparedAssignmentId] = useState('');
  const [reportClassId,setReportClassId]=useState('');
  const preparedAssignment = selectedSchool?.assignments.find(a => a.assignmentId === preparedAssignmentId) ?? selectedSchool?.assignments[0];
  const moduleAllowed = (module:string) => selectedSchool?.modules === undefined || selectedSchool.modules.includes(module);
  const tabAllowed = (tab:string) => tab==='assessments'?moduleAllowed('SCHOOL_ASSESSMENTS'):
    ['smart-classroom','prepared-questions','reports'].includes(tab)?moduleAllowed('SMART_CLASSROOM'):true;
  const canLaunchClassroom=moduleAllowed('SMART_CLASSROOM');

  function openAssessment(title = 'اختبار صفي جديد', kind: 'normal' | 'drill' = 'normal', skillId?: string) {
    if (!moduleAllowed('SCHOOL_ASSESSMENTS')) {
      setFeedback('الاختبارات المدرسية غير مشمولة في عقد المدرسة.');
      return;
    }
    setSupportGroup(undefined);
    setIntent({ title, kind, skillId, schoolId: selectedSchool?.schoolId, requestId: Date.now() });
    handleTabChange('assessments');
  }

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

  // A pure platform trainer lands here from every teacher entry point
  // (login, header, bookmarks); send them to their own dashboard instead
  // of stranding them on an empty school page.
  if (workspace && isPurePlatformTrainer(workspace.personas) && !hasPersona(user, 'admin')) {
    return <Navigate replace to="/instructor-dashboard" />;
  }

  if (workspace && selectedSchoolId && !selectedSchool) {
    return <main dir="rtl" className="p-10 text-center"><p role="alert" className="font-bold text-rose-700">المدرسة المحددة لم تعد ضمن تكليفاتك. المدرسة المطلوبة غير متاحة لحسابك.</p><Link to="/school-teacher-dashboard" onClick={() => setSelectedSchoolId('')} className="mt-4 inline-block font-bold text-indigo-700">العودة إلى مدارسي</Link></main>;
  }

  if (workspace && !selectedSchool && !selectedSchoolId) {
    const noPersona = !workspace.personas.platformTrainer && !workspace.personas.schoolTeacher;
    return <main dir="rtl" className="p-10 text-center"><p role="status" className="font-bold text-slate-700">{noPersona ? 'حسابك معلم بلا مدرسة مسندة ولا نطاق مدرب منصة مفعّل حاليًا. تواصل مع إدارة المنصة لربط حسابك بمدرسة أو تفعيل نطاق المدرب.' : 'لا توجد مدرسة أو فصول مسندة لهذا الحساب حاليًا.'}</p>{workspace.personas.platformTrainer ? <Link to="/instructor-dashboard" className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white">الذهاب إلى لوحة مدرب المنصة</Link> : null}<button type="button" onClick={() => void loadWorkspace()} className="mt-4 ms-2 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white">إعادة المحاولة</button></main>;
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
        <aside className="rounded-3xl border border-slate-200/80 bg-white py-6 shadow-sm self-start lg:sticky lg:top-24">
          <div className="mb-6 px-6">
            <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs mb-1">
              <School size={15} /> مساحة مدرسة معتمدة (B2B)
            </div>
            <h1 className="text-lg font-black text-slate-900">لوحة معلم المدرسة</h1>
            <p className="text-xs text-slate-500 mt-0.5">{selectedSchool?.schoolName || 'لا توجد مدرسة مسندة'}</p>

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
                  aria-current={isActive ? 'page' : undefined}
                  disabled={!tabAllowed(item.id)}
                  title={!tabAllowed(item.id)?'هذه الميزة غير مشمولة في عقد المدرسة الحالي':undefined}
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
              disabled={!canLaunchClassroom}
              onClick={() => openScheduler()}
              className="disabled:opacity-40 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-700 p-3 text-xs font-black text-white shadow-md hover:from-indigo-700 hover:to-indigo-800 active:scale-95 transition-all"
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
                  onClick={() => navigate(`/classroom/${activeSession.id}/teacher`)}
                  className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-md active:scale-95 transition-all"
                >
                  العودة لشاشة الحصة 🚀
                </button>
                <button
                  type="button"
                  onClick={handleEndActiveSession}
                  disabled={endingActiveSession}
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

          {!tabAllowed(activeTab) && <p role="status" className="rounded-xl border bg-amber-50 p-4 text-sm font-bold text-amber-900">هذه الميزة غير مشمولة في عقد المدرسة الحالي. تواصل مع إدارة المدرسة لتفعيلها.</p>}
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <TeacherOverviewTab
              key={`${user?.id||''}:${selectedSchool?.schoolId||''}` }
              actorId={user?.id||''}
              teacherClasses={teacherClasses}
              userName={user?.name}
              selectedSchool={selectedSchool}
              studentsCount={studentsCount}
              assessmentsCount={assessmentsCount}
              onOpenScheduler={(assignmentId) => {if(canLaunchClassroom)openScheduler(assignmentId);else setFeedback('الفصول الذكية غير مشمولة في عقد المدرسة.');}}
              onOpenCertificateModal={() => setShowCertificateModal(true)}
              onOpenReports={(classId) => {setReportClassId(classId||'');handleTabChange('reports');}}
            />
          )}

          {activeTab === 'overview' && selectedSchool && <SchoolNominationPanel key={selectedSchool.schoolId} schoolId={selectedSchool.schoolId} assignments={selectedSchool.assignments}/>}

          {/* TAB 2: SMART CLASSROOM */}
          {activeTab === 'smart-classroom' && tabAllowed(activeTab) && (
            <TeacherSmartClassroomTab
              selectedSchool={selectedSchool}
              onOpenScheduler={(assignmentId) => {if(canLaunchClassroom)openScheduler(assignmentId);else setFeedback('الفصول الذكية غير مشمولة في عقد المدرسة.');}}
              onOpenPreparedQuestions={() => handleTabChange('prepared-questions')}
            />
          )}

          {/* TAB 3: PREPARED QUESTIONS */}
          {activeTab === 'prepared-questions' && tabAllowed(activeTab) && (
            <div className="space-y-3">
              <label className="block text-sm font-bold">الفصل والمادة<select className="mt-2 block w-full rounded-xl border p-2" value={preparedAssignment?.assignmentId ?? ''} onChange={e => setPreparedAssignmentId(e.target.value)}>{selectedSchool?.assignments.map(a => <option key={a.assignmentId} value={a.assignmentId}>{a.className} · {a.subjectName}</option>)}</select></label>
            <TeacherPreparedQuestionsManager
              key={JSON.stringify([user?.id, user?.role, user?.status, user?.roles, selectedSchool?.schoolId, preparedAssignment?.classId, preparedAssignment?.subjectId])}
              schoolId={selectedSchool?.schoolId || ''}
              classId={preparedAssignment?.classId || ''}
              subjectId={preparedAssignment?.subjectId || ''}
              onLaunchPreparedPackage={(questionIds, challengeIds) => {
                const assignment = preparedAssignment;
                if (!selectedSchool || !assignment?.subjectId) return;
                openScheduler(assignment.assignmentId, {
                  schoolId: selectedSchool.schoolId, assignmentId: assignment.assignmentId,
                  questionIds: [...questionIds], challengeQuestionIds: challengeIds.filter(id => questionIds.includes(id)),
                });
              }}
            />
            </div>
          )}

          {/* TAB 4: REPORTS */}
          {activeTab === 'reports' && tabAllowed(activeTab) && (
            <TeacherClassroomReportsSection
              key={selectedSchool?.schoolId+':'+reportClassId}
              initialClassId={reportClassId}
              schoolId={selectedSchool?.schoolId || ''}
              assignments={selectedSchool?.assignments || []}
              onPrepareIntervention={(skillOrClass) => {
                openAssessment("تدريب علاجي: " + skillOrClass, "drill");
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
              onEvidenceSubjectChange={evidence.setEvidenceSubjectFilter}
              onEvidenceClassChange={evidence.setEvidenceClassFilter}
              onEvidencePageChange={evidence.setEvidencePage}
              evidenceDays={evidence.evidenceDays}
              onEvidenceDaysChange={evidence.setEvidenceDays}
              evidenceSource={evidence.evidenceSource}
              onEvidenceSourceChange={evidence.setEvidenceSource}
              evidenceSearch={evidence.evidenceSearch}
              evidenceStatusFilter={evidence.evidenceStatusFilter}
              onClearEvidenceStudentFilters={()=>{evidence.setEvidenceSearch('');evidence.setEvidenceStatusFilter('');}}
              evidenceLoading={evidence.evidenceLoading}
              evidenceError={evidence.evidenceError}
              onRetryEvidence={evidence.retryEvidence}
              onSelectSupportGroup={moduleAllowed('SCHOOL_ASSESSMENTS') ? group => {
                if(!selectedSchool || !matchesSupportAssessment(group, group.subjectId, selectedSchool.assignments)) return;
                setIntent(undefined);
                setSupportGroup({...group,schoolId:selectedSchool.schoolId});
                handleTabChange('assessments');
              } : undefined}
              onCreateRemedialQuiz={(title, _className, skillId?: string) => openAssessment(title, 'drill', skillId)}
              onOpenCreateAssessmentModal={() => openAssessment()}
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
              onRetryEvidence={evidence.retryEvidence}
              evidencePage={evidence.evidencePage}
              evidenceLimit={30}
              onChangePage={evidence.setEvidencePage}
            />
          )}

          {/* TAB 6: ASSESSMENTS (اختباراتي وتكليفاتي) */}
          {activeTab === 'assessments' && tabAllowed(activeTab) && (
            <div className="space-y-6 animate-fade-in" data-testid="teacher-assessments-manager">
              <SupervisorTestsManager
                key={selectedSchool?.schoolId}
                schoolId={selectedSchool?.schoolId}
                supportGroup={supportGroup?.schoolId === selectedSchool?.schoolId ? supportGroup : undefined}
                onClearSupportGroup={()=>setSupportGroup(undefined)}
                composeIntent={intent?.schoolId === selectedSchool?.schoolId ? intent : undefined}
                classes={teacherClasses}
                roleMode="teacher"
                teacherAssignments={selectedSchool?.assignments ?? []}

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
      {workspace && showSchedulerModal && (
        <TeacherSmartClassroomSchedulerModal
          key={JSON.stringify([user?.id,selectedSchool?.schoolId,targetAssignmentForLaunch])}
          isOpen={showSchedulerModal}
          onClose={() => setShowSchedulerModal(false)}
          workspace={workspace}
          initialSchoolId={selectedSchool?.schoolId}
          initialAssignmentId={targetAssignmentForLaunch}
          activeSession={activeSession}
          prepared={preparedLaunch}
          onSuccess={(sessionId, pin) => {
            void checkActiveSessions();
          }}
        />
      )}

      {/* 2. Appreciation Certificate Modal */}
      {showCertificateModal&&selectedSchool&&<TeacherCertificateModal
        key={`${user?.id||''}:${selectedSchool.schoolId}`}
        onClose={() => setShowCertificateModal(false)}
        schoolName={selectedSchool.schoolName}
        teacherName={user?.name||''}
        actorId={user?.id||''}
        schoolId={selectedSchool.schoolId}
        classes={teacherClasses}
      />}

    </main>
  );
}
export default TeacherWorkspacePage;

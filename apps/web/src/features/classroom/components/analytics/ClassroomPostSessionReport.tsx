import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  UserCheck,
  Target,
  Printer,
  Activity,
  CheckCircle2,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../../auth/state/AuthProvider';
import { classroomClient } from '../../api/classroom-client';
import { optionLabel } from '../../../../shared/questionPresentation';
import { DataTable } from '../../../../shared/components/DataTable';
import type { ClassroomRemedialSchedule, ClassroomReport, SkillMasteryStat } from '../../api/classroom-types';
import { ClassroomStudentEvidence } from './ClassroomStudentEvidence';
import { studentEvidence, skillEvidence } from './studentReportEvidence';
import { SkillMasteryBreakdown } from './SkillMasteryBreakdown';
import { RemedialSchedulerModal, type RemedialScheduleSubmission } from './RemedialSchedulerModal';
import { XapiAuditLogViewer } from './XapiAuditLogViewer';
import { ReportPrintSheet } from '../../../../shared/components/ReportPrintSheet';
import { PrintTable } from '../../../../shared/components/PrintTable';
import { joinMethodLabel } from '../../utils/classroomJoinMethod';

interface ClassroomPostSessionReportProps {
  report: ClassroomReport;
  schoolName?: string;
  className?: string;
  subjectName?: string;
  skillNames?: Record<string, string>;
  onBackToDashboard?: () => void;
}

export const ClassroomPostSessionReport: React.FC<ClassroomPostSessionReportProps> = ({
  report,
  schoolName,
  className,
  subjectName,
  skillNames = {},
  onBackToDashboard,
}) => {
  const { getCsrfToken } = useAuth();
  const [activeTab, setActiveTab] = useState<'overview' | 'skills' | 'attendance' | 'students' | 'xapi'>('overview');
  const [selectedSkillForRemedial, setSelectedSkillForRemedial] = useState<SkillMasteryStat | null>(null);
  const [remedialModalOpen, setRemedialModalOpen] = useState(false);
  const [remedialSchedules, setRemedialSchedules] = useState<ClassroomRemedialSchedule[]>([]);
  const [remedialError, setRemedialError] = useState('');


  useEffect(() => {
    if (!report.sessionId) return;
    const controller = new AbortController();
    classroomClient
      .remedialSchedules({ sessionId: report.sessionId }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRemedialSchedules(res.schedules || []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRemedialSchedules([]);
        }
      });
    return () => controller.abort();
  }, [report.sessionId]);

  const students = useMemo(() => studentEvidence(report), [report]);
  const skillStats = useMemo<SkillMasteryStat[]>(() =>
    students ? skillEvidence(students, report.questions, skillNames) : [],
    [students, report.questions, skillNames]);

  const overallAccuracy = useMemo(() => {
    if (!report.totals.responses) return 0;
    return Math.round((report.totals.correct / report.totals.responses) * 100);
  }, [report.totals]);

  const handlePrint = () => {
    window.print();
  };

  const handleScheduleRemedial = (skill: SkillMasteryStat) => {
    setRemedialError('');
    setSelectedSkillForRemedial(skill);
    setRemedialModalOpen(true);
  };

  const handleConfirmRemedial = async (details: RemedialScheduleSubmission) => {
    setRemedialError('');
    const csrf = await getCsrfToken();
    const res = await classroomClient.scheduleRemedial(report.sessionId, details, csrf);
    setRemedialSchedules((prev) => [res.schedule, ...prev.filter((s) => s.id !== res.schedule.id)]);
  };

  return (
    <section dir="rtl" className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 size={16} />
            <span>تقرير ختامي رسمي غير قابل للتعديل (Immutable Snapshot)</span>
          </div>

          <h2 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
            التقرير النهائي
          </h2>
          <p className="mt-0.5 text-sm font-bold text-slate-600 dark:text-slate-300">
            تقرير الحصة التفاعلية · {subjectName || 'المادة'}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
            {schoolName && <span>{schoolName} ·</span>}
            {className && <span>فصل: {className} ·</span>}
            {report.endedAt && (
              <span>انتهت: {new Date(report.endedAt).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}</span>
            )}
            {report.durationMinutes !== null && <span>· المدة: {report.durationMinutes} دقيقة</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onBackToDashboard && (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowRight size={15} />
              العودة للفصول
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-black text-white shadow-md hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
          >
            <Printer size={15} />
            طباعة التقرير
          </button>
        </div>
      </div>

      {remedialError && (
        <div role="alert" className="rounded-2xl bg-rose-50 p-4 text-xs font-black text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {remedialError}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
            {report.roster.joined}
          </div>
          <div className="mt-1 text-xs font-bold text-slate-500">
            المنضمون ({report.roster.expected})
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {report.roster.present}
          </div>
          <div className="mt-1 text-xs font-bold text-slate-500">حاضر</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
            {report.roster.late}
          </div>
          <div className="mt-1 text-xs font-bold text-slate-500">متأخر</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400">
            {report.roster.excused}
          </div>
          <div className="mt-1 text-xs font-bold text-slate-500">بعذر</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900 col-span-2 sm:col-span-1">
          <div className="text-2xl font-black text-slate-900 dark:text-white">
            {report.totals.responses} ({report.totals.responses ? overallAccuracy+'%' : '—'})
          </div>
          <div className="mt-1 text-xs font-bold text-slate-500">الإجابات والدقة الخام</div>
        </div>
      </div>

      {/* Report Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'overview'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <BarChart3 size={15} />
          التحليل الشامل والأسئلة
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('skills')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'skills'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <Target size={15} />
          خريطة المهارات وحصص الدعم
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('attendance')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'attendance'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <UserCheck size={15} />
          كشف الحضور والغياب ({report.attendance.length})
        </button>

        <button type="button" onClick={() => setActiveTab('students')} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black ${activeTab === 'students' ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
          <UserCheck size={15} /> أداء الطلاب الفردي
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('xapi')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            activeTab === 'xapi'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
          }`}
        >
          <Activity size={15} />
          سجل نشاط xAPI
        </button>
      </div>

      {activeTab === 'students' && <ClassroomStudentEvidence students={students} questions={report.questions} names={skillNames} restricted={report.individualEvidenceRestricted} />}

      {/* Tab 1: Overview & Questions Breakdown */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-sm font-black text-slate-900 dark:text-white mb-4">
              أداء الطلاب في كل سؤال (Questions Accuracy & Distribution)
            </h4>

            {(!report.questions || report.questions.length === 0) ? (
              <p className="text-xs font-bold text-slate-400">
                هذا Snapshot نهائي محفوظ في PostgreSQL ويحتفظ بحقيقة الحضور وطرق الانضمام ولا يعتمد على حالة المتصفح أو Redis.
              </p>
            ) : (
              <div className="space-y-4">
                {report.questions.map((q) => {
                  const total = q.answered || 0;
                  const accuracy = total > 0 ? Math.round((q.correct / total) * 100) : 0;
                  return (
                    <div
                      key={q.ordinal}
                      className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 font-mono text-xs font-black text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            #{q.ordinal + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {q.answered} إجابة مسجلة
                          </span>
                        </div>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-black ${
                            accuracy >= 60
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {total ? `دقة ${accuracy}%` : 'لا إجابات'} ({q.correct} صحيح)
                        </span>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        {Object.entries(q.distribution || {}).map(([optIdx, count]) => {
                          const optPercent = total > 0 ? Math.round((count / total) * 100) : 0;
                          return (
                            <div key={optIdx} className="flex-1 text-center">
                              <div className="text-[10px] font-bold text-slate-400">
                                {/* Report payload has no learnerPresentation; Arabic default until it carries one. */}
                                خيار {optionLabel(Number(optIdx))}
                              </div>
                              <div className="mt-1 h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-indigo-500 rounded-full"
                                  style={{ width: `${optPercent}%` }}
                                />
                              </div>
                              <div className="mt-1 text-[10px] font-bold text-slate-600 dark:text-slate-400">
                                {count} ({optPercent}%)
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Skills Breakdown */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <SkillMasteryBreakdown
              skills={skillStats}
              onScheduleRemedial={handleScheduleRemedial}
            />
          </div>

          {remedialSchedules.length > 0 && (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-black text-emerald-900 dark:text-emerald-200">
                <Calendar size={16} />
                <span>حصص الدعم المجدولة لهذه الجلسة ({remedialSchedules.length})</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {remedialSchedules.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-emerald-200 bg-white p-3.5 text-xs dark:border-emerald-900 dark:bg-slate-900">
                    <div className="font-black text-slate-900 dark:text-white">{item.title}</div>
                    <div className="mt-1 font-bold text-slate-500">
                      {new Date(item.scheduledAt).toLocaleString('ar-SA')} · {item.durationMinutes} دقيقة · {item.provider}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Attendance Table */}
      {activeTab === 'attendance' && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h4 className="text-sm font-black text-slate-900 dark:text-white mb-4">
            سجل الحضور الرسمي للحصة
          </h4>

          <DataTable
            caption="سجل الحضور الرسمي للحصة"
            containerClassName=""
            scrollClassName="overflow-x-auto"
            tableClassName="w-full text-right text-xs font-bold"
            theadClassName=""
            headerRowClassName="border-b border-slate-100 text-slate-400 dark:border-slate-800"
            tbodyClassName="divide-y divide-slate-100 dark:divide-slate-800"
            rowClassName=""
            emptyContent={null}
            rows={report.attendance}
            rowKey={(row)=>row.studentId}
            columns={[
              {id:'student',header:'الطالب',headerClassName:'pb-3',className:'py-3 font-black text-slate-900 dark:text-white',cell:(row)=>row.studentName || 'الاسم غير مسجل في التقرير'},
              {id:'status',header:'حالة الحضور',headerClassName:'pb-3',className:'py-3',cell:(row)=><span
                className={`rounded-full px-2.5 py-1 text-[11px] font-black ${
                  row.status === 'present'
                    ? 'bg-emerald-50 text-emerald-700'
                    : row.status === 'late'
                    ? 'bg-amber-50 text-amber-700'
                    : row.status === 'absent'
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-sky-50 text-sky-700'
                }`}
              >
                {row.status === 'present'
                  ? 'حاضر'
                  : row.status === 'late'
                  ? 'متأخر'
                  : row.status === 'absent'
                  ? 'غائب'
                  : 'بعذر'}
              </span>},
              {id:'joinedAt',header:'وقت الانضمام',headerClassName:'pb-3',className:'py-3 text-slate-500',cell:(row)=>row.joinedAt ? new Date(row.joinedAt).toLocaleTimeString('ar-SA') : '—'},
              {id:'method',header:'طريقة الدخول',headerClassName:'pb-3',className:'py-3 text-slate-400',cell:(row)=>joinMethodLabel(row.joinedMethod) || '—'},
            ]}
          />
        </div>
      )}

      {/* Tab 4: xAPI Statements */}
      {activeTab === 'xapi' && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <XapiAuditLogViewer sessionId={report.sessionId} />
        </div>
      )}


      <ReportPrintSheet id="classroom-session-report-print">
        <div className="space-y-4">
          <header className="border-b pb-3">
            <p className="text-xs font-bold">المئة · تقرير الحصة التفاعلية</p>
            <p className="mt-1 break-words text-xl font-black">التقرير النهائي للحصة{subjectName ? ` · ${subjectName}` : ''}</p>
            <p className="mt-1 break-words text-sm">{[schoolName, className ? `فصل: ${className}` : '', report.durationMinutes !== null ? `المدة: ${report.durationMinutes} دقيقة` : ''].filter(Boolean).join(' · ')}</p>
          </header>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              ['المنضمون', `${report.roster.joined} من ${report.roster.expected}`],
              ['حاضر', report.roster.present],
              ['متأخر', report.roster.late],
              ['غائب', report.roster.absent],
              ['بعذر', report.roster.excused],
              ['الإجابات والدقة الخام', `${report.totals.responses} (${report.totals.responses ? overallAccuracy + '%' : '—'})`],
            ].map(([label, value]) => <div key={label} className="rounded-lg border p-2"><dt className="text-xs font-bold">{label}</dt><dd className="mt-1 text-base font-black">{value}</dd></div>)}
          </dl>
          {report.questions?.length ? (
            <section className="space-y-2">
              <p className="font-black">أداء الطلاب في كل سؤال</p>
              <PrintTable caption="أداء الطلاب في كل سؤال" columns={['السؤال', 'إجابات', 'صحيح', 'الدقة', 'توزيع الخيارات']} rows={report.questions.map(q => [`#${q.ordinal + 1}`, q.answered, q.correct, q.answered ? Math.round((q.correct / q.answered) * 100) + '%' : '—', Object.entries(q.distribution || {}).map(([optIdx, count]) => `خيار ${optionLabel(Number(optIdx))}: ${count}`).join(' · ') || '—'])} />
            </section>
          ) : null}
          {skillStats.length ? (
            <section className="space-y-2">
              <p className="font-black">خريطة المهارات</p>
              <PrintTable caption="خريطة المهارات" columns={['المهارة', 'الأسئلة', 'صحيح', 'الدقة']} rows={skillStats.map(skill => [skill.skillName, skill.totalQuestions, skill.correctCount, `${Math.round(skill.accuracy)}%`])} />
            </section>
          ) : null}
          <section className="space-y-2">
            <p className="font-black">سجل الحضور الرسمي للحصة ({report.attendance.length})</p>
            <PrintTable caption="سجل الحضور الرسمي للحصة" columns={['الطالب', 'حالة الحضور', 'وقت الانضمام', 'طريقة الدخول']} rows={report.attendance.map(row => [row.studentName || 'الاسم غير مسجل في التقرير', row.status === 'present' ? 'حاضر' : row.status === 'late' ? 'متأخر' : row.status === 'absent' ? 'غائب' : 'بعذر', row.joinedAt ? new Date(row.joinedAt).toLocaleTimeString('ar-SA') : '—', joinMethodLabel(row.joinedMethod) || '—'])} />
          </section>
        </div>
      </ReportPrintSheet>

      {/* Remedial Scheduler Modal */}
      <RemedialSchedulerModal
        isOpen={remedialModalOpen}
        onClose={() => setRemedialModalOpen(false)}
        skill={selectedSkillForRemedial}
        onConfirmSchedule={handleConfirmRemedial}
      />
    </section>
  );
};

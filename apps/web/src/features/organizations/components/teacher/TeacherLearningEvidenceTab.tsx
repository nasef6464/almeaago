import React from 'react';
import { BookOpenCheck, Loader2, Target } from 'lucide-react';
import type {
  LearningEvidenceReport,
  LearningEvidenceStatus,
} from '../../../learning/api/learning-client';
import { EVIDENCE_STATUS_LABELS } from '../../utils/teacherSkillsHelpers';

export { EVIDENCE_STATUS_LABELS };
export type LearningEvidenceSource = 'school_assessment' | 'platform_self_study';

export interface TeacherLearningEvidenceTabProps {
  evidenceSource: LearningEvidenceSource;
  setEvidenceSource: (source: LearningEvidenceSource) => void;
  evidenceSubjectId: string;
  setEvidenceSubjectFilter: (value: string) => void;
  evidenceSubjects: Array<[string, string]>;
  evidenceClassId: string;
  setEvidenceClassFilter: (value: string) => void;
  teacherClasses: Array<{ id: string; name: string }>;
  evidenceStatusFilter: LearningEvidenceStatus | '';
  setEvidenceStatusFilter: (value: LearningEvidenceStatus | '') => void;
  evidenceDays: number;
  setEvidenceDays: (days: number) => void;
  evidenceSearch: string;
  setEvidenceSearch: (value: string) => void;
  evidenceReport: LearningEvidenceReport | null;
  evidenceLoading: boolean;
  evidenceError: string;
  onRetryEvidence: () => void;
  evidencePage: number;
  evidenceLimit: number;
  onChangePage: (nextPage: number) => void;
}

export const TeacherLearningEvidenceTab: React.FC<TeacherLearningEvidenceTabProps> = ({
  evidenceSource,
  setEvidenceSource,
  evidenceSubjectId,
  setEvidenceSubjectFilter,
  evidenceSubjects,
  evidenceClassId,
  setEvidenceClassFilter,
  teacherClasses,
  evidenceStatusFilter,
  setEvidenceStatusFilter,
  evidenceDays,
  setEvidenceDays,
  evidenceSearch,
  setEvidenceSearch,
  evidenceReport,
  evidenceLoading,
  evidenceError,
  onRetryEvidence,
  evidencePage,
  evidenceLimit,
  onChangePage,
}) => (
  <div className="space-y-6 animate-fade-in" data-testid="teacher-learning-evidence">
    <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Target size={20} />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900">التعلم والجاهزية</h2>
            <p className="text-xs text-slate-500">متابعة مؤشرات إتقان الطلاب والشواهد الحقيقية للاختبارات المدرسية والدراسة الذاتية.</p>
          </div>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setEvidenceSource('school_assessment')}
            className={`rounded-lg px-3 py-1.5 text-xs font-black transition cursor-pointer ${
              evidenceSource === 'school_assessment'
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            اختبارات المدرسة
          </button>
          <button
            type="button"
            onClick={() => setEvidenceSource('platform_self_study')}
            className={`rounded-lg px-3 py-1.5 text-xs font-black transition cursor-pointer ${
              evidenceSource === 'platform_self_study'
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الدراسة الذاتية
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <select
          aria-label="المادة للتعلم والجاهزية"
          value={evidenceSubjectId}
          onChange={(event) => setEvidenceSubjectFilter(event.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        >
          {!evidenceSubjects.length && <option value="">لا توجد مادة مسندة</option>}
          {evidenceSubjects.map(([id, name], index) => (
            <option key={id} value={id}>{name || `المادة المسندة ${index + 1}`}</option>
          ))}
        </select>
        <select
          aria-label="فلتر الفصل للتعلم والجاهزية"
          value={evidenceClassId}
          onChange={(e) => setEvidenceClassFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        >
          <option value="">كل الفصول المسندة</option>
          {teacherClasses.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          aria-label="فلتر حالة الجاهزية"
          value={evidenceStatusFilter}
          onChange={(e) => setEvidenceStatusFilter(e.target.value as LearningEvidenceStatus | '')}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        >
          <option value="">كل الحالات (5 حالات)</option>
          <option value="ready">أداء مرتفع في العينة</option>
          <option value="developing">قيد التطور</option>
          <option value="support">يحتاج دعم</option>
          <option value="insufficient">شواهد غير كافية</option>
          <option value="unmeasured">غير مقاس</option>
        </select>
        <select
          aria-label="الفترة الزمنية"
          value={evidenceDays}
          onChange={(e) => setEvidenceDays(Number(e.target.value))}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        >
          <option value={7}>آخر 7 أيام</option>
          <option value={30}>آخر 30 يوماً</option>
          <option value={60}>آخر 60 يوماً</option>
          <option value={90}>آخر 90 يوماً</option>
        </select>
        <input
          type="search"
          aria-label="بحث عن طالب"
          value={evidenceSearch}
          onChange={(e) => setEvidenceSearch(e.target.value)}
          placeholder="بحث باسم الطالب..."
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
        />
      </div>

      {!evidenceSubjectId && (
        <p role="status" className="text-sm text-slate-600">تظهر شواهد الأداء عند إسناد مادة للمعلم في هذه المدرسة.</p>
      )}

      {evidenceReport && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 text-[11px] font-bold text-slate-600">
            <span>
              سياسة القياس: الحد الأدنى {evidenceReport.policy.minimumAnswers} إجابات · دعم &lt; {evidenceReport.policy.supportBelow}% · أداء مرتفع في العينة ≥ {evidenceReport.policy.readyFrom}%
            </span>
            <span>
              النتائج: {evidenceReport.filteredTotal} من {evidenceReport.total} طالب
            </span>
          </div>
          <p className="text-xs text-slate-600">الأرقام تصف شواهد الفترة المختارة، لا جميع مهارات هدف الاختبار ولا الجاهزية الرسمية.</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {(['ready', 'developing', 'support', 'insufficient', 'unmeasured'] as LearningEvidenceStatus[]).map((st) => (
              <div key={st} className={`rounded-2xl border p-3 ${EVIDENCE_STATUS_LABELS[st].badgeClass}`}>
                <div className="text-[11px] font-bold">{EVIDENCE_STATUS_LABELS[st].label}</div>
                <div className="mt-1 text-xl font-black">{evidenceReport.summary?.[st] ?? 0}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {evidenceLoading && (
        <div className="flex items-center justify-center gap-2 py-8 text-xs font-bold text-slate-500">
          <Loader2 size={16} className="animate-spin text-indigo-600" />
          <span>جاري تحميل شواهد التعلم...</span>
        </div>
      )}

      {!evidenceLoading && evidenceError && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">
          {evidenceError}
          <button type="button" onClick={onRetryEvidence} className="ms-2 rounded-lg border border-rose-200 bg-white px-3 py-2 font-bold">إعادة محاولة الشواهد</button>
        </div>
      )}

      {!evidenceLoading && !evidenceError && evidenceReport && evidenceReport.students.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
          <BookOpenCheck className="mx-auto text-slate-400 mb-2" size={32} />
          <p className="text-sm font-bold text-slate-600">لا توجد شواهد تعلم مطابقة للمرشحات الحالية.</p>
        </div>
      )}

      {!evidenceLoading && !evidenceError && evidenceReport && evidenceReport.students.length > 0 && (
        <div className="space-y-3">
          {evidenceReport.students.map((student) => (
            <div key={student.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">{student.name}</h3>
                  <p className="text-[11px] text-slate-500">{student.skillCount} مهارة مرصودة في العينة{student.skills.length < student.skillCount ? ` · المعروض ${student.skills.length} مهارة` : ''}</p>
                </div>
                <span className={`rounded-lg border px-2.5 py-0.5 text-xs font-black ${EVIDENCE_STATUS_LABELS[student.status].badgeClass}`}>
                  {EVIDENCE_STATUS_LABELS[student.status].label}
                </span>
              </div>
              {student.skills.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {student.skills.map((sk) => (
                    <span
                      key={sk.id}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${EVIDENCE_STATUS_LABELS[sk.status].badgeClass}`}
                    >
                      <span>{sk.name}</span>
                      <span>·</span>
                      <span>{sk.accuracy !== null ? `${sk.accuracy}%` : '—'}</span>
                      <span>({sk.questions}س)</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {evidenceReport && (evidencePage > 1 || evidencePage * evidenceLimit < evidenceReport.filteredTotal) && (
        <nav aria-label="صفحات شواهد التعلم" className="flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            disabled={evidencePage === 1}
            onClick={() => onChangePage(evidencePage - 1)}
            className="rounded-lg border px-3 py-1 disabled:opacity-50"
          >السابق</button>
          <button
            type="button"
            disabled={evidencePage * evidenceLimit >= evidenceReport.filteredTotal}
            onClick={() => onChangePage(evidencePage + 1)}
            className="rounded-lg border px-3 py-1 disabled:opacity-50"
          >التالي</button>
        </nav>
      )}
    </div>
  </div>
);

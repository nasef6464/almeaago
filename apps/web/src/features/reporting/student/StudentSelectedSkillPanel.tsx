import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Calendar, CheckCircle, FileText, Video, X } from 'lucide-react';
import { displayText } from './studentReportDomain';
import type { StudentAggregatedSkill, SkillRecommendation } from './studentReportTypes';

interface StudentSelectedSkillPanelProps {
  skill: StudentAggregatedSkill;
  recommendation?: SkillRecommendation | null;
  onClose?: () => void;
}

export const StudentSelectedSkillPanel: React.FC<StudentSelectedSkillPanelProps> = ({
  skill,
  recommendation,
  onClose,
}) => {
  const isWeak = skill.mastery < 50;

  const subjectLink = skill.pathId && skill.subjectId
    ? `/category/${encodeURIComponent(skill.pathId)}?subject=${encodeURIComponent(skill.subjectId)}`
    : '';
  const topicLink = subjectLink && skill.topicId ? `${subjectLink}&tab=skills&topic=${encodeURIComponent(skill.topicId)}` : '';
  const foundationLink = topicLink || (subjectLink ? `${subjectLink}&tab=skills` : '');
  const practiceLink = subjectLink ? `${subjectLink}&tab=questions` : '';
  const recheckLink = subjectLink ? `${subjectLink}&tab=tests` : '';
  const bookParams = new URLSearchParams({
    skillId: skill.skillId || skill.skill,
    skillName: skill.skill,
    source: 'reports',
  });
  if (skill.pathId) bookParams.set('pathId', skill.pathId);
  if (skill.subjectId) bookParams.set('subjectId', skill.subjectId);
  if (skill.parentSkill) bookParams.set('subjectName', skill.parentSkill);
  const bookSessionLink = `/book-session?${bookParams.toString()}`;

  return (
    <div
      data-testid="student-selected-skill-panel"
      className="mt-5 rounded-3xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-slate-900/90 p-5 sm:p-6 transition-all shadow-md animate-fade-in relative"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق تفاصيل المهارة"
          className="absolute top-4 left-4 p-1.5 rounded-xl bg-white/80 dark:bg-slate-800 hover:bg-white text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition"
        >
          <X size={18} />
        </button>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="rounded-full bg-white dark:bg-slate-800 border border-indigo-100 dark:border-indigo-900/60 px-3 py-1 text-xs font-black text-indigo-700 dark:text-indigo-300 shadow-2xs">
              تفاصيل المهارة ومصادر التأسيس
            </span>
            {skill.parentSkill && (
              <span className="rounded-full bg-indigo-100 dark:bg-indigo-950/70 px-3 py-1 text-xs font-black text-indigo-700 dark:text-indigo-300">
                {displayText(skill.parentSkill)}
              </span>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                isWeak
                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              مستوى الإتقان: {skill.mastery}%
            </span>
          </div>

          <h3 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white break-words">
            {displayText(skill.skill)}
          </h3>

          <div className="mt-2.5 flex flex-wrap gap-2 text-xs font-bold text-gray-600 dark:text-slate-300">
            <span className="rounded-lg bg-white dark:bg-slate-800 px-2.5 py-1 border border-slate-100 dark:border-slate-700">
              عدد الأدلة: {skill.totalEvidence}
            </span>
            <span className="rounded-lg bg-white dark:bg-slate-800 px-2.5 py-1 border border-slate-100 dark:border-slate-700">
              الأدلة: {skill.isReliable ? 'كافية للقياس' : 'قيد القياس الأولي'}
            </span>
            {skill.trend && (
              <span className="rounded-lg bg-white dark:bg-slate-800 px-2.5 py-1 border border-slate-100 dark:border-slate-700">
                الاتجاه: {skill.trend === 'improving' ? '📈 في تحسن' : skill.trend === 'declining' ? '📉 يحتاج تثبيت' : '➡️ مستقر'}
              </span>
            )}
          </div>

          <p className="mt-3 text-xs sm:text-sm leading-7 text-gray-600 dark:text-slate-300">
            {topicLink ? 'افتح موضوع التأسيس المرتبط بالمهارة لاستعراض موارده المتاحة، أو تدريبات واختبارات المادة.' : subjectLink ? 'لا يوجد موضوع تأسيس محدد لهذه المهارة؛ يمكنك استعراض تأسيس وتدريبات المادة واختباراتها.' : 'حدد المسار والمادة في التقرير لعرض مصادر تعلم محددة.'}
          </p>
        </div>

        <div className="grid w-full gap-2.5 sm:grid-cols-2 lg:w-auto lg:min-w-[520px]">
          {foundationLink || recommendation?.lessonLink ? <Link
            to={recommendation?.lessonLink || foundationLink}
            className="flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-800 p-3.5 text-xs sm:text-sm font-black text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-700 transition shadow-2xs"
          >
            <Video size={17} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>{recommendation?.lessonLink ? 'شرح التأسيس' : topicLink ? 'فتح موضوع التأسيس' : 'تأسيس المادة'}</span>
          </Link> : null}

          {practiceLink || recommendation?.quizLink ? <Link
            to={recommendation?.quizLink || practiceLink}
            className="flex items-center justify-center gap-2 rounded-2xl bg-white dark:bg-slate-800 p-3.5 text-xs sm:text-sm font-black text-amber-700 dark:text-amber-300 border border-amber-100 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-slate-700 transition shadow-2xs"
          >
            <FileText size={17} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{recommendation?.quizLink ? 'تدريب المهارة' : 'تدريبات المادة'}</span>
          </Link> : null}

          {recheckLink ? <Link
            to={recheckLink}
            className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 p-3.5 text-xs sm:text-sm font-black text-white transition shadow-xs"
          >
            <CheckCircle size={17} className="shrink-0" />
            <span>اختبارات المادة لإعادة القياس</span>
          </Link> : null}

          <Link
            to={bookSessionLink}
            className="flex items-center justify-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 hover:bg-violet-100 p-3.5 text-xs sm:text-sm font-black text-violet-700 transition shadow-2xs"
          >
            <Calendar size={17} className="shrink-0 text-violet-600" />
            <span>حجز حصة خاصة</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

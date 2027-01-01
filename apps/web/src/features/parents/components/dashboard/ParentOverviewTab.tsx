import React from 'react';
import { Copy, FileText, Loader2, MessageCircle, Send, Target, Zap } from 'lucide-react';
import type { NotificationPreferences } from '../../../notifications/api/notification-types';
import type { ParentChildSummary, ParentDashboard, ParentWeakSkill } from '../../api/parents-types';
import {
  formatParentDate,
  formatParentScore,
  describeParentSkillEvidence,
} from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentChildCard } from '../ParentChildCard';

interface ParentOverviewTabProps {
  data: ParentDashboard;
  preferences: NotificationPreferences | null;
  prefLoading: boolean;
  prefSaving: boolean;
  prefError: string;
  requestReportLoading: boolean;
  coachRecommendation: string;
  copiedCoach: boolean;
  priority: Array<{ child: ParentChildSummary; skill: ParentWeakSkill }>;
  onToggleWhatsappDigest: () => void;
  onRequestWeeklyReport: () => void;
  onCopyCoachRecommendation: () => void;
  onSelectChildForResults: (studentId: string) => void;
  onSelectChildForSkills: (studentId: string) => void;
}

export function ParentOverviewTab({
  data,
  preferences,
  prefLoading,
  prefSaving,
  prefError,
  requestReportLoading,
  coachRecommendation,
  copiedCoach,
  priority,
  onToggleWhatsappDigest,
  onRequestWeeklyReport,
  onCopyCoachRecommendation,
  onSelectChildForResults,
  onSelectChildForSkills,
}: ParentOverviewTabProps) {
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Quick Parent Tools: WhatsApp Weekly Digest & Request Report */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* WhatsApp Weekly Digest Card */}
        <div className="rounded-3xl border border-emerald-100 bg-emerald-50/50 p-5 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white font-black shadow-sm shrink-0">
                <MessageCircle size={22} />
              </div>
              <div>
                <h4 className="font-black text-slate-900 text-sm">ملخصات واتساب الأسبوعية</h4>
                <p className="text-xs text-slate-500 font-bold mt-0.5">
                  {prefLoading
                    ? 'جاري تحميل تفضيل الإشعارات...'
                    : preferences
                      ? 'تلقي تقرير فوري بنتائج واختبارات الأبناء أسبوعياً عبر واتساب (يتطلب رقم هاتف ومزود مهيأ).'
                      : 'تعذر تحميل تفضيل ملخصات واتساب من الخادم.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(preferences?.parentWhatsAppDigestEnabled)}
              aria-label="ملخصات واتساب الأسبوعية"
              disabled={prefLoading || prefSaving || !preferences}
              onClick={onToggleWhatsappDigest}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2 ${
                preferences?.parentWhatsAppDigestEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              } ${prefLoading || prefSaving || !preferences ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  preferences?.parentWhatsAppDigestEnabled ? 'translate-x-0' : '-translate-x-5'
                }`}
              />
            </button>
          </div>
          {prefError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
              {prefError}
            </div>
          ) : null}
        </div>

        {/* Immediate Report Request Card */}
        <div className="rounded-3xl border border-indigo-100 bg-indigo-50/50 p-5 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white font-black shadow-sm shrink-0">
              <FileText size={22} />
            </div>
            <div>
              <h4 className="font-black text-slate-900 text-sm">ملخص الأسبوع في الإشعارات</h4>
              <p className="text-xs text-slate-500 font-bold mt-0.5">
                يرسل ملخصًا لكل الأبناء المرتبطين؛ وعند كثرتهم يصل في أكثر من إشعار مختصر. لقراءة التفاصيل افتح تقرير الأسبوع.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestWeeklyReport}
            disabled={requestReportLoading}
            className="rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shrink-0 shadow-sm active:scale-95 transition-all"
          >
            {requestReportLoading ? <Loader2 size={14} className="animate-spin inline ml-1" /> : <Send size={14} className="inline ml-1" />}
            <span>طلب التقرير</span>
          </button>
        </div>
      </div>

      {/* Linked Children Cards */}
      <section className="space-y-3">
        <h2 className="text-base font-black text-slate-900">الأبناء المسجلون في المنصة</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.children.map((child) => (
            <ParentChildCard
              key={child.studentId}
              child={child}
              onResults={() => onSelectChildForResults(child.studentId)}
              onSkills={() => onSelectChildForSkills(child.studentId)}
            />
          ))}
        </div>
      </section>

      {/* Coach Recommended Message Card */}
      <section className="rounded-3xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500 text-white font-bold shrink-0">
              <Zap size={20} />
            </span>
            <div>
              <h3 className="text-sm font-black text-slate-900">رسالة الموجه والمدرب الموصى بها للابن</h3>
              <p className="text-xs text-slate-500 mt-0.5">خطوة توجيهية محددة يمكنك مشاركتها مع ابنك اليوم لدعمه وتشجيعه.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCopyCoachRecommendation}
            className="flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-black text-amber-900 hover:bg-amber-100/60 transition-all shadow-xs"
          >
            <Copy size={13} />
            <span>{copiedCoach ? 'تم النسخ بنجاح!' : 'نسخ الرسالة للابن'}</span>
          </button>
        </div>

        <div className="mt-4 rounded-2xl bg-white p-4 border border-amber-100 text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
          « {coachRecommendation} »
        </div>
      </section>

      {/* Follow-up Plan */}
      <section data-testid="parent-follow-up-plan" className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
        <div className="flex items-start gap-2 border-b border-slate-100 pb-4">
          <Target size={20} className="mt-0.5 text-amber-600" />
          <div>
            <h2 className="text-base font-black text-slate-900">خطة متابعة ولي الأمر والتدخلات المعتمدة</h2>
            <p className="mt-1 text-xs font-bold leading-6 text-slate-500">
              ترتيب مبني على الشواهد التعليمية المتاحة للابن المرتبط فقط. لا يحدد الجاهزية للاختبار قبل اكتمال القياس.
            </p>
          </div>
        </div>

        {priority.length ? (
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {priority.map(({ child, skill }, index) => {const evidence=describeParentSkillEvidence(skill);return (
              <div key={child.studentId + ":" + skill.pathId + ":" + skill.subjectId + ":" + skill.skillId} className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black text-amber-900">{child.name}</div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-black text-amber-800 border border-amber-200">
                    الخطوة {index + 1}
                  </span>
                </div>
                <div className="mt-2 font-black text-slate-900 text-sm">{skill.skillName}</div>
                <div className="mt-2 text-2xl font-black text-amber-800">{evidence.measured?formatParentScore(skill.mastery):evidence.label}</div>
                <p className="mt-2 text-xs font-bold leading-6 text-slate-600">{evidence.action}</p>
                <div className="mt-3 pt-2 border-t border-amber-200/50 text-[10px] font-black text-amber-800">
                  الدليل الحالي: {skill.evidenceCount} شاهد · آخر قياس: {formatParentDate(skill.lastEvidenceAt)}
                </div>
              </div>
            );})}
          </div>
        ) : data.children.some((child) => !child.hasLearningEvidence) ? (
          <div className="mt-5 rounded-2xl bg-slate-50 p-5 text-xs sm:text-sm font-bold text-slate-600">
            بيانات غير كافية عن مهارات هذا الطالب بعد — فلا يمكن الحكم على مستوى الإتقان.
          </div>
        ) : (
          <div className="mt-5 rounded-2xl bg-emerald-50 p-5 text-xs sm:text-sm font-bold text-emerald-700">
            لا توجد مهارات تستوفي شرط المتابعة في الشواهد المتاحة حاليًا. لا يعني ذلك قياس كل المهارات أو الجاهزية للاختبار.
          </div>
        )}
      </section>
    </div>
  );
}

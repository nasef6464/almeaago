import { questionDifficultyLabel } from '../../../../../shared/questionDifficulty';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { questionFactoryCreateHref } from '../../../../questionbank/utils/questionFactoryNavigation';
import { TrainerQuestionReview } from './TrainerQuestionReview';
import { Copy, Eye, Loader2, Plus, Trash2 } from 'lucide-react';
import { TruncationNotice } from '../../../../../shared/components/TruncationNotice';
import { WindowedList } from '../../../../../shared/components/WindowedList';
import { useTrainerDashboard } from '../TrainerDashboardContext';
import { QuestionRichContent } from '../../../../../shared/components/QuestionRichContent';
import { pathPresentation } from '../../../../../shared/questionPresentation';

export function TrainerQuestionsTab() {
  const [continuous, setContinuous] = useState(false);
  // The trainer bank can hold up to 1000 loaded summaries; WindowedList
  // reveals rich-content cards in pages instead of mounting them all.
  const { user, taxonomy, showToast, showError, trainerScope, questions, questionsLoading, questionsTruncated, reviewNotesById, setReviewNotesById, selectedPathId, selectedSubjectId, handleReviewerDecision, toggleQuestionStatus, handleOpenQuestionPreview, handleDeleteQuestion, loadQuestions } = useTrainerDashboard();

  return (
    <div className="mt-6 space-y-6">
      {questionsTruncated ? <TruncationNotice shown={questions.length} label="الأسئلة" /> : null}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">بنك الأسئلة والتمارين للمدرب</h2>
          <p className="text-xs text-slate-500 mt-0.5">أسئلتك التدريبية المسجلة مع المعاينة الحقيقية وإرسال المراجعة.</p>
        </div>
        {trainerScope?.permissions.manageQuestions && <Link
          to={questionFactoryCreateHref(selectedPathId,selectedSubjectId)}
          className="flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm"
        >
          <Plus size={16} /> إضافة سؤال جديد
        </Link>}
      </div>

      <div role="group" aria-label="طريقة عرض بنك الأسئلة" className="flex flex-wrap gap-2 rounded-xl border bg-white p-3">
        <button type="button" aria-pressed={!continuous} className="rounded-lg border px-3 py-2 text-sm font-bold" onClick={()=>{ if(continuous) loadQuestions(); setContinuous(false); }}>عرض القائمة</button>
        <button type="button" aria-pressed={continuous} className="rounded-lg border px-3 py-2 text-sm font-bold" onClick={()=>setContinuous(true)}>عرض المراجعة المتتابعة</button>
      </div>
      {continuous ? <TrainerQuestionReview key={user?.id}/> : questionsLoading ? (
        <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
          <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الأسئلة...
        </div>
      ) : questions.length === 0 ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
          لا توجد أسئلة مسندة لك حتى الآن.
        </div>
      ) : (
        <div className="space-y-3">
          <WindowedList items={questions}>{(q) => (
            <div
              key={q.id}
              className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <QuestionRichContent as="div" className="text-sm font-bold text-slate-900 leading-relaxed" value={q.text || q.questionCode} presentation={pathPresentation(q.learnerPresentation,q.pathCode||taxonomy?.paths.find(p=>p.id===q.pathId)?.code||'')} />
                <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-bold text-slate-500">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5" dir="ltr">{q.questionCode}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5">
                    صعوبة: {questionDifficultyLabel(q.difficulty)}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5">الإصدار {q.currentVersion}</span>
                  {q.assignedTeacherId === user?.id ? (
                    <span className="rounded-md bg-sky-50 px-2 py-0.5 text-sky-800">مؤلف مكلف</span>
                  ) : null}
                  {q.assignedReviewerId === user?.id ? (
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-800">مراجع علمي مكلف</span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                {q.workflowStatus === 'approved' ? (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 border border-emerald-100">
                    معتمد
                  </span>
                ) : q.assignedReviewerId === user?.id &&
                  q.assignedTeacherId !== user?.id &&
                  trainerScope?.permissions.canPublish ? (
                  q.workflowStatus === 'pending_review' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        aria-label={`ملاحظة مراجعة ${q.questionCode}`}
                        placeholder="سبب الإرجاع أو ملاحظة المراجع..."
                        value={reviewNotesById[q.id] || ''}
                        onChange={(e) => setReviewNotesById((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        className="w-44 rounded-lg border bg-white px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReviewerDecision(q, 'rejected')}
                        className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-black text-amber-800 border border-amber-200 hover:bg-amber-100"
                      >
                        إرجاع للتعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewerDecision(q, 'approved')}
                        className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-black text-white hover:bg-emerald-700"
                      >
                        اعتماد أكاديمي
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-700">
                      بانتظار إرسال المؤلف ({q.workflowStatus})
                    </span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleQuestionStatus(q)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-black border transition-colors ${
                      q.workflowStatus === 'rejected'
                        ? 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100'
                        : q.workflowStatus === 'pending_review'
                          ? 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {q.workflowStatus === 'rejected'
                      ? 'مرفوض (إعادة للمراجعة)'
                      : q.workflowStatus === 'pending_review'
                        ? 'قيد المراجعة (سحب)'
                        : 'مسودة (إرسال للمراجعة)'}
                  </button>
                )}

                <div className="flex items-center gap-1 border-r border-slate-200 pr-2 mr-1">
                  <button
                    type="button"
                    onClick={() => {
                      const value = q.text || q.questionCode;
                      if (!navigator.clipboard?.writeText) {
                        showError(null, 'الحافظة غير متاحة في هذا المتصفح.');
                        return;
                      }
                      void navigator.clipboard
                        .writeText(value)
                        .then(() => showToast('✅ تم نسخ نص السؤال إلى الحافظة'))
                        .catch(() => showError(null, 'تعذر نسخ نص السؤال إلى الحافظة.'));
                    }}
                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                    title="نسخ"
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenQuestionPreview(q)}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                    title="معاينة"
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(q)}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    title="أرشفة"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          )}</WindowedList>
        </div>
      )}
    </div>
  );
}

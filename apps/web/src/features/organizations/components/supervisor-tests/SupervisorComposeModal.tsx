import { useEffect, useRef } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorComposeModal() {
  const { composeModalOpen, setComposeModalOpen, taxonomyLoading, composePathId, setComposePathId, composeSubjectId, setComposeSubjectId, composeCount, setComposeCount, composeDuration, setComposeDuration, composeDifficulty, setComposeDifficulty, composeTitle, setComposeTitle, composeKind, composeFeedbackMode, setComposeFeedbackMode, composeTargetClass, setComposeTargetClass, availableComposeQuestions, selectedComposeQuestionIds, setSelectedComposeQuestionIds, composeQuestionsLoading, composeError, savingCompose, pathOptions, teacherHasNoAssignment, composeFilteredSubjects, handleComposeSave, classes, roleMode, directSchoolDraft } = useSupervisorTestsModel();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (composeModalOpen && dialog && !dialog.open) dialog.showModal();
  }, [composeModalOpen]);
  return (
    <>
      {/* 5. COMPOSE TEST MODAL */}
      {composeModalOpen && (
        <dialog ref={dialogRef} aria-labelledby="school-compose-title"
          onCancel={e => { e.preventDefault(); if (!savingCompose) setComposeModalOpen(false); }}
          className="m-auto w-[calc(100%-2rem)] max-w-2xl max-h-[calc(100dvh-2rem)] overflow-hidden rounded-3xl bg-white text-right shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm">
          <div className="flex max-h-[calc(100dvh-2rem)] flex-col animate-scale-in">
            <div className="shrink-0 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">تجهيز الاختبار المركزي المعتمد</span>
                <h3 id="school-compose-title" className="text-base font-black truncate max-w-sm">{composeTitle}</h3>
              </div>
              <button type="button" aria-label="إغلاق تجهيز الاختبار" disabled={savingCompose} onClick={() => setComposeModalOpen(false)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 min-h-0 overflow-y-auto">
              {composeError ? (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                  {composeError}
                </div>
              ) : null}

              {teacherHasNoAssignment ? (
                <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                  لا يوجد إسناد مادة لحسابك في هذه المدرسة، فلا يمكن إنشاء اختبار أو اختيار أسئلة من بنك الأسئلة. تواصل مع إدارة المدرسة لإسناد مادة وفصل إليك أولًا.
                </div>
              ) : null}

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">عنوان الاختبار</label>
                <input
                  type="text"
                  aria-label="عنوان الاختبار المركب"
                  value={composeTitle}
                  onChange={(e) => setComposeTitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المسار التعليمي</label>
                  <select
                    aria-label="المسار التعليمي للاختبار"
                    value={composePathId}
                    disabled={taxonomyLoading}
                    onChange={(e) => {
                      setComposePathId(e.target.value);
                      setComposeSubjectId('');
                    }}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">{taxonomyLoading ? 'جارٍ تحميل المسارات...' : 'اختر المسار'}</option>
                    {pathOptions.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المادة الدراسية</label>
                  <select
                    aria-label="المادة الدراسية للاختبار"
                    value={composeSubjectId}
                    disabled={!composePathId || taxonomyLoading}
                    onChange={(e) => setComposeSubjectId(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">اختر المادة</option>
                    {composeFilteredSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!directSchoolDraft && <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">الفصل المستهدف</label>
                  <select
                    aria-label="الفصل المستهدف للاختبار"
                    value={composeTargetClass}
                    onChange={(e) => setComposeTargetClass(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">بدون توجيه فوري لفصل محدد</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>}

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">مستوى الصعوبة</label>
                  <select
                    aria-label="مستوى صعوبة الاختبار"
                    value={composeDifficulty}
                    onChange={(e) => setComposeDifficulty(e.target.value as 'all' | 'easy' | 'medium' | 'hard')}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">كل المستويات</option>
                    <option value="medium">متوسط</option>
                    <option value="easy">سهل</option>
                    <option value="hard">صعب</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">عدد الأسئلة المستهدفة</label>
                  <div className="flex gap-1.5">
                    {[5, 10, 15, 20, 30].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setComposeCount(num)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                          composeCount === num ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المدة الزمنية (دقيقة)</label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={composeDuration}
                    onChange={(e) => setComposeDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {composeKind === 'drill' && (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3 space-y-2">
                  <label htmlFor="school-practice-feedback" className="text-xs font-black text-slate-800">التغذية الراجعة</label>
                  <select id="school-practice-feedback" value={composeFeedbackMode}
                    onChange={e => setComposeFeedbackMode(e.target.value === 'after_answer' ? 'after_answer' : 'after_submission')}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold">
                    <option value="after_submission">عرض الحل والشرح بعد التسليم</option>
                    <option value="after_answer">عرض الحل والشرح بعد كل إجابة</option>
                  </select>
                  {composeFeedbackMode === 'after_answer' && <p className="text-xs font-bold text-slate-700">تُحتسب الإجابة الأولى ولا يمكن تغييرها بعد ظهور الحل.</p>}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between font-black text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    الأسئلة المعتمدة المتاحة ({availableComposeQuestions.length})
                  </span>
                  <span className="text-indigo-700">تم اختيار {selectedComposeQuestionIds.length} سؤال</span>
                </div>
                {composeQuestionsLoading ? (
                  <p role="status" className="text-slate-500 font-bold">جارٍ تحميل الأسئلة المعتمدة من الخادم…</p>
                ) : availableComposeQuestions.length === 0 ? (
                  <p className="text-amber-800 font-bold">لا توجد أسئلة معتمدة متاحة لهذه المادة حاليًا.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {availableComposeQuestions.map((q) => {
                      const checked = selectedComposeQuestionIds.includes(q.id);
                      return (
                        <label key={q.id} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedComposeQuestionIds((prev) =>
                                prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id],
                              )
                            }
                            className="mt-0.5 rounded text-indigo-600"
                          />
                          <span className="min-w-0 flex-1 font-bold text-slate-800">
                            <span className="text-indigo-700 font-mono ml-1">{q.questionCode}</span>
                            {q.text || 'سؤال مصور'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button type="button" disabled={savingCompose} onClick={() => setComposeModalOpen(false)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleComposeSave()}
                disabled={savingCompose || teacherHasNoAssignment || selectedComposeQuestionIds.length === 0}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingCompose ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>{directSchoolDraft ? 'حفظ مسودة' : roleMode === 'teacher' ? 'حفظ وإرسال للمراجعة' : 'اعتماد ونشر الاختبار بالمدرسة'}</span>
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

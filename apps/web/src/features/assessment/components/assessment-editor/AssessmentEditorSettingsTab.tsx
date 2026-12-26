import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorSettingsTab() {
  const { p, command, activeTab, setActiveTab, version, setVersion, saving, writeUncertain, save } = useAssessmentEditorModel();

  const isPractice = version.kind === 'normal' && version.normalMode === 'practice';
  const immediateFeedback = isPractice && version.practiceFeedbackMode === 'after_answer';

  return (
    <>
      {activeTab === 'settings' ? (
        <section className="grid gap-4 lg:grid-cols-2">
          {/* Timing & Scoring */}
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">الوقت والدرجات</h2>

            <div>
              <label className="block text-xs font-bold text-gray-700">الوقت الإجمالي للاختبار (بالدقائق)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={Math.round((version.timeLimitSeconds || 3600) / 60)}
                onChange={(e) =>
                  setVersion((v) => ({ ...v, timeLimitSeconds: Number(e.target.value) * 60 }))
                }
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
              />
              <p className="mt-1 text-[11px] text-gray-400">
                في الاختبارات المحاكية ذات الأقسام المستقلة، يُحسب الوقت الإجمالي من مجموع أوقات الأقسام.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700">درجة النجاح (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={version.passingScore}
                  onChange={(e) => setVersion((v) => ({ ...v, passingScore: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700">الحد الأقصى للمحاولات</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={version.maxAttempts}
                  onChange={(e) => setVersion((v) => ({ ...v, maxAttempts: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                />
              </div>
            </div>
          </div>

          {/* Question Behavior & Display Policies */}
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">سلوك الأسئلة وعرض النتائج</h2>

            <div className="space-y-3 pt-1">
              {isPractice ? (
                <label className="block rounded-2xl border p-3 text-xs font-bold text-gray-800">
                  <span>التغذية الراجعة</span>
                  <select
                    aria-label="التغذية الراجعة"
                    value={version.practiceFeedbackMode ?? 'after_submission'}
                    onChange={(e) => setVersion((v) => ({ ...v, practiceFeedbackMode: e.target.value === 'after_answer' ? 'after_answer' : 'after_submission' }))}
                    className="mt-2 w-full rounded-xl border bg-white p-2 text-sm"
                  >
                    <option value="after_submission">بعد التسليم</option>
                    <option value="after_answer">أثناء التدريب</option>
                  </select>
                  {immediateFeedback ? <p className="mt-2 text-gray-600">تُحتسب الإجابة الأولى ولا يمكن تغييرها بعد حفظها. يظهر الحل والشرح حسب خيارات العرض أدناه.</p> : null}
                </label>
              ) : null}
              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>{immediateFeedback ? 'إظهار الإجابة الصحيحة بعد حفظ كل إجابة' : 'إظهار الإجابات الصحيحة بعد التسليم'}</span>
                <input
                  type="checkbox"
                  checked={version.showAnswers}
                  onChange={(e) => setVersion((v) => ({ ...v, showAnswers: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>ترتيب عشوائي للأسئلة في كل محاولة (Shuffle Questions)</span>
                <input
                  type="checkbox"
                  checked={version.randomizeQuestions}
                  onChange={(e) => setVersion((v) => ({ ...v, randomizeQuestions: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>ترتيب عشوائي للخيارات (Shuffle Options)</span>
                <input
                  type="checkbox"
                  checked={version.randomizeOptions}
                  onChange={(e) => setVersion((v) => ({ ...v, randomizeOptions: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>{immediateFeedback ? 'إظهار التفسيرات والشروحات بعد حفظ كل إجابة' : 'إظهار التفسيرات والشروحات بعد انتهاء الاختبار'}</span>
                <input
                  type="checkbox"
                  checked={version.showExplanations}
                  onChange={(e) => setVersion((v) => ({ ...v, showExplanations: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>إظهار تقرير النتيجة والتفاصيل للطالب فوراً</span>
                <input
                  type="checkbox"
                  checked={version.showResultsReport}
                  onChange={(e) => setVersion((v) => ({ ...v, showResultsReport: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>السماح بمراجعة الأسئلة وتحديدها للمراجعة (Flag for Review)</span>
                <input
                  type="checkbox"
                  checked={version.allowQuestionReview}
                  onChange={(e) => setVersion((v) => ({ ...v, allowQuestionReview: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border p-3 text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50">
                <span>إلزام الطالب بالإجابة قبل الانتقال للسؤال التالي</span>
                <input
                  type="checkbox"
                  checked={version.requireAnswerBeforeNext}
                  onChange={(e) => setVersion((v) => ({ ...v, requireAnswerBeforeNext: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>
            </div>

            <div className="pt-4 flex justify-between border-t">
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
              >
                السابق
              </button>
              <button
                type="button"
                disabled={saving || writeUncertain}
                onClick={() => void save(!command && !p.schoolDraftSchoolId)}
                className="rounded-xl bg-amber-500 px-6 py-2.5 text-xs font-black text-slate-950 shadow-xs hover:bg-amber-400 disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : p.schoolDraftSchoolId ? 'حفظ المسودة' : command ? 'احفظ هذه المسودة' : p.isAdmin ? 'حفظ ونشر الاختبار الآن' : 'حفظ وإرسال للمراجعة'}
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

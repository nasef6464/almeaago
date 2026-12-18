import { workflowActionFor } from '../supervisorTestsManagerLogic';
import { Award, CheckCircle2, ClipboardList, Dumbbell, Loader2, RefreshCw, X } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsModals() {
  const { feedback, createModalOpen, setCreateModalOpen, composeModalOpen, setComposeModalOpen, taxonomyLoading, composePathId, setComposePathId, composeSubjectId, setComposeSubjectId, composeCount, setComposeCount, composeDuration, setComposeDuration, composeDifficulty, setComposeDifficulty, composeTitle, setComposeTitle, setComposeKind, composeTargetClass, setComposeTargetClass, availableComposeQuestions, selectedComposeQuestionIds, setSelectedComposeQuestionIds, composeQuestionsLoading, composeError, savingCompose, pathOptions, teacherHasNoAssignment, composeFilteredSubjects, handleComposeSave, previewQuiz, setPreviewQuiz, assignQuiz, setAssignQuiz, selectedClassIds, setSelectedClassIds, dueDate, setDueDate, maxAttempts, setMaxAttempts, message, setMessage, savingAssign, handleOpenAssign, handleSaveAssign, workflowBusyId, workflowConfirm, setWorkflowConfirm, schoolPublishExam, setSchoolPublishExam, schoolPublishClasses, setSchoolPublishClasses, schoolPublishBusy, schoolPublishError, schoolPublishDialogRef, supervisorPublishLoading, schoolPublishOptions, runWorkflowAction, confirmSchoolPublish, classes, roleMode, directSchoolDraft } = useSupervisorTestsModel();

  return (
    <>
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold text-indigo-300">معاينة بنية الاختبار والأسئلة</span>
                <h3 className="text-base font-black truncate max-w-md">{previewQuiz.title}</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  رمز: {previewQuiz.code} · المدة: {previewQuiz.durationMinutes ?? 'غير محددة'} دقيقة · {previewQuiz.totalQuestions ?? 'غير متاح'} سؤالاً · الفصل: {previewQuiz.className || 'غير مستهدف لفصل'}
                </p>
              </div>
              <button onClick={() => setPreviewQuiz(null)} className="rounded-xl p-2 hover:bg-white/10 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-2xl p-4">
                <div className="text-xs font-bold text-indigo-950">
                  <p className="font-black text-sm">نموذج أسئلة الاختبار المعتمد</p>
                  <p className="text-indigo-600 mt-0.5">الأسئلة مستخرجة مباشرة من بنك الأسئلة المعتمد ومطابقة للمعايير الوزارية.</p>
                </div>
                <button
                  onClick={() => {
                    setPreviewQuiz(null);
                    handleOpenAssign(previewQuiz);
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 shrink-0 cursor-pointer"
                >
                  توجيه الاختبار للفصول ←
                </button>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-black text-gray-700">عينة من الأسئلة المعتمدة في هذا النموذج:</h4>
                {(previewQuiz.sampleQuestions || []).map((q) => (
                  <div key={q.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-indigo-700">السؤال #{q.number}</span>
                      <span className="rounded-md bg-white border border-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                        مهارة: {q.skill}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-gray-900 leading-relaxed">{q.text}</p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {q.options.map((opt, oIdx) => (
                        <div
                          key={oIdx}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                            oIdx === q.correctIndex
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                              : 'bg-white border-gray-200 text-gray-700'
                          }`}
                        >
                          <span className="font-bold text-gray-400 ml-1.5">[{['أ', 'ب', 'ج', 'د'][oIdx]}]</span>
                          {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setPreviewQuiz(null)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. ASSIGNMENT & QUICK SETTINGS MODAL */}
      {assignQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">توجيه الاختبار والإعدادات السريعة</span>
                <h3 className="text-base font-black truncate max-w-xs">{assignQuiz.title}</h3>
              </div>
              <button onClick={() => setAssignQuiz(null)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {feedback && !feedback.startsWith("✅") ? <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{feedback}</div> : null}
              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">الفصول الدراسية المستهدفة</label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto border border-gray-100 p-2.5 rounded-xl bg-gray-50">
                  {classes.length > 0 ? classes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedClassIds.includes(c.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedClassIds((prev) => [...prev, c.id]);
                          else setSelectedClassIds((prev) => prev.filter((id) => id !== c.id));
                        }}
                        className="rounded text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  )) : (
                    <span className="text-[11px] text-gray-400 col-span-2">لا توجد فصول متاحة.</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">مدة الاختبار من إعداداته الأصلية (دقيقة)</label>
                  <input
                    type="number"
                    min="10"
                    max="180"
                    value={assignQuiz.durationMinutes ?? ''}
                    placeholder="حسب إعداد الاختبار"
                    disabled
                    aria-label="مدة الاختبار من إعداداته الأصلية"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">الحد الأقصى للمحاولات</label>
                  <select
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={1}>محاولة واحدة فقط</option>
                    <option value={2}>محاولتان (موصى به)</option>
                    <option value={3}>3 محاولات</option>
                    <option value={5}>مفتوح للتدريب (5 محاولات)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">تاريخ ووقت الاستحقاق (إغلاق الاختبار)</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">
                  {roleMode === 'teacher' ? 'رسالة المعلم للطلاب (تظهر مع التكليف)' : 'رسالة المشرف للطلاب (تظهر مع التكليف)'}
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="مثال: عزيزي الطالب، هذا اختبار موجه لقياس تقدمك في مهارات الوحدة، نأمل الحل بدقة..."
                  rows={3}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs focus:border-indigo-500 focus:outline-none font-medium"
                />
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setAssignQuiz(null)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
                إلغاء
              </button>
              <button
                onClick={handleSaveAssign}
                disabled={savingAssign}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingAssign ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                <span>حفظ التكليف للطلاب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. CREATE ASSESSMENT TYPE SELECTION MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl text-right animate-scale-in">
            <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
              <div>
                <h2 className="text-lg font-black">منشئ الاختبارات المدرسية المعتمد</h2>
                <p className="mt-1 text-xs text-white/80">اختبار تخصصي أو محاكي إلكتروني أو تدريب علاجي</p>
              </div>
              <button onClick={() => setCreateModalOpen(false)} className="rounded-lg p-2 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 p-6">
              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('اختبار تخصصي بالمواصفات من بنك الأسئلة');
                  setComposeKind('normal');
                  setComposeModalOpen(true);
                }}
                className="w-full rounded-2xl border-2 border-indigo-200 bg-indigo-50/80 p-4 text-right transition-all hover:bg-indigo-100 group cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-black text-white">موصى به</span>
                  <ClipboardList className="text-indigo-600 group-hover:scale-110 transition-transform" />
                </div>
                <p className="font-black text-sm text-indigo-950 mt-1">إنشاء بالمواصفات من بنك الأسئلة المعتمد</p>
                <p className="text-xs text-indigo-700 mt-1">سحب أسئلة معتمدة بحسب المادة والمهارة ومستوى الصعوبة</p>
              </button>

              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('تدريب علاجي مكثف - فصول المستهدفين');
                  setComposeKind('drill');
                  setComposeModalOpen(true);
                }}
                className="flex w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/80 p-4 text-right hover:bg-emerald-100 transition-all group cursor-pointer"
              >
                <Dumbbell className="text-emerald-600 group-hover:scale-110 transition-transform" />
                <div>
                  <p className="font-black text-sm text-emerald-950">تدريب / اختبار علاجي مخصص</p>
                  <p className="text-xs text-emerald-700">لفصل أو طالب أو مجموعة لمعالجة الفجوات والمهارات المتدنية</p>
                </div>
              </button>

              {roleMode !== 'teacher' ? (
                <button
                  onClick={() => {
                    setCreateModalOpen(false);
                    setComposeTitle('اختبار محاكي قياس الشامل - مرحلي');
                    setComposeKind('mock');
                    setComposeModalOpen(true);
                  }}
                  className="flex w-full items-center gap-4 rounded-2xl border-2 border-violet-200 bg-violet-50/80 p-4 text-right hover:bg-violet-100 transition-all group cursor-pointer"
                >
                  <Award className="text-violet-600 group-hover:scale-110 transition-transform" />
                  <div>
                    <p className="font-black text-sm text-violet-950">محاكي قياس وطني (قدرات / تحصيلي / نافس)</p>
                    <p className="text-xs text-violet-700">أقسام متعددة مع زمن قياسي وقفل صارم للأقسام</p>
                  </div>
                </button>
              ) : null}
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setCreateModalOpen(false)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. COMPOSE TEST MODAL */}
      {composeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">تجهيز الاختبار المركزي المعتمد</span>
                <h3 className="text-base font-black truncate max-w-sm">{composeTitle}</h3>
              </div>
              <button onClick={() => setComposeModalOpen(false)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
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

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setComposeModalOpen(false)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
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
        </div>
      )}
      {schoolPublishExam && (
        <dialog
          ref={schoolPublishDialogRef}
          aria-labelledby="school-publish-title"
          onCancel={e => { e.preventDefault(); if (!schoolPublishBusy) setSchoolPublishExam(null); }}
          className="m-auto max-h-[85vh] w-11/12 max-w-md space-y-4 overflow-y-auto rounded-3xl bg-white p-6 text-right shadow-2xl backdrop:bg-black/50"
        >
            <h3 id="school-publish-title" className="text-base font-black">نشر للفصول: {schoolPublishExam.title}</h3>
            <p className="text-sm text-slate-700">اختَر الفصول. بعد التأكيد سيظهر الاختبار لطلاب الفصول المحددة فقط.</p>
            <fieldset disabled={schoolPublishBusy} className="space-y-2">
              <legend className="mb-2 text-sm font-bold">الفصول المستهدفة</legend>
              {supervisorPublishLoading ? <p role="status" className="text-sm">جاري تحميل الفصول المتاحة…</p> : schoolPublishOptions.length === 0 ? <p className="text-sm">لا توجد فصول متاحة لهذا الاختبار.</p> : schoolPublishOptions.map(c => (
                <label key={c.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                  <input type="checkbox" checked={schoolPublishClasses.includes(c.id)} onChange={e => {
                    const checked = e.target.checked;
                    setSchoolPublishClasses(ids => checked ? [...ids, c.id] : ids.filter(id => id !== c.id));
                  }} />
                  {c.name}
                </label>
              ))}
            </fieldset>
            {schoolPublishError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">{schoolPublishError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={schoolPublishBusy} onClick={() => setSchoolPublishExam(null)} className="rounded-xl border px-4 py-2 text-sm">إلغاء</button>
              <button type="button" disabled={schoolPublishBusy || schoolPublishClasses.length === 0} onClick={() => void confirmSchoolPublish()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{schoolPublishBusy ? 'جارٍ النشر…' : 'تأكيد النشر'}</button>
            </div>
        </dialog>
      )}

      {/* Workflow confirmation: names the exact effect before it happens */}
      {workflowConfirm && workflowActionFor(workflowConfirm.workflowStatus) ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-label="تأكيد تغيير حالة الاختبار" className="w-full max-w-md rounded-3xl bg-white p-6 text-right shadow-2xl">
            <h3 className="text-base font-black text-gray-900">
              {workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}: {workflowConfirm.title}
            </h3>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-600">
              {workflowActionFor(workflowConfirm.workflowStatus)?.confirmText}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWorkflowConfirm(null)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void runWorkflowAction(workflowConfirm)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {workflowBusyId === workflowConfirm.id
                  ? 'جارٍ التنفيذ…'
                  : `تأكيد ${workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

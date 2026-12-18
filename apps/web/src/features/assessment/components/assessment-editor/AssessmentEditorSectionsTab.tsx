import { ArrowRight, Plus, Trash2, Sparkles, Clock } from 'lucide-react';
import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorSectionsTab() {
  const { p, activeTab, setActiveTab, version, sections, setSections, questions, setError, subjects, autoGenSectionId, setAutoGenSectionId, cancelAutoGeneration, generateTahsiliSections, generateQudratSections } = useAssessmentEditorModel();

  return (
    <>
      {activeTab === 'sections' ? (
        <section className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <h2 className="text-lg font-black text-gray-900">أقسام الاختبار والمؤقت الزمني</h2>
              <p className="text-xs text-gray-500 mt-1">
                يمكن تشغيل الاختبار كقسم واحد موحد، أو تقسيمه إلى عدة أقسام مستقلة بمؤقت زمني لكل قسم (كما في قياس).
              </p>
            </div>

            {/* One-Click Qiyas Templates */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={generateTahsiliSections}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 shadow-2xs"
              >
                <Sparkles size={16} /> توليد أقسام محاكي التحصيلي (4 أقسام)
              </button>
              <button
                type="button"
                onClick={generateQudratSections}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-black text-violet-700 hover:bg-violet-100 shadow-2xs"
              >
                <Sparkles size={16} /> توليد أقسام محاكي القدرات (5 أقسام)
              </button>
              <button
                type="button"
                onClick={() =>
                  setSections((s) => [
                    ...s,
                    {
                      id: crypto.randomUUID(),
                      title: `القسم ${s.length + 1}`,
                      subjectId: version.subjectId,
                      sortOrder: s.length + 1,
                      timeLimitSeconds: 1500, // 25 min default
                      domain: 'general',
                      strictLock: version.kind === 'mock' && version.mockPresentationMode !== 'flexible',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:bg-slate-800"
              >
                <Plus size={16} /> إضافة قسم مخصص
              </button>
            </div>
          </div>

          {/* Sections List */}
          {sections.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-gray-500">
              لا توجد أقسام مخصصة حالياً. سيعامل الاختبار كقسم عام واحد خاضع للوقت الكلي. يمكنك الضغط على أحد أزرار
              التوليد التلقائي لقياس أعلاه لإنشاء الأقسام فوراً.
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id || idx}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition hover:bg-slate-50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 font-black text-xs text-white">
                        {idx + 1}
                      </span>
                      <input
                        value={sec.title}
                        onChange={(e) =>
                          setSections((all) =>
                            all.map((item, j) => (j === idx ? { ...item, title: e.target.value } : item))
                          )
                        }
                        placeholder="عنوان القسم..."
                        className="rounded-xl border bg-white px-3 py-1.5 text-sm font-bold min-w-56"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {/* Subject selector for section */}
                      <div className="flex items-center gap-1 text-xs">
                        <span className="text-gray-500 font-bold">المادة:</span>
                        <select
                          value={sec.subjectId}
                          onChange={(e) => {
                            if (questions.some((question) => question.sectionId === sec.id)) {
                              setError('انقل أسئلة هذا القسم أو احذفها قبل تغيير مادته.');
                              return;
                            }
                            cancelAutoGeneration();
                            setError('');
                            setSections((all) => all.map((item, j) => (j === idx ? { ...item, subjectId: e.target.value } : item)));
                          }}
                          className="rounded-xl border bg-white px-2 py-1 text-xs font-bold"
                        >
                          <option value="">عام / مادة الاختبار</option>
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Time limit in minutes */}
                      <div className="flex items-center gap-1 text-xs">
                        <Clock size={15} className="text-gray-400" />
                        <span className="text-gray-500 font-bold">الوقت (بالدقائق):</span>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={Math.round((sec.timeLimitSeconds || 1500) / 60)}
                          onChange={(e) =>
                            setSections((all) =>
                              all.map((item, j) =>
                                j === idx
                                  ? { ...item, timeLimitSeconds: Number(e.target.value) * 60 }
                                  : item
                              )
                            )
                          }
                          className="w-16 rounded-xl border bg-white px-2 py-1 text-center font-bold"
                        />
                      </div>

                      {/* Strict lock checkbox */}
                      <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sec.strictLock}
                          onChange={(e) =>
                            setSections((all) =>
                              all.map((item, j) => (j === idx ? { ...item, strictLock: e.target.checked } : item))
                            )
                          }
                          className="rounded text-indigo-600"
                        />
                        <span>قفل صارم</span>
                      </label>

                      {/* Delete section */}
                      <button
                        type="button"
                        aria-label={`حذف القسم ${idx + 1}`}
                        onClick={() => {
                          if (questions.some((question) => question.sectionId === sec.id)) {
                            setError('انقل أسئلة هذا القسم أو احذفها قبل حذف القسم.');
                            return;
                          }
                          cancelAutoGeneration();
                          setError('');
                          if (autoGenSectionId === sec.id) setAutoGenSectionId('');
                          setSections((all) => all.filter((_, j) => j !== idx));
                        }}
                        className="rounded-xl p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2 text-xs text-gray-400 font-medium">
                    الأسئلة المسندة لهذا القسم:{' '}
                    <span className="font-bold text-gray-700">
                      {questions.filter((q) => q.sectionId === sec.id).length} سؤال
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 flex justify-between border-t">
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
            >
              السابق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
            >
              الانتقال للخطوة 3: انتقاء وتوليد الأسئلة <ArrowRight size={16} />
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

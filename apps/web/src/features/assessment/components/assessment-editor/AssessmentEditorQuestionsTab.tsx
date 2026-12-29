import { ArrowRight, Search, Trash2, Sparkles, ZoomIn } from 'lucide-react';
import { useAssessmentEditorModel } from './AssessmentEditorContext';
import { presentationObject, sourceIDs } from './assessmentEditorUtils';
import { AssessmentATAPreviewPanel } from './AssessmentATAPreviewPanel';
import { QuestionRichContent } from '../../../../shared/components/QuestionRichContent';

export function AssessmentEditorQuestionsTab() {
  const { p, activeTab, setActiveTab, version, setVersion, sections, questions, setQuestions, setZoomedImageUrl, subjects, qRows, qKnown, setQPagination, qHasMore, qLoading, qError, setQReload, qSearch, setQSearch, questionSubjectId, setQuestionSubjectId, qDifficulty, setQDifficulty, sourceSubject, sourceBanks, setBankFilter, selectedSource, qScope, qPage, showAutoGenerate, setShowAutoGenerate, autoGenerating, autoGenCount, setAutoGenCount, autoGenDifficulty, setAutoGenDifficulty, autoGenSectionId, setAutoGenSectionId, mixScope, setMixInput, mixValues, savedMix, savedMixQuotas, addQuestion, removeQuestion, cancelAutoGeneration, handleAutoGenerate } = useAssessmentEditorModel();

  return (
    <>
      {activeTab === 'questions' ? (
        <section className="space-y-4">
          {/* Top Bar for Questions with Auto Generate Button */}
          <div className="rounded-3xl border bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-gray-900">بنك الأسئلة وانتقاء أسئلة الاختبار</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                إجمالي الأسئلة في الاختبار حالياً:{' '}
                <span className="font-black text-indigo-700 text-sm">{questions.length} سؤال</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAutoGenerate((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-black text-white shadow-xs hover:from-indigo-700 hover:to-violet-700"
            >
              <Sparkles size={16} /> التوليد التلقائي للأسئلة من البنك
            </button>
          </div>

          {savedMixQuotas && savedMix && (
            <div role="group" aria-label="توزيع البنوك في المسودة" className="flex flex-wrap gap-3 rounded-xl border p-3 text-sm">
              {savedMix.weights.map((w,i) => <span key={w.bankId}>
                {sourceBanks.items.find(bank=>bank.id===w.bankId)?.name || `البنك ${i+1}`}: {savedMixQuotas[i]} {savedMixQuotas[i]>=3 && savedMixQuotas[i]<=10?'أسئلة':'سؤال'}
              </span>)}
              <p className="text-xs text-slate-600">التوزيع مثبت للمسودة. إذا غيّرت عدد الأسئلة، أعد التوليد أو امسح ربط المصادر.</p>
            </div>
          )}

          {/* Auto-Generation Drawer/Box */}
          {showAutoGenerate ? (
            <div className="rounded-3xl border border-indigo-200 bg-indigo-50/70 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-black text-indigo-950 text-sm">
                  <Sparkles size={18} className="text-indigo-600" />
                  <span>معايير التوليد التلقائي للأسئلة</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAutoGenerate(false)}
                  className="text-xs font-bold text-gray-500 hover:text-gray-800"
                >
                  إغلاق
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">عدد الأسئلة المطلوب</label>
                  <select
                    aria-label="عدد الأسئلة المطلوب"
                    disabled={autoGenerating}
                    value={autoGenCount}
                    onChange={(e) => setAutoGenCount(Number(e.target.value))}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value={10}>10 أسئلة</option>
                    <option value={20}>20 سؤالاً</option>
                    <option value={24}>24 سؤالًا (عدد أسئلة القسم في المحاكاة الكاملة)</option>
                    <option value={25}>25 سؤالًا (تدريب مخصص)</option>
                    <option value={40}>40 سؤالاً</option>
                    <option value={50}>50 سؤالاً</option>
                    <option value={100}>100 سؤال (تدريب مخصص)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">مستوى الصعوبة</label>
                  <select
                    disabled={autoGenerating}
                    value={autoGenDifficulty}
                    onChange={(e) => setAutoGenDifficulty(e.target.value)}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value="all">كل المستويات</option>
                    <option value="Easy">سهل فقط</option>
                    <option value="Medium">متوسط فقط</option>
                    <option value="Hard">صعب وتحدي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">تعيين للقسم</label>
                  <select
                    disabled={autoGenerating}
                    value={autoGenSectionId}
                    onChange={(e) => { cancelAutoGeneration(); setAutoGenSectionId(e.target.value); }}
                    className="w-full rounded-xl border bg-white p-2.5 text-xs font-bold"
                  >
                    <option value="">{version.kind === 'mock' ? 'اختر قسم المحاكي' : 'بدون قسم / عام'}</option>
                    {sections.map((s, idx) => (
                      <option key={s.id || idx} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {p.isAdmin && sourceBanks.items.length >= 2 && (
                <fieldset disabled={autoGenerating} className="space-y-2 rounded-xl border bg-white p-3">
                  <legend className="px-1 text-sm font-bold">نِسَب توزيع الأسئلة بين البنوك</legend>
                  <p className="text-xs text-slate-600">اترك الحقول فارغة للاختيار المعتاد. للتوزيع بين بنوك المادة، ابدأ بمسودة بلا أسئلة واجعل المجموع ١٠٠٪.</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {sourceBanks.items.map(bank=><label key={bank.id} className="text-xs font-bold">
                      نسبة بنك {bank.name}
                      <input type="number" min={1} max={99} step={1} className="ms-2 w-20 rounded-lg border p-1"
                        value={mixValues[bank.id] || ''} onChange={e=>setMixInput({scope:mixScope,values:{...mixValues,[bank.id]:Number(e.target.value)}})} />
                    </label>)}
                  </div>
                </fieldset>
              )}
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => void handleAutoGenerate()}
                  disabled={autoGenerating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 shadow-xs"
                >
                  <Sparkles size={15} /> بدء التوليد والإضافة الآن
                </button>
              </div>
            </div>
          ) : null}

          {p.isAdmin && !p.schoolDraftSchoolId && version.pathId && sourceSubject ? <AssessmentATAPreviewPanel key={`${version.pathId}:${sourceSubject}:${selectedSource}`} pathId={version.pathId} subjectId={sourceSubject} collectionId={selectedSource||undefined} bankName={sourceBanks.items.find(bank=>bank.id===selectedSource)?.name} getCsrfToken={p.getCsrfToken}/> : null}

          {/* Dual Panel: Picker on Left, Added on Right */}
          <section className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            {/* Bank Questions Picker */}
            <div className="rounded-3xl border bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pl-16 sm:pl-0">
                <h3 className="font-black text-gray-900 text-sm">البحث في بنك الأسئلة المعتمد</h3>
                <span data-testid="assessment-bank-count" className="text-xs font-bold text-gray-400">{qRows.length} سؤال متاح</span>
              </div>

              {version.kind === 'mock' ? (
                <label className="block text-xs font-bold text-gray-700">
                  مادة البحث في بنك الأسئلة
                  <select aria-label="مادة البحث في بنك الأسئلة" disabled={version.mockCategory === 'specialized' && Boolean(version.subjectId)} value={sourceSubject} onChange={(e) => setQuestionSubjectId(e.target.value)} className="mt-1 w-full rounded-xl border p-2 text-xs font-bold">
                    <option value="">اختر المادة للبحث عن أسئلتها</option>
                    {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                  </select>
                </label>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="relative">
                  <Search className="absolute right-3 top-2.5 text-gray-400" size={16} />
                  {p.isAdmin && sourceSubject && <select aria-label="مصدر أسئلة الاختبار" className="rounded-xl border p-2 text-xs" value={selectedSource}
                    onChange={e=>setBankFilter({subject:sourceSubject,id:e.target.value})}>
                    <option value="">كل بنوك المادة</option>
                    {sourceBanks.items.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>}
                  {p.isAdmin && sourceIDs(version.presentation).length > 0 &&
                    <button type="button" className="rounded-xl border p-2 text-xs" onClick={()=>setVersion(v=>{
                      const presentation={...presentationObject(v.presentation)};
                      delete presentation.questionBankCollectionIds;
                      delete presentation.questionBankMix;
                      return {...v,presentation};
                    })}>مسح ربط مصادر النموذج</button>}
                  <input
                    aria-label="بحث بنك الأسئلة"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    placeholder="ابحث بالكود أو نص المسألة..."
                    className="w-full rounded-xl border py-2 pr-9 pl-3 text-xs"
                  />
                </div>
                <select
                  value={qDifficulty}
                  onChange={(e) => setQDifficulty(e.target.value)}
                  className="rounded-xl border p-2 text-xs font-bold"
                >
                  <option value="all">كل الصعوبات</option>
                  <option value="Easy">Easy (سهل)</option>
                  <option value="Medium">Medium (متوسط)</option>
                  <option value="Hard">Hard (صعب)</option>
                </select>
              </div>

              <div className="max-h-[560px] space-y-3 overflow-y-auto pr-1">
                {qLoading ? (
                  <div className="p-8 text-center text-xs text-gray-500">جاري تحميل الأسئلة...</div>
                ) : qError ? (
                  <div role="alert" className="space-y-2 rounded-xl bg-rose-50 p-4 text-xs font-bold text-rose-800">
                    <p>{qError}</p>
                    <button type="button" onClick={() => setQReload((value) => value + 1)} className="rounded-lg border border-rose-300 px-3 py-2">إعادة المحاولة</button>
                  </div>
                ) : qRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    لا توجد أسئلة مطابقة للبحث في هذا المسار والمادة.
                  </div>
                ) : (
                  qRows.map((q) => {
                    const isAdded = questions.some((x) => x.questionId === q.id);
                    return (
                      <article
                        key={q.id}
                        className={`rounded-2xl border p-3.5 transition ${
                          isAdded ? 'border-emerald-200 bg-emerald-50/40 opacity-70' : 'bg-white hover:border-indigo-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-xs text-gray-900">{q.questionCode}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                              {q.difficulty || 'Medium'}
                            </span>
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                              {q.ownerType === 'school' ? 'بنك المدرسة' : q.ownerType === 'teacher' ? 'أسئلتي' : 'بنك المنصة'}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {q.imageUrl ? (
                              <button
                                type="button"
                                onClick={() => setZoomedImageUrl(q.imageUrl || null)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/80 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                              >
                                <ZoomIn size={13} /> تكبير
                              </button>
                            ) : null}

                            <button
                              type="button"
                              aria-label={`إضافة السؤال ${q.questionCode}`}
                              disabled={isAdded}
                              onClick={() => addQuestion(q)}
                              className={`rounded-xl px-3 py-1 text-xs font-black transition ${
                                isAdded
                                  ? 'bg-emerald-600 text-white cursor-default'
                                  : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-2xs'
                              }`}
                            >
                              {isAdded ? '✓ مضاف' : '+ إضافة للاختبار'}
                            </button>
                          </div>
                        </div>

                        {/* Image preview thumbnail */}
                        {q.imageUrl ? (
                          <div className="mt-2 w-full max-w-[280px] overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1">
                            <img loading="lazy" decoding="async"
                              src={q.imageUrl}
                              alt={q.questionCode}
                              className="max-h-24 w-full object-contain rounded cursor-pointer hover:scale-[1.02] transition-transform"
                              onClick={() => setZoomedImageUrl(q.imageUrl || null)}
                            />
                          </div>
                        ) : null}

                        {q.text ? (
                          <QuestionRichContent as="div" className="mt-1.5 text-xs text-gray-600 line-clamp-2 leading-relaxed" value={q.text} />
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>
              <div className="flex items-center justify-center gap-3 text-xs font-bold">
                <button type="button" aria-label="الصفحة السابقة للأسئلة" disabled={qLoading || qPage <= 1} onClick={() => setQPagination({ scope: qScope, page: qPage - 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button>
                <span>الصفحة {qPage}</span>
                <button type="button" aria-label="الصفحة التالية للأسئلة" disabled={qLoading || !!qError || !qHasMore} onClick={() => setQPagination({ scope: qScope, page: qPage + 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button>
              </div>
            </div>

            {/* Added Questions List */}
            <div className="rounded-3xl border bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-black text-gray-900 text-sm">الأسئلة المختارة للاختبار</h3>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-indigo-700">
                  {questions.length} سؤال
                </span>
              </div>

              <div className="max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
                {questions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    لم تتم إضافة أسئلة للاختبار بعد. اختر أسئلة من اللوحة اليمنى أو استخدم التوليد التلقائي.
                  </div>
                ) : (
                  questions.map((q, idx) => {
                    const meta = qKnown[q.questionId];
                    return (
                      <div
                        key={q.questionId}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-800 text-xs font-black text-white">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="font-black text-xs text-gray-900 truncate">
                              {meta?.questionCode || q.questionId}
                            </p>
                            <p className="text-[10px] text-gray-400">
                              الإصدار v{q.questionVersion}
                              {meta?.imageUrl ? ' · يحتوي صورة' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Section assignment if sections exist */}
                          {sections.length > 0 ? (
                            <select
                              aria-label={`قسم السؤال ${idx + 1}`}
                              value={q.sectionId}
                              onChange={(e) =>
                                setQuestions((all) =>
                                  all.map((item, j) => (j === idx ? { ...item, sectionId: e.target.value } : item))
                                )
                              }
                              className="rounded-lg border bg-white px-2 py-1 text-[11px] font-bold"
                            >
                              <option value="">بدون قسم</option>
                              {sections.map((s, sIdx) => (
                                <option key={s.id || sIdx} value={s.id}>
                                  {s.title}
                                </option>
                              ))}
                            </select>
                          ) : null}

                          {/* Points */}
                          <div className="flex items-center gap-1 text-[11px]">
                            <span className="text-gray-400">درجة:</span>
                            <input
                              aria-label={`درجة السؤال ${idx + 1}`}
                              type="number"
                              min={0.1}
                              step={0.5}
                              value={q.points}
                              onChange={(e) =>
                                setQuestions((all) =>
                                  all.map((item, j) => (j === idx ? { ...item, points: Number(e.target.value) } : item))
                                )
                              }
                              className="w-12 rounded-lg border bg-white p-1 text-center font-bold"
                            />
                          </div>

                          {/* Remove button */}
                          <button
                            type="button"
                            aria-label={`حذف السؤال ${idx + 1}`}
                            onClick={() => removeQuestion(idx)}
                            className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>

          <div className="pt-4 flex justify-between border-t">
            <button
              type="button"
              onClick={() => setActiveTab('sections')}
              className="rounded-xl border px-4 py-2 text-xs font-bold text-gray-700"
            >
              السابق
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
            >
              الانتقال للخطوة 4: الإعدادات والسياسات <ArrowRight size={16} />
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

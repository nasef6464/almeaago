import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import { useQuizGeneration } from './useQuizGeneration';
import { useAuth } from '../../auth/state/AuthProvider';
import { ArrowRight, FileUp, Loader2, Pencil, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionDisplayContent } from '../../../shared/components/QuestionDisplayContent';
import { resolveQuestionPresentationDefaults } from '../utils/questionPresentationDefaults';


export default function QuizGeneratorPage() {
  const {user,loading}=useAuth();
  if(loading||!user)return <div dir="rtl" className="p-8 text-center font-bold">جاري التحقق من الحساب...</div>;
  // Any actor/role/status transition removes the former actor's private draft
  // and cancels its pending request before rendering a new workspace.
  return <QuizGeneratorWorkspace key={JSON.stringify([user.id,user.role,[...(user.roles||[])].sort(),user.status])}/>;
}

function QuizGeneratorWorkspace() {
  const {
    taxonomy, pathId, setPathId, subjectId, setSubjectId,
    skillId, setSkillId, promptText, setPromptText, file,
    setFile, generating, setCardSkills,
    error, batch, access, subjects,
    skills, resultMainSkills, cardClassification, handleGenerate, handleSaveToBank, cancelGeneration,
  } = useQuizGeneration();

    if (access === 'loading') {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 size={28} className="animate-spin text-indigo-600" />
      </div>
    );
  }

  if (access === 'denied') {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
          <h1 className="text-lg font-black text-slate-900">هذه الميزة غير متاحة لحسابك</h1>
          <p className="mt-2 text-sm font-medium text-slate-600">
            مولد الأسئلة بالذكاء الاصطناعي مخصص لمدربي المنصة وإدارة المنصة فقط.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800"
          >
            العودة للوحة التحكم
          </Link>
        </div>
      </div>
    );
  }

return (
    <div dir="rtl" className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/admin-dashboard/questions"
            onClick={event=>{
              if(event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey)cancelGeneration();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-100"
          >
            <ArrowRight size={15} />
            <span>العودة لبنك الأسئلة</span>
          </Link>
        </div>

        <header className="rounded-3xl border border-indigo-100 bg-white p-5 sm:p-6 shadow-2xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
            <Sparkles size={14} />
            <span>توليد الأسئلة بالذكاء الاصطناعي</span>
          </span>
          <h1 className="mt-2 text-xl sm:text-2xl font-black text-slate-900">
            مولد الاختبارات والأسئلة الذكي
          </h1>
          <p className="mt-1 text-sm font-medium text-slate-600">
            ولّد أسئلة اختيار من متعدد مربوطة بالمسار والمهارة، وافتحها في مصنع الأسئلة الموحد لمراجعة النص والمفتاح ثم حفظ المسودة.
          </p>

          <form onSubmit={handleGenerate} className="mt-5 space-y-4">
            {error && (
              <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">
                {error}
              </div>
            )}


            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="qgen-path" className="block text-xs font-black text-slate-700 mb-1">
                  المسار
                </label>
                <select
                  id="qgen-path"
                  value={pathId}
                  onChange={(e) => {
                    setPathId(e.target.value);
                    setSubjectId('');
                    setSkillId('');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
                >
                  <option value="">اختر المسار</option>
                  {taxonomy?.paths.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="qgen-subject" className="block text-xs font-black text-slate-700 mb-1">
                  المادة
                </label>
                <select
                  id="qgen-subject"
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    setSkillId('');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
                >
                  <option value="">اختر المادة</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="qgen-skill" className="block text-xs font-black text-slate-700 mb-1">
                  المهارة المستهدفة (اختياري)
                </label>
                <select
                  id="qgen-skill"
                  value={skillId}
                  onChange={(e) => setSkillId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
                >
                  <option value="">كل المهارات</option>
                  {skills.slice(0, 150).map((sk) => (
                    <option key={sk.id} value={sk.id}>
                      {sk.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="qgen-prompt" className="block text-xs font-black text-slate-700 mb-1">
                وصف الاختبار أو التعليمات
              </label>
              <textarea
                id="qgen-prompt"
                rows={3}
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="مثال: أنشئ 5 أسئلة قدرات كمي متوسطة الصعوبة حول النسبة والتناسب مع شرح مختصر للحل..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-100">
                <FileUp size={15} />
                <span>{file ? file.name : 'إرفاق صورة أو ملف مرجعي (اختياري)'}</span>
                <UnifiedFileInput
                  policy={UPLOAD_POLICIES.quizReference}
                  className="hidden"
                  onFile={({ file }) => setFile(file)}
                />
              </label>

              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                <span>{generating ? 'جاري التوليد...' : 'توليد الأسئلة'}</span>
              </button>
            </div>
          </form>
        </header>

        {batch && batch.questions.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500">
              <span>الأسئلة المولّدة ({batch.questions.length})</span>
              <span>المزود: {batch.meta.provider} ({batch.meta.model}) — {batch.meta.latencyMs}ms</span>
            </div>
            <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs leading-relaxed text-indigo-950" aria-label="تصنيف نتائج التوليد">
              <p className="font-black">تصنيف هذه النتائج عند الحفظ</p>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 break-words">
                <li>المسار: {batch.scope.pathName}</li>
                <li>المادة: {batch.scope.subjectName}</li>
                {batch.scope.capturedSub && batch.scope.capturedMain ? (
                  <>
                    <li>المهارة الرئيسية: {batch.scope.capturedMain.name}</li>
                    <li>المهارة الفرعية: {batch.scope.capturedSub.name}</li>
                  </>
                ) : (
                  <li>المهارة: {batch.scope.skillName || 'تُختار لكل سؤال قبل حفظه'}</li>
                )}
              </ul>
              {(pathId !== batch.scope.pathId || subjectId !== batch.scope.subjectId || skillId !== batch.scope.skillId) ? (
                <p className="mt-1">تغيير التصنيف أعلاه يخص التوليد التالي فقط.</p>
              ) : null}
            </div>

            {batch.questions.map((q, idx) => {
              const subject=taxonomy?.subjects.find(s=>s.id===batch.scope.subjectId);
              const path=taxonomy?.paths.find(p=>p.id===batch.scope.pathId);
              const presentation={...resolveQuestionPresentationDefaults(subject,path),numericStyle:'context' as const};
              const classification = cardClassification(idx);
              const chooseMain = !batch.scope.skillId;
              const chooseSub = !batch.scope.capturedSub && classification.children.length > 0;
              return (
                <article key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
                      سؤال {idx + 1} — {q.difficulty || 'medium'}
                    </span>
                    <button
                      type="button"
                      disabled={generating || classification.links.length === 0}
                      onClick={() => handleSaveToBank(q, idx)}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Pencil size={14}/><span>مراجعة في مصنع الأسئلة</span>
                    </button>
                  </div>

                  {!Number.isInteger(q.correctAnswer)||q.correctAnswer<0||q.correctAnswer>=q.options.length?<p role="status" className="rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-900">مفتاح الإجابة غير محدد؛ اختره أثناء مراجعة المسودة.</p>:null}
                  {classification.invalid ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                      لا يمكن حفظ هذا السؤال: المهارة المحددة عند التوليد أو مهارتها الرئيسية غير متاحة ضمن مادة النتائج.
                    </p>
                  ) : chooseMain || chooseSub ? (
                    <fieldset className="rounded-xl border border-indigo-100 bg-indigo-50 px-3 pb-3 pt-1 text-indigo-950" disabled={generating}>
                      <legend className="px-1 text-xs font-black">تصنيف السؤال {idx + 1} قبل الحفظ</legend>
                      {resultMainSkills.length ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {chooseMain ? (
                            <label className="space-y-1 text-xs font-bold">
                              <span className="block">المهارة الرئيسية</span>
                              <select
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-2"
                                value={classification.main?.id || ''}
                                onChange={(event) => {
                                  const mainId = event.currentTarget.value;
                                  setCardSkills(current => ({ ...current, [idx]: { mainId, subId: '' } }));
                                }}
                              >
                                <option value="">اختر مهارة رئيسية</option>
                                {resultMainSkills.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                              </select>
                            </label>
                          ) : null}
                          {chooseSub ? (
                            <label className="space-y-1 text-xs font-bold">
                              <span className="block">المهارة الفرعية (مطلوبة)</span>
                              <select
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-2"
                                value={classification.sub?.id || ''}
                                onChange={(event) => {
                                  const subId = event.currentTarget.value;
                                  const mainId = classification.main?.id || '';
                                  setCardSkills(current => ({ ...current, [idx]: { mainId, subId } }));
                                }}
                              >
                                <option value="">اختر مهارة فرعية</option>
                                {classification.children.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                              </select>
                            </label>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-xs">لا توجد مهارات رئيسية متاحة في مادة هذه النتائج. يمكنك معاينة الأسئلة، لكن لا يمكن حفظها بلا مهارة رئيسية.</p>
                      )}
                    </fieldset>
                  ) : null}
                  <QuestionDisplayContent question={{id:`generated-${idx}`,text:q.text,options:q.options.map((text,index)=>({index,text})),learnerPresentation:presentation,pathCode:path?.code}} renderChoice={({index,label,labelsVisible,text})=><div className={`rounded-xl border px-3 py-2 text-xs font-bold ${index===q.correctAnswer?'border-emerald-300 bg-emerald-50 text-emerald-900':'border-slate-200 bg-slate-50 text-slate-700'}`}>{labelsVisible?<span className="me-2">{label}</span>:null}{text}</div>}/>
                  {q.explanation && (
                    <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
                      <span className="font-black text-slate-900">الشرح: </span>
                      <QuestionRichContent value={q.explanation} presentation={presentation} />
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}

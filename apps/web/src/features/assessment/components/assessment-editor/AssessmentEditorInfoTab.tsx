import { ArrowRight, Award } from 'lucide-react';
import { diagnosticDraftTemplate, type DiagnosticDraftPhase } from './diagnosticDraftTemplate';
import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorInfoTab() {
  const { p, activeTab, setActiveTab, code, setCode, version, setVersion, sections, setSections, effectiveId, subjects, questions, setQuestionSubjectId } = useAssessmentEditorModel();

  const selectedSubject = subjects.find(subject => subject.id === version.subjectId);
  const canUseTemplate = Boolean(version.pathId && selectedSubject && !version.title.trim() &&
    !version.description.trim() && sections.length === 0 && questions.length === 0);
  const applyDiagnosticTemplate = (phase: DiagnosticDraftPhase) => {
    if (!canUseTemplate || !selectedSubject) return;
    setVersion(current => ({ ...current, ...diagnosticDraftTemplate(phase, selectedSubject.name) }));
  };

  return (
    <>
      {activeTab === 'info' ? (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">بيانات وتصنيف الاختبار</h2>

            <div>
              <label className="block text-xs font-bold text-gray-700">كود الاختبار الفريد *</label>
              <input
                disabled={Boolean(effectiveId) || p.lockCode}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01"
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold disabled:bg-gray-100"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">عنوان الاختبار *</label>
              <input
                value={version.title}
                onChange={(e) => setVersion((v) => ({ ...v, title: e.target.value }))}
                placeholder="مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1"
                className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">الوصف والتعليمات</label>
              <textarea
                aria-label="الوصف والتعليمات" dir="auto"
                rows={3}
                value={version.description}
                onChange={(e) => setVersion((v) => ({ ...v, description: e.target.value }))}
                placeholder="تعليمات موجهة للطالب قبل بدء الاختبار..."
                className="mt-1 w-full rounded-xl border p-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700">المسار *</label>
                <select
                  aria-label="مسار الاختبار"
                  disabled={p.lockScope && Boolean(p.initialPathId)}
                  value={version.pathId}
                  onChange={(e) => { setQuestionSubjectId(''); setVersion((v) => ({ ...v, pathId: e.target.value, subjectId: '' })); }}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                >
                  <option value="">اختر المسار</option>
                  {p.taxonomy.paths.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700">المادة الأساسية {version.kind === 'mock' && !p.initialSubjectMock ? '(اختياري للمحاكي)' : '*'}</label>
                <select
                  aria-label="مادة الاختبار"
                  disabled={p.lockScope && Boolean(p.initialSubjectId)}
                  value={version.subjectId}
                  onChange={(e) => setVersion((v) => ({ ...v, subjectId: e.target.value }))}
                  className="mt-1 w-full rounded-xl border p-3 text-sm font-bold"
                >
                  <option value="">اختر المادة</option>
                  {subjects.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-3xl border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">نمط الاختبار</h2>
            {!effectiveId && !p.bankDraftCommand && version.kind === 'normal' && version.normalMode === 'exam' ? (
              <aside aria-label="قوالب القياس التعليمي" className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 text-sm leading-6 text-slate-800">
                <h3 className="font-black text-indigo-900">قوالب القياس التعليمي</h3>
                <p className="mt-1 text-xs">ابدأ باختبار قبلي قبل الدعم، أو بعدي بعده. القالب يملأ العنوان والتعليمات فقط؛ تبقى الصلاحيات والدرجات وإعدادات النشر كما هي.</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button type="button" disabled={!canUseTemplate} onClick={() => applyDiagnosticTemplate('baseline')} className="min-h-10 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-black text-indigo-800 disabled:opacity-50">استخدام قالب القياس القبلي</button>
                  <button type="button" disabled={!canUseTemplate} onClick={() => applyDiagnosticTemplate('followup')} className="min-h-10 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-black text-indigo-800 disabled:opacity-50">استخدام قالب القياس البعدي</button>
                </div>
                <p className="mt-2 text-xs">{!canUseTemplate ? 'اختر المسار والمادة في اختبار جديد فارغ لاستخدام القالب؛ لا تُستبدل بياناتك المكتوبة.' : 'اختر مهارات الهدف ثم الأسئلة المعتمدة في تبويب الأسئلة.'}</p>
                <p className="mt-2 text-xs">للمقارنة التربوية: راجع توزيع المهارات والعدد والوقت وقابلية مقارنة النموذجين، واستخدم أسئلة مستقلة في القياس البعدي. لا يربط القالب النموذجين آليًا ولا يحسب نموًا أو درجة رسمية.</p>
              </aside>
            ) : null}


            {version.kind === 'normal' ? (
              <div>
                <label className="block text-xs font-bold text-gray-700">نمط الاختبار العادي</label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVersion((v) => ({ ...v, normalMode: 'practice' }))}
                    className={`rounded-xl border p-3 text-right text-xs transition ${
                      version.normalMode === 'practice'
                        ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900 ring-2 ring-emerald-400'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="font-black text-sm">وضع تدريب مرن</div>
                    <div className="text-gray-500 mt-1">تدريب مرن؛ يمكن اختيار موعد عرض التغذية الراجعة من الإعدادات.</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVersion((v) => ({ ...v, normalMode: 'exam', practiceFeedbackMode: 'after_submission' }))}
                    className={`rounded-xl border p-3 text-right text-xs transition ${
                      version.normalMode === 'exam'
                        ? 'border-amber-500 bg-amber-50 font-bold text-amber-900 ring-2 ring-amber-400'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="font-black text-sm">وضع اختبار رسمي</div>
                    <div className="text-gray-500 mt-1">يخضع لوقت محدد ولا تظهر الإجابات إلا بعد التسليم.</div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs font-medium text-indigo-950 space-y-2">
                <div className="flex items-center gap-2 font-black text-indigo-900">
                  <Award size={18} className="text-indigo-600" />
                  <span>نمط تجربة المحاكي</span>
                </div>
                <label className="block text-xs font-bold text-indigo-900">تصنيف المحاكي
                  <select aria-label="تصنيف المحاكي" disabled={Boolean(p.initialSubjectMock)} value={version.mockCategory} onChange={(event) => setVersion((current) => ({ ...current, mockCategory: event.target.value }))} className="mt-1 w-full rounded-xl border border-indigo-200 bg-white p-2 text-sm">
                    <option value="qudrat">القدرات</option>
                    <option value="tahsili">التحصيلي</option>
                    <option value="specialized">مسار آخر، مثل نافس</option>
                  </select>
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ['qiyas_strict', 'محاكي قياس الصارم', 'أقسام بمؤقت وقفل يمنع الرجوع للأقسام السابقة.'],
                    ['flexible', 'النمط المرن', 'التنقل بين الأقسام والأسئلة بحرية.'],
                  ] as const).map(([mode, label, description]) => (
                    <button key={mode} type="button" aria-pressed={version.mockPresentationMode === mode}
                      onClick={() => {
                        const strict = mode === 'qiyas_strict';
                        setVersion((v) => ({ ...v, mockPresentationMode: mode, mockStrictSectionLock: strict }));
                        setSections((current) => current.map((section) => ({ ...section, strictLock: strict })));
                      }}
                      className={`rounded-xl border p-3 text-right ${version.mockPresentationMode === mode ? 'border-indigo-500 bg-white font-bold text-indigo-900 ring-2 ring-indigo-300' : 'border-gray-200 bg-white hover:border-indigo-300'}`}>
                      <span className="block font-black">{label}</span><span className="mt-1 block text-gray-500">{description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveTab('sections')}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
              >
                الانتقال للخطوة 2: الأقسام والمؤقت <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}

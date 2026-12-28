import { CheckCircle2, Layers, Settings, FileQuestion, X, Users } from 'lucide-react';
import { QuestionImageZoomModal } from '../QuestionImageZoomModal';
import { withoutMockStructureProfile } from './assessmentEditorUtils';
import { useAssessmentEditorModel } from './AssessmentEditorContext';

export function AssessmentEditorChrome() {
  const { p, command, activeTab, setActiveTab, detail, version, setVersion, saving, writeUncertain, effectiveId, reviewNotes, setReviewNotes, rejectionNoticeFailed, zoomedImageUrl, setZoomedImageUrl, isTahsili, isQudrat, sourceBanks, commandBankScope, setCommandBankChoice, commandBankMatches, chosenCommandBank, preparedDrafts, autoGenerating, prepareCommandDrafts, save, workflow, resendRejectionNotification, publish } = useAssessmentEditorModel();

  return (
    <>
      {zoomedImageUrl ? (
        <QuestionImageZoomModal imageUrl={zoomedImageUrl} onClose={() => setZoomedImageUrl(null)} />
      ) : null}

      {/* Header Bar */}
      <div data-testid="assessment-editor-header" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            aria-label={p.schoolDraftSchoolId ? "العودة لمسودات المدرسة" : p.embedded ? "العودة إلى اختبارات الدورة" : "العودة لمركز الاختبارات"}
            onClick={p.onCancel}
            className="rounded-lg p-2 transition-colors hover:bg-gray-200"
          >
            <X size={20} className="text-gray-500" />
          </button>
          <h1 className="text-xl font-bold text-gray-800">{effectiveId ? 'تعديل الاختبار' : 'إنشاء اختبار جديد'}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {!p.schoolDraftSchoolId && detail && detail.workflowStatus !== 'approved' ? (
            <button
              onClick={() => void workflow('pending_review')}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 font-bold text-amber-800 hover:bg-amber-100"
            >
              إرسال للمراجعة
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
            <button
              onClick={() => void workflow('approved')}
              className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              اعتماد
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
            <button
              type="button"
              disabled={!reviewNotes.trim() || saving}
              onClick={() => void workflow('rejected', reviewNotes)}
              className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
            >
              رفض بملاحظات
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'approved' ? (
            <button
              type="button"
              onClick={() => void workflow('draft')}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 font-bold text-amber-800"
            >
              إعادة للمسودة وإلغاء النشر
            </button>
          ) : null}
          {p.isAdmin && detail?.workflowStatus === 'approved' ? (
            <button
              onClick={publish}
              className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white shadow-xs hover:bg-slate-800"
            >
              {detail.isPublished ? 'إلغاء النشر' : 'نشر الاختبار'}
            </button>
          ) : null}
          <button
            disabled={saving || writeUncertain || Boolean(command && !preparedDrafts)}
            onClick={() => void save()}
            className="rounded-xl bg-indigo-600 px-6 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : p.schoolDraftSchoolId ? 'حفظ المسودة الحالية' : command ? 'حفظ المسودة الحالية' : 'حفظ الاختبار'}
          </button>
        </div>
      </div>

      {detail?.workflowStatus === 'rejected' && detail.reviewerNotes ? (
        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4" role="status">
          <h2 className="font-black text-rose-800">رُفض هذا الاختبار في المراجعة</h2>
          <p className="mt-1 text-sm font-bold text-rose-700">ملاحظات المراجع: {detail.reviewerNotes}</p>
          <p className="mt-1 text-xs text-rose-600">عدّل الاختبار بناءً على الملاحظات ثم أعد إرساله للمراجعة؛ تبقى الملاحظات ظاهرة حتى قرار مراجعة جديد.</p>
          {p.isAdmin ? (
            <button type="button" disabled={saving} onClick={() => void resendRejectionNotification()}
              className="mt-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
              إعادة إرسال إشعار الرفض
            </button>
          ) : null}
          {rejectionNoticeFailed ? <p className="mt-1 text-xs font-bold text-rose-700">الرفض اتحفظ، والإشعار ما اتبعتش.</p> : null}
        </section>
      ) : null}
      {p.isAdmin && detail?.workflowStatus === 'pending_review' ? (
        <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <label className="block text-sm font-black text-amber-900" htmlFor="assessment-review-notes">ملاحظات المراجعة (إلزامية عند الرفض)</label>
          <textarea
            id="assessment-review-notes"
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            maxLength={4000}
            rows={3}
            placeholder="اكتب ما يجب على المؤلف إصلاحه قبل إعادة الإرسال…"
            className="w-full rounded-xl border border-amber-300 bg-white p-3 text-sm"
          />
          <p className="text-xs font-bold text-amber-700">زر «رفض بملاحظات» لا يعمل قبل كتابة الملاحظات، ويرفض الخادم الرفض بلا ملاحظات أيضًا.</p>
        </section>
      ) : null}

      {command && <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <h2 className="text-lg font-bold">مسودة من بنك الأسئلة</h2>
        <p>{command.forms===2?'اختباران':command.forms===1?'اختبار واحد':`${command.forms} اختبارات`}، {command.count} أسئلة لكل اختبار.</p>
        {command.usesDefaultCount && <p className="text-xs">لم يحدد الأمر عدد الأسئلة؛ استُخدم العدد الافتراضي: ١٠.</p>}
        {preparedDrafts ? <p role="status">راجع المسودة {preparedDrafts.index+1} من {preparedDrafts.groups.length}، ثم احفظها من أعلى الصفحة. لا نشر تلقائي.</p> :
          <div className="flex flex-wrap items-end gap-2">
            <p className="w-full text-xs">البنك المطلوب: {command.bankName}. اختر المسار والمادة من بيانات الاختبار.</p>
            {commandBankMatches.length>1 && <p className="w-full text-xs">يوجد أكثر من بنك بالاسم نفسه؛ اختر البنك المقصود.</p>}
            {sourceBanks.error && <p className="w-full text-xs">{sourceBanks.error}</p>}
            <label className="text-xs font-bold">بنك مسودة المساعد
              <select className="ms-2 rounded-lg border p-2" disabled={autoGenerating || !sourceBanks.items.length}
                value={chosenCommandBank?.id ?? ''} onChange={e=>setCommandBankChoice({scope:commandBankScope,id:e.target.value})}>
                <option value="">اختر البنك المقصود</option>
                {sourceBanks.items.map(bank=><option key={bank.id} value={bank.id}>{bank.name} ({bank.color})</option>)}
              </select>
            </label>
            <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              disabled={autoGenerating || !chosenCommandBank} onClick={()=>void prepareCommandDrafts()}>جهّز المسودات للمراجعة</button>
          </div>}
      </section>}

      {/* Main Title & Kind Badge */}
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700">
                {version.kind === 'mock' ? (version.mockCategory==='specialized'&&version.subjectId?'MOCK EXAM · محاكي المادة':'MOCK EXAM · محاكي قياس') : 'REGULAR EXAM · اختبار قياسي'}
              </span>
              {detail ? (
                <span className="rounded-lg bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  {detail.code} · v{detail.currentVersion}
                </span>
              ) : null}
            </div>
            {effectiveId ? <p className="mt-2 text-lg font-black text-gray-800">{version.title || 'بدون عنوان'}</p> : null}
            <p className="mt-1 text-xs text-gray-500">
              منشئ الاختبارات الموحد — يدعم الاختبارات العادية، محاكيات قياس الصارمة بالأقسام، والتوليد الآلي للأسئلة.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex flex-wrap rounded-xl border border-gray-200 bg-gray-50 p-1">
            <button
              type="button"
              disabled={Boolean(p.initialSubjectMock)}
              onClick={() => setVersion((v) => ({ ...v, kind: 'normal', normalMode: v.normalMode || 'exam', presentation: withoutMockStructureProfile(v.presentation), mockCategory: '', mockTargetScore: null, mockStrictSectionLock: null, mockPresentationMode: '' }))}
              className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                version.kind === 'normal'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              اختبار عادي (تقييم / تدريب)
            </button>
            <button
              type="button"
              disabled={Boolean(p.schoolDraftSchoolId)}
              onClick={() =>
                setVersion((v) => ({
                  ...v,
                  kind: 'mock',
                  normalMode: '',
                  practiceFeedbackMode: 'after_submission',
                  mockCategory: v.mockCategory || (isTahsili ? 'tahsili' : isQudrat ? 'qudrat' : 'specialized'),
                  mockTargetScore: v.mockTargetScore ?? v.passingScore,
                  mockStrictSectionLock: v.mockStrictSectionLock ?? (isTahsili || isQudrat),
                  mockPresentationMode: v.mockPresentationMode || (isTahsili || isQudrat ? 'qiyas_strict' : 'flexible'),
                }))
              }
              className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                version.kind === 'mock'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              محاكاة تدريبية (أقسام ومؤقت)
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav aria-label="أقسام منشئ الاختبارات" className="flex flex-wrap border-t border-gray-200 bg-white px-2 sm:px-6">
          {([
            { id: 'info', label: 'المعلومات الأساسية', Icon: FileQuestion },
            { id: 'questions', label: 'الأسئلة', Icon: CheckCircle2 },
            { id: 'settings', label: 'الإعدادات', Icon: Settings },
            { id: 'access', label: 'الصلاحيات والنشر', Icon: Users },
            { id: 'sections', label: 'الأقسام والمؤقت', Icon: Layers },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-4 text-sm font-bold transition-colors ${
                activeTab === id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
              }`}
            >
              <Icon size={18} /> {label}
            </button>
          ))}
        </nav>
      </section>
    </>
  );
}

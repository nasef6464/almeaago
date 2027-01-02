import { CheckCircle2, Eye, Loader2, Save, X } from 'lucide-react';
import type { CreateLessonInput, LessonDetail, LessonType, TaxonomyCore } from '../api/content-types';
import { lessonTemplates, lessonTypes, type InteractiveVideoQuestion } from './lessonEditorConstants';
import { LessonInteractiveQuestionsSection } from './LessonInteractiveQuestionsSection';
import { LessonLiveMeetingSection } from './LessonLiveMeetingSection';
import { LessonStudentPreview } from './LessonStudentPreview';
import { LessonVideoSection } from './LessonVideoSection';
import { lessonPreviewVideoUrl } from './lessonStudentPreviewModel';
import { useLessonEditor } from './useLessonEditor';

export type { InteractiveVideoQuestion };

interface LessonEditorPanelProps {
  lessonId?: string;
  coreTaxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  initialSkillIds?: string[];
  requiredSkillIds?: string[];
  scopeContext?: 'teacher' | 'skill' | 'course';
  lockScope: boolean;
  getCsrfToken(): Promise<string>;
  onCancel(): void;
  onSaved(lesson: LessonDetail): void;
  onPersisted?(lesson: LessonDetail): void;
  onCreateDispatched?(input: CreateLessonInput): void;
  onCreateRejected?(): void;
  onInspectCreation?(): void;
}

export function LessonEditorPanel({
  lessonId,
  coreTaxonomy,
  initialPathId,
  initialSubjectId,
  initialSkillIds = [],
  requiredSkillIds = [],
  scopeContext = 'teacher',
  lockScope,
  getCsrfToken,
  onCancel,
  onSaved,
  onPersisted,
  onCreateDispatched,
  onCreateRejected,
  onInspectCreation,
}: LessonEditorPanelProps) {
  const {
    existing,
    editing,
    taxonomy,
    loading,
    taxonomyLoading,
    saving,
    creationUncertain,
    error,
    errorRef,
    pathId,
    setPathId,
    subjectId,
    setSubjectId,
    title,
    setTitle,
    description,
    setDescription,
    type,
    setType,
    contentText,
    setContentText,
    durationSeconds,
    setDurationSeconds,
    videoUrl,
    setVideoUrl,
    previewVideoUrl,
    setPreviewVideoUrl,
    videoSource,
    setVideoSource,
    meetingUrl,
    setMeetingUrl,
    meetingAt,
    setMeetingAt,
    recordingUrl,
    setRecordingUrl,
    joinInstructions,
    setJoinInstructions,
    showRecording,
    setShowRecording,
    isVisible,
    setIsVisible,
    isLocked,
    setIsLocked,
    skillIds,
    setSkillIds,
    assetIds,
    setAssetIds,
    uploadingVideo,
    setUploadingVideo,
    videoUploadProgress,
    setVideoUploadProgress,
    videoUploadError,
    setVideoUploadError,
    videoUploadAbortRef,
    interactiveQuestions,
    setInteractiveQuestions,
    showQuestionPicker,
    setShowQuestionPicker,
    showVideoPreview,
    setShowVideoPreview,
    showStudentPreview,
    setShowStudentPreview,
    previewVideoTime,
    setPreviewVideoTime,
    previewPlayerRef,
    subjects,
    skills,
    lockedByWorkflow,
    scopeMismatch,
    canMutate,
    requiredSkillName,
    liveType,
    updateInteractiveQuestion,
    removeInteractiveQuestion,
    saveLesson,
    submit,
  } = useLessonEditor({
    lessonId,
    coreTaxonomy,
    initialPathId,
    initialSubjectId,
    initialSkillIds,
    requiredSkillIds,
    lockScope,
    getCsrfToken,
    onSaved,
    onPersisted,
    onCreateDispatched,
    onCreateRejected,
  });

  if (loading) {
    return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-gray-500">جاري تحميل الدرس...</main>;
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-4">
      <form onSubmit={submit} className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 p-4">
          <div className="min-w-0">
            <div className="text-xs font-black text-indigo-600">منشئ الدروس الموحد</div>
            <h1 className="mt-1 truncate text-lg font-black text-gray-800">
              {editing ? 'تعديل الدرس' : 'إضافة درس جديد'}
            </h1>
            <p className="mt-1 truncate text-xs font-bold text-gray-400">{title.trim() || 'درس جديد'}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="lesson-student-preview-btn"
              onClick={() => setShowStudentPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-black text-indigo-700 transition hover:bg-indigo-50"
            >
              <Eye size={15} />
              {showStudentPreview ? 'إغلاق معاينة الطالب' : 'معاينة كما يراه الطالب'}
            </button>
            <button type="button" disabled={saving} onClick={onCancel} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-200 hover:text-gray-700" aria-label="إغلاق منشئ الدرس">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {lockScope ? <div className="rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">{scopeContext === 'skill' ? `نطاق الدرس مثبت على المسار والمادة للمهارة ${requiredSkillName || 'المحددة'}.` : scopeContext === 'course' ? 'نطاق الدرس مثبت على مسار ومادة الدورة.' : 'نطاق المعلم مثبت على المسار والمادة المختارين.'}</div> : null}
          {scopeMismatch ? <div role="alert" className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">الدرس لا ينتمي إلى هذه المهارة أو مادتها. لا يمكن حفظه من هنا.</div> : null}
          {lockedByWorkflow ? <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">الدرس معتمد أو مؤرشف؛ التعديل المباشر مقفول في الـBackend.</div> : null}
          {existing?.workflowStatus === 'rejected' && existing?.reviewerNotes ? (
            <div data-testid="lesson-reviewer-notes" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <div className="font-black">ملاحظات المراجع لإعادة التعديل:</div>
              <p className="mt-1 font-medium">{existing.reviewerNotes}</p>
            </div>
          ) : null}
          {error ? <div ref={errorRef} role="alert" tabIndex={-1} aria-live="assertive" className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 focus:outline-none">{error}</div> : null}

          {creationUncertain && onInspectCreation && (
            <button type="button" onClick={onInspectCreation} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white">
              فحص الدروس المحفوظة
            </button>
          )}

          {showStudentPreview ? (
            <LessonStudentPreview
              type={type}
              isVisible={isVisible}
              isLocked={isLocked}
              durationSeconds={durationSeconds}
              title={title}
              description={description}
              contentText={contentText}
              videoSource={videoSource}
              videoUrl={videoUrl}
              previewVideoUrl={previewVideoUrl}
              assetIds={assetIds}
              liveType={liveType}
              meetingUrl={meetingUrl}
              meetingAt={meetingAt}
              joinInstructions={joinInstructions}
              skillIds={skillIds}
              interactiveQuestions={interactiveQuestions}
            />
          ) : null}

          <section className="grid gap-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-black text-gray-700">عنوان الدرس *</span>
              <input disabled={!canMutate} value={title} maxLength={240} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50" />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-black text-gray-700">المسار *</span>
              <select disabled={!canMutate || lockScope} value={pathId} onChange={(event) => { setPathId(event.target.value); setSubjectId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                <option value="">اختر المسار</option>
                {taxonomy.paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-black text-gray-700">المادة *</span>
              <select disabled={!canMutate || lockScope || !pathId} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                <option value="">اختر المادة</option>
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-black text-gray-700">نوع الدرس</span>
              <select
                disabled={!canMutate || uploadingVideo}
                value={type}
                onChange={(event) => {
                  const next = event.target.value as LessonType;
                  if (type === 'video' && videoSource === 'upload' && next !== 'video') {
                    setAssetIds([]);
                    setVideoUrl('');
                    setPreviewVideoUrl('');
                    setVideoSource('');
                  }
                  setType(next);
                }}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
              >
                {lessonTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-black text-gray-700">المدة بالثواني</span>
              <input disabled={!canMutate} type="number" min={0} value={durationSeconds} onChange={(event) => setDurationSeconds(Number(event.target.value))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50" />
            </label>

            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-black text-gray-700">الوصف</span>
              <textarea disabled={!canMutate} rows={4} maxLength={12000} value={description} onChange={(event) => setDescription(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium leading-7 disabled:bg-gray-50" />
            </label>
          </section>

          {(type === 'text' || type === 'assignment') ? (
            <section className="space-y-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
              {canMutate ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-gray-500">قوالب جاهزة:</span>
                  {lessonTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setContentText((prev) => (prev.trim() ? `${prev.trim()}\n\n${tpl.body}` : tpl.body))}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <label className="block space-y-2">
                <span className="text-sm font-black text-gray-700">المحتوى النصي *</span>
                <textarea disabled={!canMutate} rows={12} maxLength={50000} value={contentText} onChange={(event) => setContentText(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm font-medium leading-7 disabled:bg-gray-50" />
              </label>
            </section>
          ) : null}

          {type === 'video' ? (
            <LessonVideoSection
              lessonId={lessonId}
              title={title}
              canMutate={canMutate}
              uploadingVideo={uploadingVideo}
              setUploadingVideo={setUploadingVideo}
              videoUploadProgress={videoUploadProgress}
              setVideoUploadProgress={setVideoUploadProgress}
              videoUploadError={videoUploadError}
              setVideoUploadError={setVideoUploadError}
              videoUploadAbortRef={videoUploadAbortRef}
              videoSource={videoSource}
              setVideoSource={setVideoSource}
              videoUrl={videoUrl}
              setVideoUrl={setVideoUrl}
              previewVideoUrl={previewVideoUrl}
              setPreviewVideoUrl={setPreviewVideoUrl}
              assetIds={assetIds}
              setAssetIds={setAssetIds}
              showVideoPreview={showVideoPreview}
              setShowVideoPreview={setShowVideoPreview}
              previewVideoTime={previewVideoTime}
              setPreviewVideoTime={setPreviewVideoTime}
              previewPlayerRef={previewPlayerRef}
              getCsrfToken={getCsrfToken}
            />
          ) : null}

          {type === 'video' ? (
            <LessonInteractiveQuestionsSection
              pathId={pathId}
              subjectId={subjectId}
              canMutate={canMutate}
              videoUrl={lessonPreviewVideoUrl({ videoSource, videoUrl, previewVideoUrl })}
              previewVideoTime={previewVideoTime}
              previewPlayerRef={previewPlayerRef}
              interactiveQuestions={interactiveQuestions}
              setInteractiveQuestions={setInteractiveQuestions}
              showQuestionPicker={showQuestionPicker}
              setShowQuestionPicker={setShowQuestionPicker}
              onUpdateQuestion={updateInteractiveQuestion}
              onRemoveQuestion={removeInteractiveQuestion}
            />
          ) : null}

          {liveType ? (
            <LessonLiveMeetingSection
              canMutate={canMutate}
              meetingUrl={meetingUrl}
              setMeetingUrl={setMeetingUrl}
              meetingAt={meetingAt}
              setMeetingAt={setMeetingAt}
              joinInstructions={joinInstructions}
              setJoinInstructions={setJoinInstructions}
              recordingUrl={recordingUrl}
              setRecordingUrl={setRecordingUrl}
              showRecording={showRecording}
              setShowRecording={setShowRecording}
            />
          ) : null}

          <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="font-black text-gray-900">المهارات *</h2>
            {taxonomyLoading ? <div className="mt-3 text-xs font-bold text-gray-500">جاري تحميل المهارات...</div> : null}
            {!taxonomyLoading && !subjectId ? <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">اختر المادة أولًا لعرض المهارات المتاحة.</div> : null}
            {!taxonomyLoading && subjectId && skills.length === 0 ? <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">لا توجد مهارات مسجلة لهذه المادة؛ اختر مادة أخرى أو أضف مهارة أولًا.</div> : null}
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {skills.map((skill) => {
                const checked = skillIds.includes(skill.id);
                return (
                  <label key={skill.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200'}`}>
                    <input disabled={!canMutate || requiredSkillIds.includes(skill.id)} type="checkbox" checked={checked} onChange={() => setSkillIds((current) => checked ? current.filter((id) => id !== skill.id) : [...current, skill.id])} className="mt-1" />
                    <span className="font-bold text-gray-800">{skill.name}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="grid gap-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700">
              <input disabled={!canMutate} type="checkbox" checked={isVisible} onChange={(event) => setIsVisible(event.target.checked)} />
              ظاهر على المنصة
            </label>
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700">
              <input disabled={!canMutate} type="checkbox" checked={isLocked} onChange={(event) => setIsLocked(event.target.checked)} />
              مغلق حسب الوصول
            </label>
          </section>
        </div>

        <section className="flex flex-col gap-3 border-t border-gray-100 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
            <CheckCircle2 size={17} className="text-emerald-600" />
            الحفظ لا يعتمد الدرس تلقائيًا؛ الاعتماد يظل خطوة مراجعة مستقلة.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canMutate && (!existing || existing.workflowStatus === 'draft' || existing.workflowStatus === 'rejected') ? (
              <button
                type="button"
                data-testid="lesson-submit-review-btn"
                disabled={saving || taxonomyLoading || uploadingVideo}
                onClick={() => void saveLesson(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-black text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                حفظ وإرسال للمراجعة
              </button>
            ) : null}
            <button type="submit" disabled={!canMutate || saving || taxonomyLoading || uploadingVideo} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">
              {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              {saving ? 'جارٍ الحفظ...' : editing ? 'حفظ الدرس' : 'حفظ كمسودة'}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
